"""Apply only user-selected appearance mode or sizes. If another app edits a field, stop managing it."""

import os
import re
import json
import tomllib
import sys
import tempfile
import pathlib

home = pathlib.Path.home()
f = home / ".codex/config.toml"
if f.is_symlink():
    sys.exit(2)
file = home / "Library/Application Support/LeafVeinMacPreview/managed.json"


def write(path, text):
    tmp = tempfile.NamedTemporaryFile(
        dir=path.parent, mode="w", encoding="utf-8", delete=False
    )
    try:
        with tmp:
            tmp.write(text)
        os.replace(tmp.name, path)
    finally:
        pathlib.Path(tmp.name).unlink(missing_ok=True)


def apply(key):
    global s
    d = tomllib.loads(s).get("desktop", {})
    section, _, field = key.rpartition(".")
    for part in section.split(".") if section else []:
        d = d.get(part, {})
    old = d.get(field)
    a = managed.get(key)
    if a and old != a["last"]:
        del managed[key]
        return False
    new = target[key]
    if new is None:
        if not a:
            return True
        new = a["before"]
        del managed[key]
    else:
        managed[key] = {"last": new, "before": a["before"] if a else old}
    if new == old:
        return True
    header = "[desktop" + ("." + section if section else "") + "]"
    match = re.search(r"(?ms)^" + re.escape(header) + r"[ \t]*\n.*?(?=^\[|\Z)", s)
    if not match:
        return False
    content = match.group()
    # TOML strings cannot use JSON surrogate-pair escapes for non-BMP fonts.
    value = ""
    if new is not None:
        value = field + " = " + json.dumps(new, ensure_ascii=False) + "\n"
    content = re.sub("(?m)^" + field + r"\s*=[^\n]*\n?", "", content)
    content = content.replace(header + "\n", header + "\n" + value, 1)
    s = s[: match.start()] + content + s[match.end() :]
    d = tomllib.loads(s).get("desktop", {})
    for part in section.split(".") if section else []:
        d = d.get(part, {})
    if d.get(field) != new:
        sys.exit(2)
    return True


fonts = [
    "appearance" + tone + "ChromeTheme.fonts." + key
    for tone in ["Light", "Dark"]
    for key in ["ui", "code"]
]
if sys.argv[1] == "font":
    a, b = map(int, sys.argv[2:4])
    assert 11 <= a <= 16 and 8 <= b <= 24
    target = {"sansFontSize": a, "codeFontSize": b}
    for k, name in zip(fonts, sys.argv[4:6] * 2):
        assert name in [
            "keep",
            "PingFang SC",
            "Songti SC",
            "Hiragino Sans GB",
            "SFMono-Regular",
            "Menlo",
            "Monaco",
        ]
        if name != "keep":
            target[k] = '"' + name + '"'
elif sys.argv[1] == "unfont":
    target = dict.fromkeys(fonts + ["sansFontSize", "codeFontSize"])
elif sys.argv[1] == "all":
    target = dict.fromkeys(fonts + ["sansFontSize", "codeFontSize", "appearanceTheme"])
else:
    assert sys.argv[1] in ("dark", "light", "restore")
    target = dict(appearanceTheme=None if sys.argv[1] == "restore" else sys.argv[1])
file.parent.mkdir(exist_ok=True, parents=True)
managed = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}
if sys.argv[1] == "all" and not managed:
    sys.exit(0)
s = before = f.read_text(encoding="utf-8")
ok = all([apply(k) for k in target])
if f.is_symlink() or f.read_text(encoding="utf-8") != before:
    sys.exit(2)
if not ok and sys.argv[1] == "font":
    sys.exit(2)
if s != before:
    write(f, s)
write(file, json.dumps(managed))
sys.exit(0 if ok else 2)
