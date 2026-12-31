"""Change only complete Codex theme tables, retaining the first verified originals."""

import json
import os
from pathlib import Path
import re
import stat
import sys
import tempfile
import tomllib
from contextlib import contextmanager

KEYS = ("appearanceLightChromeTheme", "appearanceDarkChromeTheme")
SECTION = re.compile(
    r"^\[desktop\.appearance(?:Light|Dark)ChromeTheme(?:\.[\w-]+)*\][ \t]*"
    r"(?:#[^\n]*)?(?:\r?\n|\Z).*?(?=^[ \t]*\[|\Z)",
    re.MULTILINE | re.DOTALL,
)


class ThemeError(ValueError):
    """An actionable, non-sensitive diagnostic for the command line."""


def split_config(text):
    """Reject inline, dotted or partial matches instead of backing up a subset."""
    settings = tomllib.loads(text)
    desktop = settings.get("desktop", {})
    if not isinstance(desktop, dict):
        raise ThemeError("Expected a desktop table")
    themes = {key: desktop.pop(key) for key in KEYS if key in desktop}
    remaining = SECTION.sub("", text)
    sections = "".join(SECTION.findall(text))
    if tomllib.loads(sections) != ({"desktop": themes} if themes else {}):
        raise ThemeError("Use separate desktop theme tables")
    other = tomllib.loads(remaining)
    # TOML may create an implicit desktop table for a child theme.
    for obj in (settings, other):
        if obj.get("desktop") == {}:
            del obj["desktop"]
    if other != settings:
        raise ThemeError("Cannot isolate theme tables")
    return remaining, sections, themes, settings


def backup_contents(raw, data, current):
    saved = json.loads(raw)
    if isinstance(saved, list):
        # An empty Preview 1/2 backup may come from a failed inline-table apply.
        if not saved or not all(isinstance(part, str) and part for part in saved):
            raise ThemeError("Ambiguous legacy backup. Check original.json manually")
        text, added = "".join(saved), False
    elif (
        isinstance(saved, dict)
        and type(saved.get("version")) is int
        and saved["version"] == 1
        and isinstance(saved.get("sections"), str)
        and isinstance(saved.get("addedDesktop"), bool)
    ):
        text, added = saved["sections"], saved["addedDesktop"]
    else:
        raise ThemeError("Invalid theme backup")
    extra, _, recorded, _ = split_config(text)
    if extra:
        raise ThemeError("Unexpected content in theme backup")
    # A failed mixed inline/table apply may also have saved just one palette.
    # A successful old apply would have installed both preview themes.
    if isinstance(saved, list) and current.keys() - recorded.keys():
        if current != tomllib.loads(render(data, current))["desktop"]:
            raise ThemeError("Incomplete legacy backup. Check original.json manually")
    return text, added


def render(data, current):
    lines = []
    for key, mode in zip(KEYS, ("light", "dark")):
        asset = data / "0.4.3-p1/themes" / mode / "codex-theme.txt"
        theme = json.loads(asset.read_text(encoding="utf-8").split(":", 1)[1])["theme"]
        fonts = current.get(key, {}).get("fonts", {"code": '"SFMono-Regular"'})
        for suffix, fields in (
            ("", {k: v for k, v in theme.items() if not isinstance(v, dict)}),
            (".fonts", fonts),
            (".semanticColors", theme["semanticColors"]),
        ):
            lines.append(f"[desktop.{key}{suffix}]")
            for name, value in fields.items():
                if not re.fullmatch(r"[\w-]+", name):
                    raise ThemeError("Invalid theme field")
                lines.append(f"{name} = {json.dumps(value, ensure_ascii=False)}")
            lines.append("")
    return "\n".join(lines)


def snapshot(path):
    try:
        mode = path.lstat().st_mode
    except FileNotFoundError:
        return None
    if not stat.S_ISREG(mode):
        raise ThemeError("Expected a regular file")
    return path.read_bytes()


@contextmanager
def staged(path, content):
    tmp = tempfile.NamedTemporaryFile(dir=path.parent, delete=False)
    try:
        with tmp:
            tmp.write(content)
        yield Path(tmp.name)
    finally:
        Path(tmp.name).unlink(missing_ok=True)


def update(action, *, dry_run=False):
    home = Path.home()
    config = home / ".codex/config.toml"
    data = home / "Library/Application Support/LeafVeinMacPreview"
    backup = data / "original.json"
    saved = snapshot(backup)
    if action == "restore" and saved is None:
        return  # Floating overlay only; there is no managed palette.
    before = snapshot(config)
    if before is None:
        raise ThemeError("Missing config.toml")
    remaining, previous, current, other = split_config(before.decode("utf-8"))
    desktop = tomllib.loads(remaining).get("desktop")
    original, added = previous, desktop is None
    if saved is not None:
        original, added = backup_contents(saved, data, current)
    if action == "apply":
        if desktop is None:
            remaining += "\n[desktop]\n"
        replacement = render(data, current)
    elif action == "restore":
        replacement = original
        if added and desktop == {}:
            remaining = re.sub(r"(?m)^\[desktop\]\r?\n", "", remaining, count=1)
    else:
        raise ThemeError("Invalid action")
    result = remaining.rstrip("\r\n") + "\n\n" + replacement
    # Validate the complete candidate, including possible clashes with other tables.
    _, _, restored, after = split_config(result)
    if restored != tomllib.loads(replacement).get("desktop", {}):
        raise ThemeError("Incomplete theme replacement")
    if other != after:
        raise ThemeError("Unrelated settings changed")
    if dry_run:
        return

    with staged(config, result.encode("utf-8")) as candidate:
        if snapshot(config) != before or snapshot(backup) != saved:
            raise ThemeError("Settings changed during validation")
        created = False
        try:
            if saved is None:
                saved = json.dumps(
                    dict(version=1, sections=original, addedDesktop=added),
                    ensure_ascii=False,
                ).encode("utf-8")
                with staged(backup, saved) as tmp:
                    os.link(tmp, backup)  # Publish only a complete, exclusive first backup.
                    created = True
            if snapshot(backup) != saved or snapshot(config) != before:
                raise ThemeError("Settings changed before writing")
            os.replace(candidate, config)
        except Exception:
            if created and snapshot(backup) == saved:
                backup.unlink()
            raise
        if action == "restore" and snapshot(backup) == saved:
            backup.unlink()


if __name__ == "__main__":
    try:
        update(sys.argv[1], dry_run="--test" in sys.argv)
    except ThemeError as exc:
        sys.exit(str(exc))
    except (OSError, ValueError, KeyError, IndexError, TypeError, AttributeError) as exc:
        sys.exit(
            f"Theme update failed ({type(exc).__name__}). Check config.toml and original.json."
        )
    print("Verified", sys.argv[1])
