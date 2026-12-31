"""Offline smoke test. The test uses a fresh HOME and never launches Codex."""

import os
import sys
import subprocess
import tempfile
import tomllib
import wave
from pathlib import Path
from unittest.mock import patch

if not __debug__:
    raise RuntimeError("Run without -O so smoke checks are enabled")

base = Path(__file__).resolve().parent
with tempfile.TemporaryDirectory() as home, patch.dict(
    os.environ, HOME=home, USERPROFILE=home, CODEX_HOME=str(Path(home) / ".codex")
):
    root = Path(home)
    if Path.home().resolve() != root.resolve():
        raise RuntimeError("Could not isolate the test home")

    def run(script, *args, success=True):
        r = subprocess.run(
            [sys.executable, "-I", "-B", base / (script + ".py"), *args],
            cwd=root,
            capture_output=True,
        )
        if (r.returncode == 0) != success:
            raise RuntimeError((script, r.stderr.decode()))

    bad = root / "bad.zip"
    bad.write_bytes(b"not a release")
    run("install_assets", bad, success=False)
    data = root / "Library/Application Support/LeafVeinMacPreview/0.4.3-p1"
    assert not data.exists()
    run("install_assets", Path(sys.argv[1]).resolve())
    assert len(list(data.glob("cinema/*.mp4"))) == 6
    assert len(list(data.glob("audio/**/*.mp3"))) == 35
    assert not list(data.rglob("*.exe"))
    assert b'mac-p2.js' in (data / "index-p2.html").read_bytes()
    assert (data / "mac-p2.js").read_bytes() == (base / "mac.js").read_bytes()
    # Simulate an upgrade with the existing media and user-selected image.
    (data / "index-p2.html").unlink()
    (data / "mac-p2.js").unlink()
    (data / "mac.js").write_text("previous bridge")
    (data / "user.png").write_bytes(b"fixture")
    run("install_assets", "--upgrade")
    assert (data / "user.png").read_bytes() == b"fixture"
    assert (data / "mac.js").read_text() == "previous bridge"
    assert (data / "mac-p2.js").read_bytes() == (base / "mac.js").read_bytes()
    if sys.platform == "darwin":
        clips = list(data.glob("audio/completion/**/*.wav"))
        assert len(clips) == 11
        for clip in clips:
            with wave.open(str(clip)) as audio:
                assert audio.getframerate() == 48000 and audio.getnchannels() == 2
                assert not any(audio.readframes(31200))
                assert any(audio.readframes(audio.getnframes()))
    assert (data / "READY").is_file() and (data / "editor.js").is_file()
    run("install_assets", bad, success=False)
    assert (data / "READY").is_file()
    path = root / ".codex/config.toml"
    path.parent.mkdir()
    original = (
        '[desktop]\nsansFontSize = 15\n'
        '[desktop.appearanceLightChromeTheme]\nsurface = "#abcabc"\n'
        '[desktop.appearanceDarkChromeTheme.fonts]\nui = "原有字体 🍃"\n'
        '[unrelated]\nlevel = 2\n'
    )
    inline = original.replace(
        '[desktop.appearanceLightChromeTheme]\nsurface = "#abcabc"',
        'appearanceLightChromeTheme = { surface = "#abcabc" }',
    )
    assert tomllib.loads(inline) == tomllib.loads(original)
    path.write_text(inline, encoding="utf-8")
    run("theme", "apply", success=False)
    assert path.read_text(encoding="utf-8") == inline
    assert not (data.parent / "original.json").exists()
    path.write_text(original, encoding="utf-8")

    def read():
        return tomllib.loads(path.read_text(encoding="utf-8"))

    run("theme", "apply")
    assert (
        read()["desktop"]["appearanceLightChromeTheme"]["surface"].lower() == "#faf9f4"
    )
    run("theme", "apply")
    run("prefs", "font", "14", "12", "PingFang SC", "Menlo")
    assert read()["desktop"]["appearanceDarkChromeTheme"]["fonts"]["ui"] == '"PingFang SC"'
    run("prefs", "dark")
    assert read()["desktop"]["appearanceTheme"] == "dark"
    run("theme", "restore", "--test")
    assert read()["desktop"]["appearanceTheme"] == "dark"
    run("prefs", "all")
    run("theme", "restore")
    assert read() == tomllib.loads(original)
    print(
        "PASS: bad ZIP rejected, offline import, 6 movies, 35 audio clips, "
        "failed inline apply, retry, Unicode font and settings round trip"
    )
