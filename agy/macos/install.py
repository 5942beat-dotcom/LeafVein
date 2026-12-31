#!/usr/bin/env python3
"""Morning Dew macOS installer, upgrader & local adapter (Apple Silicon / macOS 14+).

Extracts the user's verified official MorningDew-1.0.2-Voice-win-x64.zip or
MorningDew-1.0.2-win-x64.zip locally (or reuses existing installed media via
--upgrade), converts completion voice clips to 48 kHz stereo WAV with 650 ms
USB audio wake-up lead-in, wires the independent macOS /usr/bin/afplay alert
player, and installs ~/.gemini/config/plugins/rhinelab-dew,
~/.gemini/morning-dew-mac/, and ~/Applications/Antigravity · 晨露.app.
"""

import argparse
import hashlib
import json
import os
import platform
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import wave
import zipfile
from pathlib import Path

if Path(__file__).resolve().parent.name == "scripts":  # Built Mac package
    import maintenance
else:  # Source checkout
    from scripts import maintenance

VERSION = "1.0.2"
MAC_REVISION = "1.0.2-preview.1"
LEAD_IN_FRAMES = 31200   # 650 ms @ 48 kHz for USB audio device wake-up
TRAIL_FRAMES = 12000     # 250 ms @ 48 kHz clean tail

# A legacy archive remains a 1.0.1 plugin, even under the new Mac adapter.
ZIP_HASHES = {
    "1.0.1": {
        "voice": "30f63ce517abc1012e8c6bbd49fd7127a898dc66d196bd95d1d8e996b8bc7f03",
        "effects": "8b6558823782fa4c68895797d0691fd3faf2fd974c77a0d0ec3e5bb1879c5c59",
    },
    "1.0.2": {
        "voice": "4e1c65e32d982914423c1c0437504f53030dee3ba1b7323faa3be4243c4e9287",
        "effects": "4bf2c5fd841711f066398ada414f969cd7656e4f8ffd37c6eb4b50b3c4dc0255",
    },
}
EDITION_LABELS = {"voice": "三语版（含中/日/英配音）", "effects": "纯音效版（无人声）"}


def zip_name(version: str, edition: str) -> str:
    return f"MorningDew-{version}{'-Voice' if edition == 'voice' else ''}-win-x64.zip"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f"Expected exactly 1 match for {label}, found {count}")
    return text.replace(old, new, 1)


def replace_idempotent(text: str, old: str, new: str, label: str) -> str:
    # A partial marker can also occur in other rules. Accept only one complete
    # replacement, with no extra unpatched occurrence elsewhere in the file.
    if new in text:
        if text.count(new) == 1 and old not in text.replace(new, "", 1):
            return text
        raise RuntimeError(f"Ambiguous patched target for {label}")
    return replace_once(text, old, new, label)


def detect_node_binary(home: Path) -> str:
    candidates = [
        "/opt/homebrew/bin/node",
        shutil.which("node") or "",
        "/usr/local/bin/node",
        str(home / "Library/Application Support/Antigravity/bin/agy-node"),
    ]
    seen = set()
    for cand in candidates:
        if not cand or cand in seen:
            continue
        seen.add(cand)
        p = Path(cand)
        if not p.is_file() or not os.access(p, os.X_OK):
            continue
        try:
            out = subprocess.check_output(
                [str(p), "-e", "console.log(process.versions.node, typeof WebSocket)"],
                text=True,
                stderr=subprocess.DEVNULL,
                timeout=8,
            ).strip()
            parts = out.split()
            major = int(parts[0].split(".")[0])
            if major >= 22 and len(parts) >= 2 and parts[1] == "function":
                return str(p)
        except Exception:
            continue
    raise RuntimeError(
        "未找到可用的 Node 22+ 运行环境（或 Antigravity 自带 agy-node）。请先打开一次 Antigravity 或通过 Homebrew 安装 Node 22+。"
    )


def safe_extract_zip(zip_path: Path, dest: Path) -> None:
    dest_real = dest.resolve()
    with zipfile.ZipFile(zip_path, "r") as zf:
        for info in zf.infolist():
            name = info.filename
            if not name or name.startswith("/") or ".." in Path(name).parts:
                raise RuntimeError(f"拒绝不安全的压缩包路径: {name}")
            if (info.external_attr >> 16) & 0o170000 == 0o120000:
                raise RuntimeError(f"拒绝压缩包中的符号链接: {name}")
            target = (dest_real / name).resolve()
            if dest_real != target and dest_real not in target.parents:
                raise RuntimeError(f"压缩包路径越界: {name}")
        zf.extractall(dest_real)


def download_official_zip(edition: str, cache_dir: Path) -> Path:
    filename = zip_name(VERSION, edition)
    expected = ZIP_HASHES[VERSION][edition]
    url = f"https://github.com/5942beat-dotcom/LeafVein/releases/download/agy-v{VERSION}/{filename}"
    cache_dir.mkdir(parents=True, exist_ok=True)
    target = cache_dir / filename
    if target.is_file():
        digest = sha256_file(target)
        if digest == expected:
            print(f"[OK] 复用本机缓存并校验通过: {target}")
            return target
        target.unlink()

    print(f"正在下载官方 {EDITION_LABELS[edition]}: {url}")
    tmp = target.with_suffix(".zip.part")
    req = urllib.request.Request(
        url,
        headers={"User-Agent": f"MorningDew-macOS-Installer/{MAC_REVISION}"},
    )
    with urllib.request.urlopen(req, timeout=120) as resp, tmp.open("wb") as out:
        total = int(resp.headers.get("Content-Length") or 0)
        done = 0
        while True:
            buf = resp.read(256 * 1024)
            if not buf:
                break
            out.write(buf)
            done += len(buf)
            if total > 0:
                pct = done * 100 // total
                print(
                    f"\r  下载进度: {pct:3d}% ({done // (1024 * 1024)} / {total // (1024 * 1024)} MiB)",
                    end="",
                    flush=True,
                )
    print()
    digest = sha256_file(tmp)
    if digest != expected:
        tmp.unlink(missing_ok=True)
        raise RuntimeError(
            f"下载文件 SHA-256 校验失败！\n  期望: {expected}\n  实际: {digest}"
        )
    tmp.replace(target)
    print(f"[OK] 官方安装包 SHA-256 核验通过: {digest}")
    return target


def verify_source_zip(zip_path: Path) -> tuple[str, str]:
    if not zip_path.is_file() or zip_path.is_symlink():
        raise RuntimeError(f"找不到普通安装包文件: {zip_path}")
    digest = sha256_file(zip_path)
    for version, editions in ZIP_HASHES.items():
        for edition, expected in editions.items():
            if digest == expected:
                return version, edition
    raise RuntimeError(
        f"安装包 SHA-256 与官方 1.0.2 或 1.0.1 安装包不一致，已拒绝安装。\n"
        f"  当前文件: {zip_path}\n  实际摘要: {digest}"
    )


def prepare_stereo_completion_wavs(plugin_dir: Path) -> int:
    """Convert mono completion/approval MP3 clips to 48 kHz stereo 16-bit PCM WAV
    with 650 ms leading silence + 250 ms trailing silence using macOS built-in
    /usr/bin/afconvert (no FFmpeg required) for USB audio device compatibility.
    """
    comp_dir = plugin_dir / "audio" / "completion"
    if not comp_dir.is_dir() or comp_dir.is_symlink():
        return 0
    if not Path("/usr/bin/afconvert").is_file():
        return 0

    plugin_real = plugin_dir.resolve()
    converted = 0
    with tempfile.TemporaryDirectory(prefix="dew-wav-") as td:
        tmp = Path(td)
        for source in sorted(comp_dir.rglob("*.mp3")):
            if source.is_symlink() or not source.is_file():
                continue
            if not source.resolve().is_relative_to(plugin_real):
                continue
            decoded = tmp / "decoded.wav"
            padded = tmp / "padded.wav"
            decoded.unlink(missing_ok=True)
            padded.unlink(missing_ok=True)
            try:
                subprocess.run(
                    [
                        "/usr/bin/afconvert",
                        "-f",
                        "WAVE",
                        "-d",
                        "LEI16@48000",
                        "-c",
                        "2",
                        str(source),
                        str(decoded),
                    ],
                    check=True,
                    timeout=15,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                with wave.open(str(decoded), "rb") as raw:
                    if (raw.getnchannels(), raw.getframerate(), raw.getsampwidth()) != (2, 48000, 2):
                        continue
                    frames = raw.readframes(raw.getnframes())
                    if not frames:
                        continue
                    with wave.open(str(padded), "wb") as out:
                        out.setparams(raw.getparams())
                        out.writeframes(bytes(LEAD_IN_FRAMES * 4))
                        out.writeframes(frames)
                        out.writeframes(bytes(TRAIL_FRAMES * 4))
                shutil.move(str(padded), str(source.with_suffix(".wav")))
                converted += 1
            except (OSError, subprocess.SubprocessError, wave.Error, EOFError):
                # afplay can fall back to the original MP3 if conversion fails.
                continue
    return converted


def ensure_native_helpers(macos_root: Path, dest_native: Path) -> None:
    prebuilt_audio = macos_root / "native" / "DewAudio"
    prebuilt_loc = macos_root / "native" / "DewLocation.app"
    build_audio = macos_root / "build" / "DewAudio"
    build_loc = macos_root / "build" / "DewLocation.app"

    src_audio = prebuilt_audio if prebuilt_audio.is_file() else build_audio
    src_loc = prebuilt_loc if prebuilt_loc.is_dir() else build_loc

    if not src_audio.is_file() or not src_loc.is_dir():
        build_sh = macos_root / "build.sh"
        if build_sh.is_file():
            print("未检测到预编译原生助手，正在调用 swiftc 本机编译...")
            subprocess.check_call(["bash", str(build_sh), "--native-only"])
            src_audio = build_audio
            src_loc = build_loc
        else:
            raise RuntimeError("缺少 macOS 原生助手（DewAudio / DewLocation.app），请先运行 build.sh 编译。")

    dest_native.mkdir(parents=True, exist_ok=True)
    for win_file in ("DewAudio.exe", "LocationDialog.ps1"):
        (dest_native / win_file).unlink(missing_ok=True)

    target_audio = dest_native / "DewAudio"
    shutil.copy2(src_audio, target_audio)
    target_audio.chmod(0o755)

    target_loc = dest_native / "DewLocation.app"
    if target_loc.exists():
        shutil.rmtree(target_loc)
    shutil.copytree(src_loc, target_loc)
    (target_loc / "Contents/MacOS/DewLocation").chmod(0o755)


def locate_helper_script(macos_root: Path, filename: str) -> Path:
    for cand in (macos_root / filename, macos_root / "scripts" / filename):
        if cand.is_file():
            return cand
    raise RuntimeError(f"缺少必需的 macOS 模块文件: {filename}")


def patch_main_mjs(main_path: Path) -> None:
    main_js = main_path.read_text("utf-8")

    # 1. Allow node / agy-node full paths on legacy reload
    main_js = replace_idempotent(
        main_js,
        "installed.command!=='node'",
        "!['node','agy-node'].includes(path.basename(installed.command||''))",
        "main.mjs node command check",
    )

    # 2. Import alerts-macos.mjs
    main_js = replace_idempotent(
        main_js,
        "import {usageReader} from './usage.mjs'",
        "import {usageReader} from './usage.mjs'\nimport {createAlertPlayer} from './alerts-macos.mjs'",
        "main.mjs import alerts-macos",
    )

    # 3. Instantiate alert player right after quota reader
    main_js = replace_idempotent(
        main_js,
        "let completionClips=loadCompletionClips(options.voice)\n"
        "const installClips=()=>extKey+'?.setClips?.('+JSON.stringify(completionClips)+');'",
        "let completionClips=loadCompletionClips(options.voice)\n"
        "const macAlerts=process.platform==='darwin'&&!previewOnly?createAlertPlayer({root,data,effectsOnly,getOptions:()=>options}):null\n"
        "const installClips=()=>'globalThis.__rhineDewMacAlerts='+(process.platform==='darwin'&&!previewOnly)+';'+extKey+'?.setClips?.('+JSON.stringify(completionClips)+');'",
        "main.mjs init macAlerts",
    )

    # 4. Stop alert playback on voice change or disabling alerts in publish()
    main_js = replace_idempotent(
        main_js,
        "  const voiceChanged=options.voice!==selected.voice\n  options=selected",
        "  const voiceChanged=options.voice!==selected.voice\n"
        "  const alertsOff=(options.ext?.completionEnabled&&!selected.ext?.completionEnabled)||(options.ext?.completionSound&&!selected.ext?.completionSound)\n"
        "  if(voiceChanged||alertsOff)macAlerts?.stop(voiceChanged?'voice-changed':'disabled')\n"
        "  options=selected",
        "main.mjs stop alerts in publish",
    )

    # 5. Handle alert-play / alert-stop / alert-diag binding messages in onAction()
    main_js = replace_idempotent(
        main_js,
        "  if(msg?.action==='opening-ended'){\n"
        "    if(entry.bound&&!entry.retired&&Object.keys(msg).length===1)stopAudio(entry)\n"
        "    return\n"
        "  }",
        "  if(msg?.action==='opening-ended'){\n"
        "    if(entry.bound&&!entry.retired&&Object.keys(msg).length===1)stopAudio(entry)\n"
        "    return\n"
        "  }\n"
        "  if(msg?.action==='alert-play'){\n"
        "    if(entry.bound&&!entry.retired&&macAlerts)macAlerts.enqueue({kind:msg.kind,preview:!!msg.preview,voice:msg.voice||options.voice,volume:msg.volume})\n"
        "    return\n"
        "  }\n"
        "  if(msg?.action==='alert-stop'){\n"
        "    if(entry.bound&&!entry.retired&&macAlerts)macAlerts.stop('renderer-stop')\n"
        "    return\n"
        "  }\n"
        "  if(msg?.action==='alert-diag'){\n"
        "    if(entry.bound&&!entry.retired&&macAlerts)macAlerts.recordDiag(msg)\n"
        "    return\n"
        "  }",
        "main.mjs alert actions",
    )

    # 6. Clear alertPulse timer in release() and link closed handler, and add 1s sidecar poll when alerts enabled
    main_js = replace_idempotent(
        main_js,
        "  clearInterval(entry.heartbeat)\n  const link=entry.link",
        "  clearInterval(entry.heartbeat)\n  clearInterval(entry.alertPulse)\n  const link=entry.link",
        "main.mjs release alertPulse",
    )
    main_js = replace_idempotent(
        main_js,
        "  entry.heartbeat=setInterval(check,4000)",
        "  entry.heartbeat=setInterval(check,4000)\n"
        "  entry.alertPulse=setInterval(()=>{\n"
        "    if(stopping||entry.retired||!entry.bound||!options.ext?.completionEnabled||link.closed)return\n"
        "    void link.value(panel+'?.ping?.()').catch(()=>{})\n"
        "  },1000)",
        "main.mjs alertPulse timer",
    )
    main_js = replace_idempotent(
        main_js,
        "    link.once('closed',()=>{\n      clearInterval(entry.heartbeat)",
        "    link.once('closed',()=>{\n      clearInterval(entry.heartbeat)\n      clearInterval(entry.alertPulse)",
        "main.mjs closed clear alertPulse",
    )
    main_js = replace_idempotent(
        main_js,
        "    browser.on('Target.targetDestroyed',({targetId})=>{\n      clearInterval(pages.get(targetId)?.heartbeat)",
        "    browser.on('Target.targetDestroyed',({targetId})=>{\n      clearInterval(pages.get(targetId)?.heartbeat)\n      clearInterval(pages.get(targetId)?.alertPulse)",
        "main.mjs targetDestroyed clear alertPulse",
    )

    # 7. Stop alert player cleanly in shutdown()
    main_js = replace_idempotent(
        main_js,
        "  stopping=true\n  quota.clear()",
        "  stopping=true\n  macAlerts?.stop('shutdown')\n  quota.clear()",
        "main.mjs shutdown stop alerts",
    )

    main_path.write_text(main_js, "utf-8")


def patch_dew_ext_js(ext_path: Path, version: str) -> None:
    ext_js = ext_path.read_text("utf-8")

    # 1. POSIX path sanitization + macOS fonts (idempotent)
    ext_js = replace_idempotent(
        ext_js,
        "replace(/[A-Za-z]:\\\\[^\\s]+/g, '[已隐藏路径]')",
        "replace(/(?:[A-Za-z]:\\\\|\\/Users\\/|\\/home\\/)[^\\s]+/g, '[已隐藏路径]')",
        "dew-agy-ext.js sanitizeLine",
    )
    ext_js = ext_js.replace(
        'font:600 10.5px/1.2 Consolas,"Cascadia Mono",ui-monospace,monospace',
        'font:600 10.5px/1.2 "SF Mono",Menlo,Consolas,"Cascadia Mono",ui-monospace,monospace',
    )
    ext_js = ext_js.replace(
        'font:500 clamp(20px,2.1vw,26px)/1.45 "Segoe UI","Microsoft YaHei UI","PingFang SC",system-ui,sans-serif',
        'font:500 clamp(20px,2.1vw,26px)/1.45 -apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI","Microsoft YaHei UI",system-ui,sans-serif',
    )
    ext_js = ext_js.replace(
        '"Cascadia Mono",Consolas,ui-monospace,monospace',
        '"Cascadia Mono","SF Mono",Menlo,Consolas,ui-monospace,monospace',
    )
    ext_js = ext_js.replace(
        '"JetBrains Mono","Cascadia Mono",Consolas,monospace',
        '"JetBrains Mono","SF Mono",Menlo,"Cascadia Mono",Consolas,monospace',
    )
    ext_js = ext_js.replace(
        '"Sarasa Mono SC","Cascadia Mono",Consolas,monospace',
        '"Sarasa Mono SC","SF Mono",Menlo,"Cascadia Mono",Consolas,monospace',
    )

    # 2. Independent macOS native afplay playback + diagnostics
    legacy_state = "    let wasBgDuringRun = false, lastBgAt = 0\n" if version == "1.0.1" else ""
    # In 1.0.2, closing the panel must cancel an audition immediately.
    # Keep preview playback owned by the renderer's cancelPreview().
    automatic_only = "!preview && " if version == "1.0.2" else ""
    ext_js = replace_idempotent(
        ext_js,
        "    let state = 'idle', routeKey = null, hasRoute = false, startedAt = null, disposed = false\n"
        "    let approvalCard = null",
        "    let state = 'idle', routeKey = null, hasRoute = false, startedAt = null, disposed = false\n"
        f"{legacy_state}    let approvalCard = null\n"
        "    const sendMacAlert = payload => {\n"
        "      if (globalThis.__rhineDewMacAlerts !== true || typeof globalThis.__rhineDewEvent1 !== 'function') return false\n"
        "      try { globalThis.__rhineDewEvent1(JSON.stringify(payload)); return true } catch { return false }\n"
        "    }",
        "dew-agy-ext.js mac alert bridge helpers",
    )

    ext_js = replace_idempotent(
        ext_js,
        "    const play = (kind, preview) => {\n"
        "      const item = playback = { ...audioPrefs, kind, preview }\n"
        "      const clip = pickClip(item)\n"
        "      if (!clip) return playChime(item)",
        "    const play = (kind, preview) => {\n"
        "      const item = playback = { ...audioPrefs, kind, preview }\n"
        "      const clip = pickClip(item)\n"
        "      if (!clip) return playChime(item)\n"
        f"      if ({automatic_only}sendMacAlert("
        "{ action: 'alert-play', kind, preview: !!preview, voice: item.voice, volume: item.volume })) {\n"
        "        item.macNative = true\n"
        "        item.timeout = globalThis.setTimeout?.(() => finish(item), 180)\n"
        "        return\n"
        "      }",
        "dew-agy-ext.js route voice to mac sidecar",
    )

    ext_js = replace_idempotent(
        ext_js,
        "    const emit = (kind, elapsedMs, background) => {\n"
        "      const ext = readExt()\n"
        "      if (!ext?.completionEnabled) return\n"
        "      if (ext.completionBackgroundOnly && !background) return\n"
        "      if (isBlocked()) return\n"
        "      const text = kind === 'approval' ? '需要你的确认 / 审批' : (background ? '后台任务已完成' : '任务已完成') + '（耗时 ' + Math.round(elapsedMs / 1000) + ' 秒）'\n"
        "      lastStatus = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) + ' · ' + text\n"
        "      onToast(kind, text)\n"
        "      if (!checkPrefs() || !audioPrefs.enabled || !audioPrefs.sound) return\n"
        "      if (kind === 'approval') waitingApproval = true\n"
        "      else completions++\n"
        "    }",
        "    const emit = (kind, elapsedMs, background) => {\n"
        "      const ext = readExt()\n"
        "      const sec = Math.round(elapsedMs / 1000)\n"
        "      if (!ext?.completionEnabled) return\n"
        "      if (ext.completionBackgroundOnly && !background) {\n"
        "        sendMacAlert({ action: 'alert-diag', kind, result: 'skip:background-only', elapsedSec: sec, background: false })\n"
        "        return\n"
        "      }\n"
        "      if (isBlocked()) {\n"
        "        sendMacAlert({ action: 'alert-diag', kind, result: 'skip:quiet', elapsedSec: sec, background: !!background })\n"
        "        return\n"
        "      }\n"
        "      const text = kind === 'approval' ? '需要你的确认 / 审批' : (background ? '后台任务已完成' : '任务已完成') + '（耗时 ' + sec + ' 秒）'\n"
        "      lastStatus = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) + ' · ' + text\n"
        "      onToast(kind, text)\n"
        "      if (!checkPrefs() || !audioPrefs.enabled || !audioPrefs.sound) {\n"
        "        sendMacAlert({ action: 'alert-diag', kind, result: 'skip:sound-off', elapsedSec: sec, background: !!background })\n"
        "        return\n"
        "      }\n"
        "      sendMacAlert({ action: 'alert-diag', kind, result: 'accepted', elapsedSec: sec, background: !!background })\n"
        "      if (kind === 'approval') waitingApproval = true\n"
        "      else completions++\n"
        "    }",
        "dew-agy-ext.js emit diagnostics",
    )

    # 1.0.2 owns the complete state machine (draft permission lock, manual
    # stop, 600 ms recheck and background-only at both timestamps). Do not
    # substitute the legacy 2.5 s grace period on this path.
    if version == "1.0.1":
        ext_js = replace_idempotent(
            ext_js,
            "      if (!hasRoute) { routeKey = snap.routeKey; hasRoute = true }\n"
            "      else if (routeKey !== snap.routeKey) {\n"
            "        routeKey = snap.routeKey; state = 'idle'; startedAt = null; waitingApproval = false; approvalCard = null\n"
            "      }\n"
            "      if (!snap.approvalOpen) { waitingApproval = false; approvalCard = null }\n"
            "      if (snap.busy && startedAt === null) startedAt = now\n"
            "      const elapsedMs = startedAt === null ? 0 : Math.max(0, now - startedAt)\n"
            "      const background = !!snap.hidden || snap.focused === false\n"
            "      if (snap.approvalOpen) {\n"
            "        // The host can replace a card in one DOM mutation without an empty tick.\n"
            "        // Track its element only. Never read the request text or arguments.\n"
            "        const fresh = snap.card ? snap.card !== approvalCard : state !== 'approval'\n"
            "        approvalCard = snap.card || null\n"
            "        if (fresh) waitingApproval = false\n"
            "        state = 'approval'\n"
            "        if (fresh) emit('approval', elapsedMs, background)\n"
            "      } else if (snap.busy) {\n"
            "        state = 'running'\n"
            "      } else {\n"
            "        const complete = startedAt !== null && elapsedMs >= minMs\n"
            "        state = 'idle'; startedAt = null\n"
            "        if (complete) emit('complete', elapsedMs, background)\n"
            "      }",
            "      if (!hasRoute) { routeKey = snap.routeKey; hasRoute = true }\n"
            "      else if (routeKey !== snap.routeKey) {\n"
            "        routeKey = snap.routeKey; state = 'idle'; startedAt = null; wasBgDuringRun = false; lastBgAt = 0; waitingApproval = false; approvalCard = null\n"
            "      }\n"
            "      if (!snap.approvalOpen) { waitingApproval = false; approvalCard = null }\n"
            "      const background = !!snap.hidden || snap.focused === false\n"
            "      if (snap.busy && startedAt === null) { startedAt = now; wasBgDuringRun = background; lastBgAt = background ? now : 0 }\n"
            "      if (snap.busy && background) { wasBgDuringRun = true; lastBgAt = now }\n"
            "      const elapsedMs = startedAt === null ? 0 : Math.max(0, now - startedAt)\n"
            "      if (snap.approvalOpen) {\n"
            "        const fresh = snap.card ? snap.card !== approvalCard : state !== 'approval'\n"
            "        approvalCard = snap.card || null\n"
            "        if (fresh) waitingApproval = false\n"
            "        state = 'approval'\n"
            "        if (fresh) emit('approval', elapsedMs, background)\n"
            "      } else if (snap.busy) {\n"
            "        state = 'running'\n"
            "      } else {\n"
            "        const hadRun = startedAt !== null\n"
            "        const bgAtFinish = background || (wasBgDuringRun && (now - lastBgAt) <= 2500)\n"
            "        const complete = hadRun && elapsedMs >= minMs\n"
            "        state = 'idle'; startedAt = null; wasBgDuringRun = false; lastBgAt = 0\n"
            "        if (complete) emit('complete', elapsedMs, bgAtFinish)\n"
            "        else if (hadRun && elapsedMs >= 1000) sendMacAlert({ action: 'alert-diag', kind: 'complete', result: 'skip:min-sec', elapsedSec: Math.round(elapsedMs / 1000), background: bgAtFinish })\n"
            "      }",
            "dew-agy-ext.js background transition guard",
        )

    ext_path.write_text(ext_js, "utf-8")


def patch_plugin_for_macos(plugin_dir: Path, macos_root: Path, node_cmd: str, version: str, edition: str) -> int:
    # 1. plugin.json
    pjson_path = plugin_dir / "plugin.json"
    pjson = json.loads(pjson_path.read_text("utf-8"))
    if pjson.get("name") != "rhinelab-dew":
        raise RuntimeError(f"插件标识不匹配: {pjson}")
    if version not in ZIP_HASHES or pjson.get("version") != version or edition not in ZIP_HASHES[version]:
        raise RuntimeError("插件版本或版型不在支持范围内。")
    pjson["description"] = (
        "用 Option + Shift + D（Alt + Shift + D）打开晨露设置。"
        + (
            "保留角色画面、环境音、休息字幕与提示音（纯音效版）。"
            if edition == "effects"
            else "开屏、悄悄话、任务完成与审批提醒共用中、日、英配音选择。"
        )
        + f"macOS 适配版（{MAC_REVISION}），仅供本机使用。"
    )
    pjson_path.write_text(json.dumps(pjson, ensure_ascii=False, indent=2) + "\n", "utf-8")

    # 2. sidecars/opening/sidecar.json
    sidecar_dir = plugin_dir / "sidecars" / "opening"
    sjson_path = sidecar_dir / "sidecar.json"
    sjson = json.loads(sjson_path.read_text("utf-8"))
    if sjson.get("args") != ["--no-warnings", "main.mjs", version]:
        raise RuntimeError("插件与 Sidecar 版本不一致。")
    sjson["command"] = node_cmd
    sjson["description"] = "在本机 AGY 工作区显示开屏和壁纸，支持独立系统音频队列的任务完成与审批提醒（macOS 适配）。"
    sjson_path.write_text(json.dumps(sjson, ensure_ascii=False, indent=2) + "\n", "utf-8")

    # 3. sidecars/opening/bridge.mjs (idempotent)
    bridge_path = sidecar_dir / "bridge.mjs"
    bridge = bridge_path.read_text("utf-8")
    bridge = replace_idempotent(
        bridge,
        "import fs from 'node:fs'\nimport path from 'node:path'",
        "import fs from 'node:fs'\nimport os from 'node:os'\nimport path from 'node:path'",
        "bridge.mjs os import",
    )
    bridge = replace_idempotent(
        bridge,
        "path.join(process.env.USERPROFILE,'.gemini','antigravity','sidecar_data','rhinelab-dew','opening','data')",
        "path.join(process.env.USERPROFILE || os.homedir(),'.gemini','antigravity','sidecar_data','rhinelab-dew','opening','data')",
        "bridge.mjs data dir",
    )
    bridge = replace_idempotent(
        bridge,
        "export function endpoints(){\n"
        "  // Use only the existing AGY endpoint, never a user-supplied address or another app.\n"
        "  const [port,route]=fs.readFileSync(path.join(process.env.APPDATA,'Antigravity','DevToolsActivePort'),'utf8').trim().split(/\\r?\\n/)\n"
        "  if(!/^\\d{2,5}$/.test(port)||+port>65535||!/^\\/devtools\\/browser\\/[0-9a-f-]{36}$/i.test(route)) throw Error('endpoint')\n"
        "  return {port,route}\n"
        "}",
        "function devToolsPortFile(){\n"
        "  if(process.platform==='darwin')\n"
        "    return path.join(os.homedir(),'Library','Application Support','Antigravity','DevToolsActivePort')\n"
        "  if(process.platform==='win32')\n"
        "    return path.join(process.env.APPDATA,'Antigravity','DevToolsActivePort')\n"
        "  return path.join(process.env.XDG_CONFIG_HOME||path.join(os.homedir(),'.config'),'Antigravity','DevToolsActivePort')\n"
        "}\n"
        "export function endpoints(){\n"
        "  // Use only the existing AGY endpoint, never a user-supplied address or another app.\n"
        "  const [port,route]=fs.readFileSync(devToolsPortFile(),'utf8').trim().split(/\\r?\\n/)\n"
        "  if(!/^\\d{2,5}$/.test(port)||+port>65535||!/^\\/devtools\\/browser\\/[0-9a-f-]{36}$/i.test(route)) throw Error('endpoint')\n"
        "  return {port,route}\n"
        "}",
        "bridge.mjs endpoints",
    )
    bridge_path.write_text(bridge, "utf-8")

    # 4. Copy macOS sidecar modules (usage.mjs + alerts-macos.mjs)
    shutil.copy2(locate_helper_script(macos_root, "usage-macos.mjs"), sidecar_dir / "usage.mjs")
    shutil.copy2(locate_helper_script(macos_root, "alerts-macos.mjs"), sidecar_dir / "alerts-macos.mjs")

    # 5. sidecars/opening/main.mjs
    patch_main_mjs(sidecar_dir / "main.mjs")

    # 6. sidecars/opening/sound.mjs (idempotent)
    sound_path = sidecar_dir / "sound.mjs"
    sound_js = sound_path.read_text("utf-8")
    sound_js = replace_idempotent(
        sound_js,
        "return spawn(path.join(root,'native','DewAudio.exe'),[mode,voice],{stdio:['pipe','pipe','ignore'],windowsHide:true,shell:false})",
        "const bin=process.platform==='win32'?'DewAudio.exe':'DewAudio'\n"
        "  return spawn(path.join(root,'native',bin),[mode,voice],{stdio:['pipe','pipe','ignore'],windowsHide:true,shell:false})",
        "sound.mjs helper binary",
    )
    sound_path.write_text(sound_js, "utf-8")

    # 7. sidecars/opening/location.mjs (idempotent)
    loc_path = sidecar_dir / "location.mjs"
    loc_js = loc_path.read_text("utf-8")
    if version == "1.0.2":
        # Only change the executable and its launch options. The upstream
        # readiness, cancellation and bounded result protocol stays intact.
        loc_js = replace_idempotent(
            loc_js,
            "async function showDialog(root,dark,signal,onShown){\n"
            "  if(process.platform!=='win32')throw Error('Windows only');\n"
            "  const script=path.resolve(root,'native','LocationDialog.ps1');\n"
            "  if(!(await fs.lstat(script)).isFile())throw Error('Missing location dialog');\n"
            "  const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');\n"
            "  const args=['-NoLogo','-NoProfile','-NonInteractive','-STA','-File',script,'-ReportShown'];\n"
            "  if(dark)args.push('-Dark');\n"
            "  signal.throwIfAborted();\n"
            "  return new Promise((resolve,reject)=>{\n"
            "    const child=spawn(shell,args,{shell:false,windowsHide:true,cwd:path.dirname(script),\n"
            "      stdio:['ignore','pipe','ignore'],signal,timeout:140000,\n"
            "      env:Object.fromEntries(Object.entries(process.env).filter(([key])=>\n"
            "        /^(SystemRoot|SystemDrive|WINDIR|TEMP|TMP|USERPROFILE|APPDATA|LOCALAPPDATA|ProgramData|PATH|ProgramFiles|ProgramFiles\\(x86\\)|CommonProgramFiles|COMSPEC)$/i.test(key)))});",
            "async function showDialog(root,dark,signal,onShown){\n"
            "  if(process.platform!=='darwin')throw Error('macOS only');\n"
            "  const bin=path.resolve(root,'native','DewLocation.app','Contents','MacOS','DewLocation');\n"
            "  if(!(await fs.lstat(bin)).isFile())throw Error('Missing macOS location helper');\n"
            "  const args=['--report-shown'];\n"
            "  if(dark)args.push('--dark');\n"
            "  signal.throwIfAborted();\n"
            "  return new Promise((resolve,reject)=>{\n"
            "    const child=spawn(bin,args,{shell:false,cwd:path.dirname(bin),\n"
            "      stdio:['ignore','pipe','ignore'],signal,timeout:140000,\n"
            "      env:Object.fromEntries(Object.entries(process.env).filter(([key])=>\n"
            "        /^(HOME|USER|LOGNAME|TMPDIR|PATH|LANG|LC_ALL|LC_CTYPE|__CF_USER_TEXT_ENCODING)$/.test(key)))});",
            "location.mjs showDialog readiness",
        )
    else:
        loc_js = replace_idempotent(
            loc_js,
            "async function showDialog(root,dark,signal){\n  if(process.platform!=='win32')throw Error('Windows only');",
            "async function showDialog(root,dark,signal){\n"
            "  if(process.platform==='darwin'){\n"
            "    const bin=path.resolve(root,'native','DewLocation.app','Contents','MacOS','DewLocation');\n"
            "    const st=await fs.lstat(bin);\n"
            "    if(!st.isFile()||st.isSymbolicLink())throw Error('Missing macOS location helper');\n"
            "    const args=dark?['--dark']:[];\n"
            "    signal.throwIfAborted();\n"
            "    return new Promise((resolve,reject)=>{\n"
            "      const child=spawn(bin,args,{shell:false,cwd:path.dirname(bin),\n"
            "        stdio:['ignore','pipe','ignore'],signal,timeout:140000,\n"
            "        env:Object.fromEntries(Object.entries(process.env).filter(([key])=>\n"
            "          /^(HOME|USER|LOGNAME|TMPDIR|PATH|LANG|LC_ALL|LC_CTYPE|__CF_USER_TEXT_ENCODING)$/.test(key)))});\n"
            "      let output='';\n"
            "      child.stdout.setEncoding('utf8');\n"
            "      child.stdout.on('data',data=>{\n"
            "        if(output.length+data.length>512){child.kill();return}\n"
            "        output+=data;\n"
            "      });\n"
            "      child.once('error',reject);\n"
            "      child.once('close',code=>{\n"
            "        if(code!==0)return resolve({status:'unavailable'});\n"
            "        try{resolve(JSON.parse(output))}catch{resolve({status:'unavailable'})}\n"
            "      });\n"
            "    });\n"
            "  }\n"
            "  if(process.platform!=='win32')throw Error('Unsupported platform');",
            "location.mjs showDialog",
        )
    loc_path.write_text(loc_js, "utf-8")

    # 8. panel.js (idempotent; preserves embedded whispers pack verbatim)
    panel_path = plugin_dir / "panel.js"
    panel = panel_path.read_text("utf-8")
    if "const isMac=" not in panel:
        panel = re.sub(
            r"const effectsOnly=(true|false);",
            r"const effectsOnly=\1;\nconst isMac=/Mac|iPhone|iPad/i.test(navigator.platform||navigator.userAgent);",
            panel,
            count=1,
        )
    panel = replace_idempotent(
        panel,
        '  font:14px/1.5 \\"Segoe UI\\",\\"Microsoft YaHei UI\\",\\"PingFang SC\\",system-ui,sans-serif;\\n  --mono:Consolas,\\"Cascadia Mono\\",ui-monospace,monospace;',
        '  font:14px/1.5 -apple-system,BlinkMacSystemFont,\\"PingFang SC\\",\\"Segoe UI\\",\\"Microsoft YaHei UI\\",system-ui,sans-serif;\\n  --mono:\\"SF Mono\\",Menlo,Consolas,\\"Cascadia Mono\\",ui-monospace,monospace;',
        "panel.js host fonts",
    )
    panel = replace_idempotent(
        panel,
        '.menu kbd{font:12px/1.3 \\"Segoe UI\\",sans-serif;',
        '.menu kbd{font:12px/1.3 -apple-system,BlinkMacSystemFont,\\"PingFang SC\\",\\"Segoe UI\\",sans-serif;',
        "panel.js kbd font",
    )
    panel = replace_idempotent(
        panel,
        '.dew-speed{font:12px/16px \\"Segoe UI\\",\\"Microsoft YaHei UI\\",sans-serif;color:inherit;min-width:0;box-sizing:border-box;font-variant-numeric:tabular-nums}\\n.speed-line,.speed-foot{display:flex;align-items:baseline;gap:4px;white-space:nowrap}\\n.speed-value{margin-left:auto;font:600 13px/16px Consolas,monospace}\\n.speed-unit{font:11px/15px Consolas,monospace}',
        '.dew-speed{font:12px/16px -apple-system,BlinkMacSystemFont,\\"PingFang SC\\",\\"Segoe UI\\",\\"Microsoft YaHei UI\\",sans-serif;color:inherit;min-width:0;box-sizing:border-box;font-variant-numeric:tabular-nums}\\n.speed-line,.speed-foot{display:flex;align-items:baseline;gap:4px;white-space:nowrap}\\n.speed-value{margin-left:auto;font:600 13px/16px \\"SF Mono\\",Menlo,Consolas,monospace}\\n.speed-unit{font:11px/15px \\"SF Mono\\",Menlo,Consolas,monospace}',
        "panel.js speed fonts",
    )
    panel = replace_idempotent(
        panel,
        "  button(header,'undo','撤销 · Ctrl + Z','undo');\n  button(header,'redo','重做 · Ctrl + Shift + Z','redo');",
        "  button(header,'undo',isMac?'撤销 · ⌘ + Z':'撤销 · Ctrl + Z','undo');\n  button(header,'redo',isMac?'重做 · ⌘ + ⇧ + Z':'重做 · Ctrl + Shift + Z','redo');",
        "panel.js undo/redo labels",
    )
    panel = replace_idempotent(
        panel,
        "    denied:'Windows 未授权定位。可手动选址，或在系统的「隐私和安全性 → 位置」中检查权限。',\n"
        "    cancelled:'已取消定位，可以直接选择城市。',\n"
        "    busy:'另一扇窗口正在请求定位，请稍后重试。',\n"
        "    timeout:'定位超时，请重试或手动选择城市。',\n"
        "    unavailable:'暂时无法获取位置，请检查 Windows 定位服务，或手动选址。'",
        "    denied:isMac?'macOS 未授权定位。可手动选址，或在「系统设置 → 隐私与安全性 → 定位服务」中检查权限。':'Windows 未授权定位。可手动选址，或在系统的「隐私和安全性 → 位置」中检查权限。',\n"
        "    cancelled:'已取消定位，可以直接选择城市。',\n"
        "    busy:'另一扇窗口正在请求定位，请稍后重试。',\n"
        "    timeout:'定位超时，请重试或手动选择城市。',\n"
        "    unavailable:isMac?'暂时无法获取位置，请检查 macOS 定位服务，或手动选址。':'暂时无法获取位置，请检查 Windows 定位服务，或手动选址。'",
        "panel.js location error strings",
    )
    panel = replace_idempotent(
        panel,
        "layout.className='action';el('kbd',layout,'','Ctrl + Alt + L');icon(layout,'next')",
        "layout.className='action';el('kbd',layout,'',isMac?'⌃ + ⌥ + L':'Ctrl + Alt + L');icon(layout,'next')",
        "panel.js layout kbd",
    )
    panel = replace_idempotent(
        panel,
        "el('div',wsBody,'frame-hint','沿用 AGY 的入口与托盘。遇到草稿时保留原页面。')",
        "el('div',wsBody,'frame-hint',isMac?'沿用 AGY 的入口与菜单栏。遇到草稿时保留原页面。':'沿用 AGY 的入口与托盘。遇到草稿时保留原页面。')",
        "panel.js menubar hint",
    )
    panel = replace_idempotent(
        panel,
        "  for(const [k,desc] of [['Alt + Shift + D','打开/关闭晨露设置'],['Ctrl + Alt + L','调整壁纸与读数布局'],['M','开屏播放时静音'],['Esc','跳过开屏或关闭面板']]){",
        "  for(const [k,desc] of [[isMac?'⌥ + ⇧ + D':'Alt + Shift + D','打开/关闭晨露设置'],[isMac?'⌃ + ⌥ + L':'Ctrl + Alt + L','调整壁纸与读数布局'],['M','开屏播放时静音'],['Esc','跳过开屏或关闭面板']]){",
        "panel.js hotkey grid",
    )
    panel_path.write_text(panel, "utf-8")

    # 9. renderer.js (idempotent)
    renderer_path = plugin_dir / "renderer.js"
    renderer = renderer_path.read_text("utf-8")
    if "-apple-system,BlinkMacSystemFont" not in renderer:
        renderer = renderer.replace(
            '"Segoe UI","Microsoft YaHei UI",sans-serif',
            '-apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI","Microsoft YaHei UI",sans-serif',
        )
        renderer = renderer.replace("Consolas,monospace", '"SF Mono",Menlo,Consolas,monospace')
        renderer_path.write_text(renderer, "utf-8")

    # 10. wallpaper.js (idempotent; macOS fonts + gutter scroll-fade clip + AGY 2.43 overview selector)
    wp_path = plugin_dir / "wallpaper.js"
    wp = wp_path.read_text("utf-8")
    if "-apple-system,BlinkMacSystemFont" not in wp:
        wp = wp.replace(
            '\\"Segoe UI\\",\\"Microsoft YaHei UI\\",sans-serif',
            '-apple-system,BlinkMacSystemFont,\\"PingFang SC\\",\\"Segoe UI\\",\\"Microsoft YaHei UI\\",sans-serif',
        )
        wp = wp.replace(
            '"Segoe UI","Microsoft YaHei UI",sans-serif',
            '-apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI","Microsoft YaHei UI",sans-serif',
        )
        wp = wp.replace(
            '"Microsoft YaHei UI",sans-serif',
            '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei UI",sans-serif',
        )
        wp = wp.replace("Consolas,monospace", "ui-monospace,Menlo,Consolas,monospace")
    wp = replace_idempotent(
        wp,
        "  const canvasAncestorSkip='.surface-composer,[data-testid=\"overview-panel-host\"],dialog,[role=\"dialog\"],[role=\"alertdialog\"]'\n"
        "  const clearedCanvases=new Set()",
        "  const canvasAncestorSkip='.surface-composer,[data-testid=\"overview-panel-host\"],dialog,[role=\"dialog\"],[role=\"alertdialog\"]'\n"
        "  const fadeSkip='dialog,[role=\"dialog\"],[role=\"alertdialog\"],[role=\"menu\"],[role=\"listbox\"],[role=\"tooltip\"],.surface-composer,[data-testid=\"overview-panel-host-gutter\"],[data-testid=\"overview-panel-host-sibling\"],[data-testid=\"overview-panel\"],[data-side-panel-body],[data-testid=\"agent-response\"],[data-testid=\"user-message\"],button,a,input,textarea,img,svg,video,canvas,iframe'\n"
        "  const clearedCanvases=new Set()\n"
        "  const clippedFades=new Set()",
        "wallpaper.js clippedFades init",
    )
    wp = replace_idempotent(
        wp,
        "  function isFullPaneCanvas(node,bounds){\n"
        "    if(!node||node===pane||node===el||node.nodeType!==1||!pane?.contains(node)||node.contains(el))return false\n"
        "    if(node.matches(canvasSkip)||node.closest(canvasAncestorSkip))return false\n"
        "    const r=node.getBoundingClientRect()\n"
        "    return r.width>=bounds.width*0.85&&r.height>=bounds.height*0.70&&r.left<=bounds.left+48&&r.right>=bounds.right-48\n"
        "  }\n"
        "  function ensureCanvasStyle(){\n"
        "    if(document.getElementById(canvasStyleId))return\n"
        "    const style=document.createElement('style')\n"
        "    style.id=canvasStyleId\n"
        "    style.textContent='[data-main-content-body][data-rhine-dew-host]{position:relative!important}\\n[data-main-content-body] [data-rhine-dew-canvas]{background-color:transparent!important;background-image:none!important}\\n[data-main-content-body][data-rhine-dew-bg]{background-color:var(--rhine-dew-pane-bg)!important}'",
        "  function isFullPaneCanvas(node,bounds){\n"
        "    if(!node||node===pane||node===el||node.nodeType!==1||!pane?.contains(node)||node.contains(el))return false\n"
        "    if(node.matches(canvasSkip)||node.closest(canvasAncestorSkip))return false\n"
        "    const r=node.getBoundingClientRect()\n"
        "    return r.width>=bounds.width*0.85&&r.height>=bounds.height*0.70&&r.left<=bounds.left+48&&r.right>=bounds.right-48\n"
        "  }\n"
        "  function isGutterScrollFade(node,bounds){\n"
        "    if(!node||node===pane||node===el||node.nodeType!==1||!pane?.contains(node)||node.contains(el))return false\n"
        "    if(node.childElementCount>0||node.textContent?.trim())return false\n"
        "    if(node.matches(fadeSkip)||node.closest(fadeSkip))return false\n"
        "    const cs=getComputedStyle(node)\n"
        "    if(cs.pointerEvents!=='none'||!['absolute','fixed','sticky'].includes(cs.position))return false\n"
        "    if(bgAlpha(cs.backgroundColor)>0.02||!/linear-gradient\\(/i.test(cs.backgroundImage||''))return false\n"
        "    const r=node.getBoundingClientRect()\n"
        "    if(r.height<8||r.height>160||r.width<200)return false\n"
        "    return r.bottom>=bounds.top&&r.top<=bounds.bottom\n"
        "  }\n"
        "  function ensureCanvasStyle(){\n"
        "    if(document.getElementById(canvasStyleId))return\n"
        "    const style=document.createElement('style')\n"
        "    style.id=canvasStyleId\n"
        "    style.textContent='[data-main-content-body][data-rhine-dew-host]{position:relative!important}\\n[data-main-content-body] [data-rhine-dew-canvas]{background-color:transparent!important;background-image:none!important}\\n[data-main-content-body][data-rhine-dew-bg]{background-color:var(--rhine-dew-pane-bg)!important}\\n[data-main-content-body] [data-rhine-dew-fade]{left:var(--rhine-dew-fade-l)!important;right:var(--rhine-dew-fade-r)!important;width:auto!important;transition:none!important}'",
        "wallpaper.js isGutterScrollFade & CSS",
    )
    wp = replace_idempotent(
        wp,
        "  function restoreCanvases(removeStyle=false){\n"
        "    for(const node of clearedCanvases)node.removeAttribute('data-rhine-dew-canvas')\n"
        "    clearedCanvases.clear()\n"
        "    if(bgHost){\n"
        "      bgHost.removeAttribute('data-rhine-dew-host')\n"
        "      bgHost.removeAttribute('data-rhine-dew-bg')\n"
        "      bgHost.style.removeProperty('--rhine-dew-pane-bg')\n"
        "      bgHost=null\n"
        "    }\n"
        "    if(removeStyle)document.getElementById(canvasStyleId)?.remove()\n"
        "  }\n"
        "  function revealCanvases(bounds,left,right){\n"
        "    if(!pane?.isConnected)return\n"
        "    if(quiet||(left<48&&right<48)){restoreCanvases(false);return}\n"
        "    const sig=themeSignature()\n"
        "    if(sig!==lastThemeKey){restoreCanvases(false);lastThemeKey=sig}\n"
        "    for(const node of [...clearedCanvases]){\n"
        "      if(!node.isConnected||!pane.contains(node)||!isFullPaneCanvas(node,bounds)){\n"
        "        node.removeAttribute('data-rhine-dew-canvas')\n"
        "        clearedCanvases.delete(node)\n"
        "      }\n"
        "    }\n"
        "    ensureCanvasStyle()\n"
        "    const candidates=new Set()\n"
        "    for(let n=composer?.parentElement;n&&n!==pane;n=n.parentElement)candidates.add(n)",
        "  function restoreCanvases(removeStyle=false){\n"
        "    for(const node of clearedCanvases)node.removeAttribute('data-rhine-dew-canvas')\n"
        "    clearedCanvases.clear()\n"
        "    for(const node of clippedFades)node.removeAttribute('data-rhine-dew-fade')\n"
        "    clippedFades.clear()\n"
        "    if(bgHost){\n"
        "      bgHost.removeAttribute('data-rhine-dew-host')\n"
        "      bgHost.removeAttribute('data-rhine-dew-bg')\n"
        "      bgHost.style.removeProperty('--rhine-dew-pane-bg')\n"
        "      bgHost.style.removeProperty('--rhine-dew-fade-l')\n"
        "      bgHost.style.removeProperty('--rhine-dew-fade-r')\n"
        "      bgHost=null\n"
        "    }\n"
        "    if(removeStyle)document.getElementById(canvasStyleId)?.remove()\n"
        "  }\n"
        "  function revealCanvases(bounds,left,right,scale=1){\n"
        "    if(!pane?.isConnected)return\n"
        "    if(quiet||(left<48&&right<48)){restoreCanvases(false);return}\n"
        "    const sig=themeSignature()\n"
        "    if(sig!==lastThemeKey){restoreCanvases(false);lastThemeKey=sig}\n"
        "    for(const node of [...clearedCanvases]){\n"
        "      if(!node.isConnected||!pane.contains(node)||!isFullPaneCanvas(node,bounds)){\n"
        "        node.removeAttribute('data-rhine-dew-canvas')\n"
        "        clearedCanvases.delete(node)\n"
        "      }\n"
        "    }\n"
        "    for(const node of [...clippedFades]){\n"
        "      if(!node.isConnected||!pane.contains(node)||!isGutterScrollFade(node,bounds)){\n"
        "        node.removeAttribute('data-rhine-dew-fade')\n"
        "        clippedFades.delete(node)\n"
        "      }\n"
        "    }\n"
        "    ensureCanvasStyle()\n"
        "    const candidates=new Set()\n"
        "    const fadeCandidates=new Set(clippedFades)\n"
        "    for(let n=composer?.parentElement;n&&n!==pane;n=n.parentElement){\n"
        "      candidates.add(n)\n"
        "      for(const c of n.children){\n"
        "        fadeCandidates.add(c)\n"
        "        for(const gc of c.children)fadeCandidates.add(gc)\n"
        "      }\n"
        "    }",
        "wallpaper.js revealCanvases fade candidates",
    )
    wp = replace_idempotent(
        wp,
        "      for(const node of fresh){\n"
        "        if(!node.hasAttribute('data-rhine-dew-canvas'))node.setAttribute('data-rhine-dew-canvas','')\n"
        "        clearedCanvases.add(node)\n"
        "      }\n"
        "    }\n"
        "  }",
        "      for(const node of fresh){\n"
        "        if(!node.hasAttribute('data-rhine-dew-canvas'))node.setAttribute('data-rhine-dew-canvas','')\n"
        "        clearedCanvases.add(node)\n"
        "      }\n"
        "    }\n"
        "    const s=scale||1,textLeft=bounds.left+left*s,textRight=bounds.right-right*s\n"
        "    for(const node of fadeCandidates){\n"
        "      if(!isGutterScrollFade(node,bounds))continue\n"
        "      const r=node.getBoundingClientRect()\n"
        "      if(!clippedFades.has(node)&&r.left>=textLeft-2&&r.right<=textRight+2)continue\n"
        "      const op=(node.offsetParent||pane).getBoundingClientRect()\n"
        "      if(Math.abs(op.left-bounds.left)<=24&&Math.abs(op.right-bounds.right)<=24){\n"
        "        const fl=Math.max(0,Math.round((textLeft-op.left)/s))+'px'\n"
        "        const fr=Math.max(0,Math.round((op.right-textRight)/s))+'px'\n"
        "        if(pane.style.getPropertyValue('--rhine-dew-fade-l')!==fl)pane.style.setProperty('--rhine-dew-fade-l',fl)\n"
        "        if(pane.style.getPropertyValue('--rhine-dew-fade-r')!==fr)pane.style.setProperty('--rhine-dew-fade-r',fr)\n"
        "        bgHost=pane\n"
        "        if(!node.hasAttribute('data-rhine-dew-fade'))node.setAttribute('data-rhine-dew-fade','')\n"
        "        clippedFades.add(node)\n"
        "      }else if(!clearedCanvases.has(node)){\n"
        "        node.setAttribute('data-rhine-dew-canvas','')\n"
        "        clearedCanvases.add(node)\n"
        "      }\n"
        "    }\n"
        "  }",
        "wallpaper.js clip gutter scroll fades",
    )
    wp = replace_idempotent(
        wp,
        "    const panel=host?.querySelector('[data-testid=\"overview-panel-host-gutter\"]')||",
        "    const panel=host?.querySelector('[data-testid=\"overview-panel-host-gutter\"],[data-testid=\"overview-panel-host-sibling\"],[data-testid=\"overview-panel\"]')||",
        "wallpaper.js AGY 2.43 overview sibling selector",
    )
    wp = replace_idempotent(
        wp,
        "    revealCanvases(bounds,left,right)\n",
        "    revealCanvases(bounds,left,right,scale)\n",
        "wallpaper.js pass scale to revealCanvases",
    )
    wp = replace_idempotent(
        wp,
        "clearedCanvases:clearedCanvases.size,overviewAvoided:",
        "clearedCanvases:clearedCanvases.size,clippedFades:clippedFades.size,overviewAvoided:",
        "wallpaper.js state clippedFades",
    )
    wp_path.write_text(wp, "utf-8")

    # 11. loading.js (idempotent)
    load_path = plugin_dir / "loading.js"
    load_js = load_path.read_text("utf-8")
    load_js = replace_idempotent(
        load_js,
        "'font-family': 'Segoe UI, Arial, sans-serif'",
        "'font-family': '-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Segoe UI\", Arial, sans-serif'",
        "loading.js font-family",
    )
    load_path.write_text(load_js, "utf-8")

    # 12. dew-agy-ext.js (idempotent)
    patch_dew_ext_js(plugin_dir / "dew-agy-ext.js", version)

    # 13. Native helpers + 48 kHz stereo padded WAVs for USB audio devices
    ensure_native_helpers(macos_root, plugin_dir / "native")
    return prepare_stereo_completion_wavs(plugin_dir)


def stage_tools_and_launcher(macos_root: Path, unpacked_root: Path | None, home: Path) -> None:
    tools_dest = home / ".gemini" / "morning-dew-mac"
    tools_dest.mkdir(parents=True, exist_ok=True)

    scripts_src = macos_root / "scripts"
    shutil.copy2(scripts_src / "maintenance.py", tools_dest / "maintenance.py")
    for cmd_name in ("Start.command", "Check.command", "Uninstall.command", "Restore.command"):
        src = scripts_src / cmd_name
        if not src.is_file():
            src = macos_root / cmd_name
        dst = tools_dest / cmd_name
        shutil.copy2(src, dst)
        dst.chmod(0o755)

    if unpacked_root is not None:
        for html_name in ("Studio-AGY.html", "开屏预览.html"):
            src = unpacked_root / html_name
            if src.is_file():
                shutil.copy2(src, tools_dest / html_name)

    readme_src = macos_root / "README.md"
    if readme_src.is_file():
        shutil.copy2(readme_src, tools_dest / "README-macOS.md")

    apps_dir = home / "Applications"
    apps_dir.mkdir(parents=True, exist_ok=True)
    app_dest = apps_dir / "Antigravity · 晨露.app"
    prebuilt_app = macos_root / "Antigravity · 晨露.app"
    if not prebuilt_app.is_dir():
        prebuilt_app = macos_root / "build" / "Antigravity · 晨露.app"

    if prebuilt_app.is_dir():
        shutil.copytree(prebuilt_app, app_dest)
        (app_dest / "Contents/MacOS/LaunchMorningDew").chmod(0o755)
    else:
        (app_dest / "Contents/MacOS").mkdir(parents=True, exist_ok=True)
        (app_dest / "Contents/Resources").mkdir(parents=True, exist_ok=True)
        src_icon = Path("/Applications/Antigravity.app/Contents/Resources/icon.icns")
        if src_icon.is_file():
            shutil.copy2(src_icon, app_dest / "Contents/Resources/AppIcon.icns")
        launcher_sh = scripts_src / "LaunchMorningDew.sh"
        shutil.copy2(launcher_sh, app_dest / "Contents/MacOS/LaunchMorningDew")
        (app_dest / "Contents/MacOS/LaunchMorningDew").chmod(0o755)
        (app_dest / "Contents/Info.plist").write_text(
            """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>LaunchMorningDew</string>
  <key>CFBundleIdentifier</key><string>com.rhinelab.dew.launcher</string>
  <key>CFBundleName</key><string>Antigravity · 晨露</string>
  <key>CFBundleDisplayName</key><string>Antigravity · 晨露</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0.2</string>
  <key>CFBundleVersion</key><string>1021</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
""",
            "utf-8",
        )
        subprocess.run(
            ["/usr/bin/codesign", "--force", "--deep", "--sign", "-", str(app_dest)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )


def publish_tools(staged: Path, home: Path) -> None:
    # Only replace our known files, never the user's cache or an unrelated app.
    tools = Path(".gemini/morning-dew-mac")
    target = home / tools
    if target.is_symlink():
        raise RuntimeError("配套工具目录不能是符号链接。")
    target.mkdir(parents=True, exist_ok=True)
    app = Path("Applications/Antigravity · 晨露.app")
    launcher = home / app
    launcher.parent.mkdir(parents=True, exist_ok=True)
    old_app = staged / "previous.app"
    if launcher.is_symlink():
        raise RuntimeError("图形启动器不能是符号链接。")
    if launcher.exists():
        with (launcher / "Contents/Info.plist").open("rb") as f:
            if plistlib.load(f).get("CFBundleIdentifier") != "com.rhinelab.dew.launcher":
                raise RuntimeError(f"已存在同名的其他应用：{launcher}")
    for source in sorted((staged / tools).iterdir()):
        source.replace(target / source.name)
    if launcher.exists():
        launcher.rename(old_app)
    try:
        (staged / app).rename(launcher)
    except BaseException:
        if old_app.exists():
            old_app.rename(launcher)
        raise


def install_plugin(macos_root: Path, home: Path, node_cmd: str, zip_path: Path | None,
                   upgrade: bool) -> tuple[str, str]:
    base = home / ".gemini"
    target = base / "config/plugins/rhinelab-dew"
    base.mkdir(parents=True, exist_ok=True)
    if upgrade or target.exists() or target.is_symlink():
        maintenance.plugin_version(target)
    # A private sibling stage allows a single rename into the plugin directory.
    with tempfile.TemporaryDirectory(prefix=".morning-dew-stage-", dir=base) as td:
        stage = Path(td)
        plugin = stage / "rhinelab-dew"
        if zip_path is None:
            if not upgrade:
                raise RuntimeError("请选择已核实的晨露 ZIP。")
            version, edition = maintenance.check_plugin(target)
            print(f"[OK] 复用已有插件 v{version} 的{EDITION_LABELS[edition]}，本次仅更新 Mac 适配。")
            shutil.copytree(target, plugin, symlinks=True)
        else:
            # Verify and extract the same private copy, even if the selected
            # archive is moved or replaced while installation is in progress.
            if zip_path.is_symlink() or not zip_path.is_file():
                raise RuntimeError(f"找不到普通安装包文件：{zip_path}")
            archive = stage / "source.zip"
            shutil.copyfile(zip_path, archive)
            version, edition = verify_source_zip(archive)
            print(f"[OK] 核验官方安装包通过：{zip_name(version, edition)}")
            safe_extract_zip(archive, stage)
        # Raw Windows inputs do not include the Mac helpers yet.
        if maintenance.check_plugin(plugin, mac=False) != (version, edition):
            raise RuntimeError("插件版本或版型与来源不一致。")
        count = patch_plugin_for_macos(plugin, macos_root, node_cmd, version, edition)
        if edition == "voice":
            print(f"[信息] afconvert 已转换 {count}/{len(maintenance.CLIPS)} 条 48 kHz 双声道 WAV 语音，缺少 WAV 时使用原 MP3。")
        if maintenance.check_plugin(plugin) != (version, edition):
            raise RuntimeError("适配后插件版本或版型发生变化。")

        for js_file in (
            list(plugin.glob("*.js"))
            + list((plugin / "sidecars/opening").glob("*.mjs"))
            + list((plugin / "sidecars/opening").glob("*.cjs"))
        ):
            subprocess.check_call([node_cmd, "--check", str(js_file)])

        stage_tools_and_launcher(macos_root, stage if zip_path else None, stage)
        publish_tools(stage, home)
        backup = maintenance.activate_plugin(
            plugin, target, base / "morning-dew-backups", "pre-upgrade" if upgrade else "pre-install",
        )
        if backup:
            print(f"[OK] 已备份旧插件到 {backup}")
        return version, edition


def interactive_choose_source(cache_dir: Path, has_existing: bool) -> tuple[str, Path | None]:
    print("")
    print(f"  晨露 / Morning Dew {MAC_REVISION} · macOS 安装与升级向导（Apple Silicon）")
    print("  ====================================================================")
    if has_existing:
        print("  0) 仅更新当前版本的 Mac 适配，复用已导入的素材。升级到 1.0.2 请选择 1、2 或 3")
    print("  1) 自动下载官方三语版（MorningDew-1.0.2-Voice-win-x64.zip，约 118 MiB）")
    print("  2) 自动下载官方纯音效版（MorningDew-1.0.2-win-x64.zip，约 41 MiB）")
    print("  3) 使用已下载的本地官方 ZIP 文件")
    print("")
    default_choice = "0" if has_existing else "1"
    prompt = f"  请选择 [{'0/' if has_existing else ''}1/2/3]（默认 {default_choice}）: "
    choice = input(prompt).strip() or default_choice
    if has_existing and choice == "0":
        return ("upgrade", None)
    if choice == "1":
        return ("zip", download_official_zip("voice", cache_dir))
    if choice == "2":
        return ("zip", download_official_zip("effects", cache_dir))
    if choice == "3":
        raw = input("  请拖入或粘贴官方 ZIP 路径: ").strip()
        if (raw.startswith("'") and raw.endswith("'")) or (raw.startswith('"') and raw.endswith('"')):
            raw = raw[1:-1]
        raw = raw.replace("\\ ", " ")
        return ("zip", Path(raw).expanduser().absolute())
    raise RuntimeError("已取消安装。")


def main() -> int:
    parser = argparse.ArgumentParser(description=f"Install or upgrade Morning Dew {MAC_REVISION} for macOS")
    parser.add_argument("zip_path", nargs="?", help="Official Morning Dew 1.0.2 or 1.0.1 ZIP")
    parser.add_argument("--download", choices=["voice", "effects"], help="Download official agy-v1.0.2 ZIP directly")
    parser.add_argument("--upgrade", action="store_true", help="Upgrade existing installation. Without ZIP or --download, keep the plugin version and refresh the adapter only.")
    parser.add_argument("--home", help="Override target HOME directory (for sandboxed testing)")
    parser.add_argument("--allow-running", action="store_true", help="Allow installing even if Antigravity is running")
    args = parser.parse_args()

    if platform.system() != "Darwin":
        raise RuntimeError("本安装脚本仅支持 macOS。")
    if platform.machine() != "arm64":
        print("[警告] 本预览面向 Apple Silicon (arm64)，检测到架构:", platform.machine())

    macos_root = Path(__file__).resolve().parent
    if macos_root.name == "scripts":
        macos_root = macos_root.parent

    home = Path(args.home).expanduser().resolve() if args.home else Path.home()
    is_sandbox = args.home is not None

    if not is_sandbox and not args.allow_running:
        running = subprocess.run(["/usr/bin/pgrep", "-x", "Antigravity"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if running.returncode == 0:
            raise RuntimeError("检测到 Antigravity 正在运行。请先保存工作，按 ⌘+Q 完全退出后再安装（或传 --allow-running 强制覆盖后手动重启）。")

    target_plugin = home / ".gemini" / "config" / "plugins" / "rhinelab-dew"
    cache_dir = home / ".gemini" / "morning-dew-mac" / "cache"

    if args.zip_path and args.download:
        parser.error("请选择本地 ZIP 或 --download 其中一项。")
    upgrade = args.upgrade
    zip_path = None
    if args.zip_path:
        zip_path = Path(args.zip_path).expanduser().absolute()
    elif args.download:
        zip_path = download_official_zip(args.download, cache_dir)
    elif not upgrade:
        mode, zip_path = interactive_choose_source(cache_dir, (target_plugin / "plugin.json").is_file())
        upgrade = mode == "upgrade"

    node_cmd = detect_node_binary(home)
    print(f"[OK] 选用 Node 运行环境: {node_cmd}")
    version, edition = install_plugin(macos_root, home, node_cmd, zip_path, upgrade)
    action_label = "升级成功" if upgrade else "安装成功"
    print("")
    print(f"[完成] 晨露 Morning Dew v{version}（{EDITION_LABELS[edition]}）macOS 适配 {MAC_REVISION} {action_label}！")
    print(f"  插件目录: {target_plugin}")
    print(f"  配套工具: {home / '.gemini/morning-dew-mac'}")
    print(f"  图形启动: {home / 'Applications/Antigravity · 晨露.app'}")
    print(f"  诊断日志: {home / '.gemini/antigravity/sidecar_data/rhinelab-dew/opening/data/notification.log'}")
    print("  下一步: 请使用「Antigravity · 晨露.app」或 Start.command 启动 Antigravity，进入工作区后按 ⌥ + ⇧ + D 打开设置。")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print(f"\n[错误] {exc}", file=sys.stderr)
        sys.exit(1)
