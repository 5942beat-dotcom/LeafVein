"""Install selected data from an unmodified LeafVein Voice 0.4.3 release ZIP for local playback.
No Windows executables, startup or injection scripts run on this Mac."""

import base64
import json
import hashlib
import zipfile
import sys
import re
import tempfile
import subprocess
import shutil
from pathlib import Path

root = Path.home() / "Library/Application Support/LeafVeinMacPreview"
root.mkdir(mode=0o700, parents=True, exist_ok=True)
temp = tempfile.TemporaryDirectory(dir=root)
dest = Path(temp.name) / "data"
dest.mkdir()
# Resource schema is unchanged. Preserve the Preview 1 entry point for rollback.
final = root / "0.4.3-p1"


def prepare_preview(data):
    import wave

    if data.is_symlink() or not data.is_dir():
        raise SystemExit("Invalid resource directory")
    # Make the system player's input stereo PCM. The short lead-in gives a
    # sleeping output device time to wake before the first syllable.
    for source in (data / "audio/completion").rglob("*.mp3"):
        if not source.resolve().is_relative_to(data.resolve()) or source.is_symlink():
            continue
        decoded = Path(temp.name) / "decoded.wav"
        padded = Path(temp.name) / "padded.wav"
        try:
            decoded.unlink(missing_ok=True)
            subprocess.run(
                [
                    "/usr/bin/afconvert",
                    "-f",
                    "WAVE",
                    "-d",
                    "LEI16@48000",
                    "-c",
                    "2",
                    source,
                    decoded,
                ],
                check=True,
                timeout=10,
                stderr=subprocess.DEVNULL,
            )
            with wave.open(str(decoded), "rb") as raw:
                if (raw.getnchannels(), raw.getframerate(), raw.getsampwidth()) != (
                    2,
                    48000,
                    2,
                ):
                    continue
                with wave.open(str(padded), "wb") as audio:
                    audio.setparams(raw.getparams())
                    audio.writeframes(bytes(31200 * 4))
                    audio.writeframes(raw.readframes(raw.getnframes()))
                    audio.writeframes(bytes(12000 * 4))
            padded.replace(source.with_suffix(".wav"))
        except (OSError, subprocess.SubprocessError, wave.Error, EOFError):
            # afplay can play the original MP3 if the conversion is unavailable.
            continue
    for name in ("mac.js", "index.html"):
        content = Path(__file__).with_name(name).read_bytes()
        if name == "index.html":
            content = content.replace(b'src="mac.js"', b'src="mac-p2.js"')
        staged = Path(temp.name) / name
        staged.write_bytes(content)
        staged.replace(data / (Path(name).stem + "-p2" + Path(name).suffix))


if sys.argv[1] == "--upgrade":
    if not (final / "READY").is_file():
        raise SystemExit("Missing Preview 1 resources")
    prepare_preview(final)
    temp.cleanup()
    raise SystemExit(0)


if sys.argv[1] == "--download":
    archive = Path(temp.name) / "voice.zip"
    subprocess.run(
        [
            "/usr/bin/curl",
            "-q",
            "--fail",
            "--silent",
            "--show-error",
            "--location",
            "--proto",
            "=https",
            "--proto-redir",
            "=https",
            "--max-time",
            "360",
            "--output",
            str(archive),
            "https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.3/LeafVein-0.4.3-Voice-win-x64.zip",
        ],
        check=True,
    )
else:
    archive = Path(sys.argv[1])
with archive.open("rb") as f:
    if (
        hashlib.file_digest(f, "sha256").hexdigest()
        != "addc43d6a52f0f95c0546ea90aef4c0630cb50cefe42a08a580de381c08b48a5"
    ):
        raise SystemExit("v0.4.3 Voice SHA-256 不匹配")
z = zipfile.ZipFile(archive)
prefix = "LeafVein-0.4.3-Voice-win-x64/"


def load(p):
    return z.read(prefix + p)


def put(p, data):
    out = dest / p
    out.parent.mkdir(exist_ok=True, parents=True)
    out.write_bytes(data if isinstance(data, bytes) else data.encode())


for name in z.namelist():
    if not name.startswith(prefix):
        continue
    p = name[len(prefix) :]
    if re.fullmatch(
        r"cinema/(short|full)(-zh|-en)?\.mp4|audio/completion/(zh/|en/)?(approval|complete)-0[123]\.mp3|themes/(dark|light)/codex-theme.txt|themes/(dark/)?background\.png|Studio\.html|LICENSE|THIRD_PARTY_NOTICES\.md|legal/[a-zA-Z0-9.-]+\.txt",
        p,
    ):
        put(p, load(p))
s = load("engine/assets/renderer-inject.js").decode()
pack = json.JSONDecoder().raw_decode(s, s.index('{"enabled":false,"voiced":true'))[0][
    "languages"
]
assert set(pack) == {"ja", "zh", "en"}
for lang, items in pack.items():
    assert len(items) == 8
    for i, item in enumerate(items):
        put(f"audio/{lang}-{i}.mp3", base64.b64decode(item.pop("mp3"), validate=True))
put("voice.js", "const voices=" + json.dumps(pack, ensure_ascii=False) + ";")
for name in [
    "layout-ui.js",
    "layout-model.js",
    "layout.js",
    "framing.js",
    "leaf-intro.js",
    "leaf-entry.css",
    "leaf-usage.css",
    "leaf-fit.css",
    "cities.js",
    "solar.js",
    "pacing.js",
    "layout-png.cjs",
]:
    code = load("studio/" + name).decode()
    if name == "layout.js":
        code = (
            code.replace(
                "leafLayoutUI(host,css,!!desktop)", "leafLayoutUI(host,css,true)"
            )
            .replace("e.ctrlKey||e.meta,", "e.ctrlKey||e.metaKey,")
            .replace(
                "if(dialog.open)renderTools();",
                "window.boxes=fit;if(dialog.open)renderTools();",
            )
        )
    if name == "leaf-fit.css" or name == "leaf-entry.css":
        code = re.sub(r"html[^\n]+ body:has\(> #leafvein-print\) \{[^}]+\}", "", code)
    if name == "leaf-intro.js":
        code = code.replace(
            "if(!main.checkVisibility(",
            "if(main.checkVisibility&&!main.checkVisibility(",
        )
    if name == "pacing.js":
        code = code.replace("export function", "function")
    put(name.replace(".cjs", ".js"), code)
put(
    "editor.js",
    "const editorCSS="
    + json.dumps(
        load("studio/layout.css").decode()
        + '\n.trigger{display:none!important} .panel{font-family:"PingFang SC",system-ui}'
    )
    + ";",
)
z.close()
for n in ["index.html", "mac.js", "mac.css"]:
    shutil.copyfile(Path(__file__).with_name(n), dest / n)
put("READY", "0.4.3-p1")
prepare_preview(dest)
if final.exists():
    if final.is_symlink():
        raise SystemExit("Invalid resource directory")
    if (final / "user.png").is_file():
        shutil.copyfile(final / "user.png", dest / "user.png")
    prev = root / ("prior-" + Path(temp.name).name)
    final.rename(prev)
    try:
        dest.rename(final)
    except OSError:
        prev.rename(final)
        raise
else:
    dest.rename(final)
temp.cleanup()
print("Local resources installed.")
