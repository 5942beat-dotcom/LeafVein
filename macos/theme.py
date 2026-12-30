import os
import sys
import pathlib
import re
import tomllib
import tempfile
import json

p = pathlib.Path.home() / ".codex/config.toml"
b = pathlib.Path.home() / "Library/Application Support/LeafVeinMacPreview/original.json"
if sys.argv[1] == "restore" and not b.is_file():
    sys.exit(0)
if p.is_symlink():
    sys.exit(2)
s = before = p.read_text()
old = tomllib.loads(s)
if "desktop" not in old:
    if sys.argv[1] == "restore":
        sys.exit(2)
    s = s.rstrip() + "\n\n[desktop]\n"
    old = tomllib.loads(s)
pat = r"(?ms)^\[desktop\.appearance(?:Light|Dark)ChromeTheme(?:\.[^\]]+)?\]\n.*?(?=^\[|\Z)"
prev = re.findall(pat, s)
s = re.sub(pat, "", s)
assert sys.argv[1] in ("apply", "restore")
if sys.argv[1] == "apply":
    if not b.exists() and "--test" not in sys.argv:
        with b.open("x") as f:
            json.dump(prev, f, ensure_ascii=False)
    t = ""
    for mode in ["Light", "Dark"]:
        file = (
            pathlib.Path.home()
            / "Library/Application Support/LeafVeinMacPreview/0.4.3-p1/themes"
            / mode.lower()
            / "codex-theme.txt"
        )
        theme = json.loads(file.read_text().split(":", 1)[1])["theme"]
        key = "desktop.appearance" + mode + "ChromeTheme"
        t += "[" + key + "]\n"
        for k, v in theme.items():
            if not isinstance(v, dict):
                t += k + " = " + json.dumps(v) + "\n"
        fonts = (
            old["desktop"]
            .get("appearance" + mode + "ChromeTheme", {})
            .get("fonts", {"code": '"SFMono-Regular"'})
        )
        t += "\n[" + key + ".fonts]\n"
        for k, v in fonts.items():
            if isinstance(v, str):
                t += k + " = " + json.dumps(v) + "\n"
        t += "\n[" + key + ".semanticColors]\n"
        for k, v in theme["semanticColors"].items():
            t += k + " = " + json.dumps(v) + "\n"
        t += "\n"
else:
    t = "".join(json.loads(b.read_text()))
s = s.rstrip() + "\n\n" + t
new = tomllib.loads(s)
for obj in (old, new):
    for mode in ["Light", "Dark"]:
        obj["desktop"].pop("appearance" + mode + "ChromeTheme", None)
assert old == new
if "--test" not in sys.argv:
    with tempfile.NamedTemporaryFile(dir=p.parent, delete=False, mode="w") as f:
        f.write(s)
    assert p.read_text() == before
    os.replace(f.name, p)
    if sys.argv[1] == "restore":
        b.unlink()
print("Verified", sys.argv[1])
