"""Shared Mac installer, health check and plugin backup operations."""

import argparse
import datetime
import json
import re
import sys
import wave
from pathlib import Path

PLUGIN = "rhinelab-dew"
EDITIONS = {"effects": "纯音效版", "voice": "三语版"}
# Previews used UTC seconds and several naming conventions. The numeric
# suffix is a collision counter, not a timestamp shared by other prefixes.
SLOT = re.compile(
    r"(?:pre-(?:upgrade|install|restore)-)?"
    r"(?P<time>\d{8}-\d{6}(?:\.\d{6})?)"
    r"(?:-pre-restore)?(?:-\d+)?"
)
CLIPS = [
    Path("audio/completion") / lang / f"{kind}-{n:02}.mp3"
    for lang in ("ja", "zh", "en")
    for kind, count in (("complete", 2), ("approval", 3 if lang == "zh" else 1))
    for n in range(1, count + 1)
]


def regular(path: Path) -> bool:
    return not path.is_symlink() and path.is_file() and path.stat().st_size > 0


def plugin_version(plugin: Path) -> str:
    manifest = plugin / "plugin.json"
    if plugin.is_symlink() or not plugin.is_dir() or not regular(manifest):
        raise RuntimeError(f"晨露插件目录或 plugin.json 无效，已保留原文件：{plugin}")
    info = json.loads(manifest.read_text("utf-8"))
    if not isinstance(info, dict) or info.get("name") != PLUGIN or info.get("version") not in ("1.0.1", "1.0.2"):
        raise RuntimeError("插件标识或版本不受支持，已保留原文件。")
    return info["version"]


def plugin_info(plugin: Path) -> tuple[str, str]:
    version = plugin_version(plugin)
    if any(path.is_symlink() for path in plugin.rglob("*")):
        raise RuntimeError("插件中含有符号链接，请使用官方 ZIP 重新安装。")
    sidecar = plugin / "sidecars/opening"
    config = json.loads((sidecar / "sidecar.json").read_text("utf-8"))
    if not isinstance(config, dict) or config.get("args") != ["--no-warnings", "main.mjs", version]:
        raise RuntimeError("插件与 Sidecar 版本不一致。")
    flags = re.findall(r"^const effectsOnly=(true|false);", (plugin / "panel.js").read_text("utf-8"), re.M)
    bridge = re.findall(r"^export const effectsOnly=(true|false)$", (sidecar / "bridge.mjs").read_text("utf-8"), re.M)
    if len(flags) != 1 or flags != bridge:
        raise RuntimeError("无法确定插件版型，面板与 Sidecar 必须一致。")
    return version, "effects" if flags[0] == "true" else "voice"


def valid_wav(path: Path) -> bool:
    if not regular(path):
        return False
    try:
        with wave.open(str(path), "rb") as stream:
            return (stream.getnchannels(), stream.getframerate(), stream.getsampwidth()) == (2, 48000, 2) and stream.getnframes() > 0
    except (OSError, wave.Error, EOFError):
        return False


def check_plugin(plugin: Path, *, report: bool = False, mac: bool = True) -> tuple[str, str]:
    version, edition = plugin_info(plugin)
    sidecar = Path("sidecars/opening")
    required = [
        "assets/day.png", "assets/night.png", "assets/logo.svg", "loading.js",
        "wallpaper.js", "dew-agy-ext.js", "renderer.js",
        *(sidecar / name for name in ("main.mjs", "location.mjs", "sound.mjs", "usage.mjs",
                                      "layout-model.mjs", "layout-png.cjs", "import.mjs")),
    ]
    if mac:
        required.extend(("native/DewAudio", "native/DewLocation.app/Contents/MacOS/DewLocation"))
        # Early adapters had no separate alert module. Require the file when imported.
        entry = plugin / sidecar / "main.mjs"
        if regular(entry) and "./alerts-macos.mjs" in entry.read_text("utf-8"):
            required.append(sidecar / "alerts-macos.mjs")
    languages = ("",) if edition == "effects" else ("", "zh", "en")
    videos = [Path("media") / lang / f"{mode}.mp4" for lang in languages for mode in ("short", "full")]
    clips = [] if edition == "effects" else CLIPS
    missing = [str(p) for p in required if not regular(plugin / p)]
    missing_videos = [str(p) for p in videos if not regular(plugin / p)]
    missing_clips = [str(p) for p in clips if not regular(plugin / p)]
    missing.extend(missing_videos + missing_clips)
    if report:
        print(f"  [信息] 晨露插件          v{version} · {EDITIONS[edition]} ({plugin})")
        status = "!!" if missing else "OK"
        print(f"  [{status}] 必需素材           开屏影片 {len(videos)-len(missing_videos)}/{len(videos)} 支 · "
              f"完成/审批语音 {len(clips)-len(missing_clips)}/{len(clips)} 条")
        if clips:
            count = sum(valid_wav((plugin / p).with_suffix(".wav")) for p in clips)
            label = "OK" if count == len(clips) else "提示"
            print(f"  [{label}] WAV 转换           48 kHz 双声道 PCM {count}/{len(clips)} 条"
                  + ("，缺少 WAV 时使用原 MP3" if count < len(clips) else ""))
        else:
            print("  [--] WAV 转换           纯音效版无需转换")
    if missing:
        raise RuntimeError("必需文件缺失或为空：" + "、".join(missing))
    return version, edition


def backup_existing_plugin(target: Path, root: Path, prefix: str) -> Path | None:
    if not target.exists() and not target.is_symlink():
        return None
    plugin_version(target)
    if root.is_symlink():
        raise RuntimeError("备份目录不能是符号链接。")
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d-%H%M%S.%f")
    slot = root / (f"{prefix}-{stamp}" if prefix else stamp)
    # An exclusive slot prevents two simultaneous backups from nesting plugins.
    slot.mkdir(parents=True, exist_ok=False)
    return target.rename(slot / PLUGIN)


def activate_plugin(candidate: Path, target: Path, root: Path, prefix: str) -> Path | None:
    """Move within the same filesystem. Never copy into a live plugin tree."""
    target.parent.mkdir(parents=True, exist_ok=True)
    previous = backup_existing_plugin(target, root, prefix)
    try:
        if target.exists() or target.is_symlink():
            raise RuntimeError("目标目录在切换时发生变化。")
        candidate.rename(target)
    except BaseException:
        if previous is not None:
            if target.exists() or target.is_symlink():
                raise RuntimeError(f"目标目录发生变化，旧插件保留在 {previous}")
            try:
                previous.rename(target)
            except OSError as error:
                raise RuntimeError(f"无法自动恢复，请从 {previous} 恢复旧插件。") from error
        raise
    return previous


def choose_backup(root: Path, requested: str | None = None) -> Path:
    if root.is_symlink() or not root.is_dir():
        raise RuntimeError("没有找到可还原的晨露备份目录。")
    candidates = []
    for slot in root.iterdir():
        if requested is not None and slot.name != requested:
            continue
        match = SLOT.fullmatch(slot.name)
        if not match or slot.is_symlink() or not slot.is_dir():
            continue
        stamp = match["time"]
        try:
            date = datetime.datetime.strptime(stamp, "%Y%m%d-%H%M%S.%f" if "." in stamp else "%Y%m%d-%H%M%S")
        except ValueError:
            continue
        candidates.append((date, slot))
    newest = None
    choices = []
    for date, slot in sorted(candidates, reverse=True):
        if newest is not None and date != newest:
            break
        try:
            check_plugin(slot / PLUGIN)
        except (OSError, RuntimeError, ValueError):
            continue
        newest = date
        choices.append(slot)
    if not choices:
        raise RuntimeError("没有找到可还原的有效晨露备份。")
    if len(choices) > 1:
        raise RuntimeError("多份备份时间相同，请运行 Restore.command 备份目录名 指定一份：" +
                           "、".join(slot.name for slot in choices))
    return choices[0] / PLUGIN


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["check", "uninstall", "restore"])
    parser.add_argument("backup", nargs="?", help="Exact name of a backup slot")
    args = parser.parse_args()
    if args.backup and args.action != "restore":
        parser.error("仅还原操作可以选择备份目录。")
    base = Path.home() / ".gemini"
    target = base / "config/plugins" / PLUGIN
    root = base / "morning-dew-backups"
    if args.action == "check":
        check_plugin(target, report=True)
    elif args.action == "uninstall":
        saved = backup_existing_plugin(target, root, "")
        if saved:
            print(f"已将晨露插件备份并移至 {saved}")
            print(f"个人设置与自定义壁纸保留在 {base / 'antigravity/sidecar_data' / PLUGIN}")
            print("运行 Restore.command 可还原。")
        else:
            print(f"未发现已安装的晨露插件：{target}")
    else:
        source = choose_backup(root, args.backup)
        previous = activate_plugin(source, target, root, "pre-restore")
        print(f"已从备份 {source.parent.name} 还原晨露插件到 {target}")
        if previous:
            print(f"还原前的插件保留在 {previous}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, RuntimeError, ValueError) as exc:
        print(f"  [!!] {exc}", file=sys.stderr)
        sys.exit(1)
