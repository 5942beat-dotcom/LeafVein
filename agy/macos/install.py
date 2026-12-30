#!/usr/bin/env python3
"""Morning Dew 1.0.1 macOS installer & local adapter (Apple Silicon / macOS 14+).

Extracts the user's verified official MorningDew-1.0.1-Voice-win-x64.zip or
MorningDew-1.0.1-win-x64.zip locally, applies macOS adaptations without
redistributing copyrighted media, installs ~/.gemini/config/plugins/rhinelab-dew,
~/.gemini/morning-dew-mac/, and ~/Applications/Antigravity · 晨露.app.
"""

import argparse
import datetime
import hashlib
import json
import os
import platform
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path

VERSION = "1.0.1"
OFFICIAL_ZIPS = {
    "voice": {
        "filename": f"MorningDew-{VERSION}-Voice-win-x64.zip",
        "sha256": "30f63ce517abc1012e8c6bbd49fd7127a898dc66d196bd95d1d8e996b8bc7f03",
        "url": f"https://github.com/5942beat-dotcom/LeafVein/releases/download/agy-v{VERSION}/MorningDew-{VERSION}-Voice-win-x64.zip",
        "label": "三语版（含中/日/英配音）",
    },
    "effects": {
        "filename": f"MorningDew-{VERSION}-win-x64.zip",
        "sha256": "8b6558823782fa4c68895797d0691fd3faf2fd974c77a0d0ec3e5bb1879c5c59",
        "url": f"https://github.com/5942beat-dotcom/LeafVein/releases/download/agy-v{VERSION}/MorningDew-{VERSION}-win-x64.zip",
        "label": "纯音效版（无人声）",
    },
}
SHA_TO_EDITION = {v["sha256"]: k for k, v in OFFICIAL_ZIPS.items()}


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
            # Reject symlinks inside zip (POSIX mode 0o120000)
            if (info.external_attr >> 16) & 0o170000 == 0o120000:
                raise RuntimeError(f"拒绝压缩包中的符号链接: {name}")
            target = (dest_real / name).resolve()
            if dest_real != target and dest_real not in target.parents:
                raise RuntimeError(f"压缩包路径越界: {name}")
        zf.extractall(dest_real)


def download_official_zip(edition: str, cache_dir: Path) -> Path:
    spec = OFFICIAL_ZIPS[edition]
    cache_dir.mkdir(parents=True, exist_ok=True)
    target = cache_dir / spec["filename"]
    if target.is_file():
        digest = sha256_file(target)
        if digest == spec["sha256"]:
            print(f"[OK] 复用本机缓存并校验通过: {target}")
            return target
        target.unlink()

    print(f"正在下载官方 {spec['label']}: {spec['url']}")
    tmp = target.with_suffix(".zip.part")
    req = urllib.request.Request(
        spec["url"],
        headers={"User-Agent": f"MorningDew-macOS-Installer/{VERSION}"},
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
                print(f"\r  下载进度: {pct:3d}% ({done // (1024 * 1024)} / {total // (1024 * 1024)} MiB)", end="", flush=True)
    print()
    digest = sha256_file(tmp)
    if digest != spec["sha256"]:
        tmp.unlink(missing_ok=True)
        raise RuntimeError(
            f"下载文件 SHA-256 校验失败！\n  期望: {spec['sha256']}\n  实际: {digest}"
        )
    tmp.replace(target)
    print(f"[OK] 官方安装包 SHA-256 核验通过: {digest}")
    return target


def verify_source_zip(zip_path: Path) -> str:
    if not zip_path.is_file() or zip_path.is_symlink():
        raise RuntimeError(f"找不到普通安装包文件: {zip_path}")
    digest = sha256_file(zip_path)
    edition = SHA_TO_EDITION.get(digest)
    if not edition:
        expected_lines = "\n".join(
            f"  - {v['filename']}: {v['sha256']}" for v in OFFICIAL_ZIPS.values()
        )
        raise RuntimeError(
            f"安装包 SHA-256 与官方 agy-v{VERSION} 不一致，已拒绝安装。\n"
            f"  当前文件: {zip_path}\n  实际摘要: {digest}\n  官方摘要:\n{expected_lines}"
        )
    return edition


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


def patch_plugin_for_macos(plugin_dir: Path, macos_root: Path, node_cmd: str, edition: str) -> None:
    # 1. plugin.json
    pjson_path = plugin_dir / "plugin.json"
    pjson = json.loads(pjson_path.read_text("utf-8"))
    if pjson.get("name") != "rhinelab-dew" or pjson.get("version") != VERSION:
        raise RuntimeError(f"插件清单版本不匹配: {pjson}")
    pjson["description"] = (
        "用 Option + Shift + D（Alt + Shift + D）打开晨露设置。"
        + (
            "保留角色画面、环境音、休息字幕与提示音（纯音效版）。"
            if edition == "effects"
            else "开屏、悄悄话、任务完成与审批提醒共用中、日、英配音选择。"
        )
        + "macOS 适配版，仅供本机使用。"
    )
    pjson_path.write_text(json.dumps(pjson, ensure_ascii=False, indent=2) + "\n", "utf-8")

    # 2. sidecars/opening/sidecar.json
    sidecar_dir = plugin_dir / "sidecars" / "opening"
    sjson_path = sidecar_dir / "sidecar.json"
    sjson = json.loads(sjson_path.read_text("utf-8"))
    sjson["command"] = node_cmd
    sjson["args"] = ["--no-warnings", "main.mjs", VERSION]
    sjson["description"] = "在本机 AGY 工作区显示开屏和壁纸，支持休息、任务完成与审批提醒（macOS 适配）。"
    sjson_path.write_text(json.dumps(sjson, ensure_ascii=False, indent=2) + "\n", "utf-8")

    # 3. sidecars/opening/bridge.mjs
    bridge_path = sidecar_dir / "bridge.mjs"
    bridge = bridge_path.read_text("utf-8")
    bridge = replace_once(
        bridge,
        "import fs from 'node:fs'\nimport path from 'node:path'",
        "import fs from 'node:fs'\nimport os from 'node:os'\nimport path from 'node:path'",
        "bridge.mjs os import",
    )
    bridge = replace_once(
        bridge,
        "path.join(process.env.USERPROFILE,'.gemini','antigravity','sidecar_data','rhinelab-dew','opening','data')",
        "path.join(process.env.USERPROFILE || os.homedir(),'.gemini','antigravity','sidecar_data','rhinelab-dew','opening','data')",
        "bridge.mjs data dir",
    )
    bridge = replace_once(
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

    # 4. sidecars/opening/main.mjs (allow full path node / agy-node on legacy reload)
    main_path = sidecar_dir / "main.mjs"
    main_js = main_path.read_text("utf-8")
    main_js = replace_once(
        main_js,
        "installed.command!=='node'",
        "!['node','agy-node'].includes(path.basename(installed.command||''))",
        "main.mjs node command check",
    )
    main_path.write_text(main_js, "utf-8")

    # 5. sidecars/opening/sound.mjs
    sound_path = sidecar_dir / "sound.mjs"
    sound_js = sound_path.read_text("utf-8")
    sound_js = replace_once(
        sound_js,
        "return spawn(path.join(root,'native','DewAudio.exe'),[mode,voice],{stdio:['pipe','pipe','ignore'],windowsHide:true,shell:false})",
        "const bin=process.platform==='win32'?'DewAudio.exe':'DewAudio'\n"
        "  return spawn(path.join(root,'native',bin),[mode,voice],{stdio:['pipe','pipe','ignore'],windowsHide:true,shell:false})",
        "sound.mjs helper binary",
    )
    sound_path.write_text(sound_js, "utf-8")

    # 6. sidecars/opening/location.mjs
    loc_path = sidecar_dir / "location.mjs"
    loc_js = loc_path.read_text("utf-8")
    loc_js = replace_once(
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

    # 7. sidecars/opening/usage.mjs
    usage_src = macos_root / "usage-macos.mjs"
    if not usage_src.is_file():
        usage_src = macos_root / "scripts" / "usage-macos.mjs"
    shutil.copy2(usage_src, sidecar_dir / "usage.mjs")

    # 8. panel.js (preserve embedded whispers pack verbatim; patch macOS labels/fonts)
    panel_path = plugin_dir / "panel.js"
    panel = panel_path.read_text("utf-8")
    panel = re.sub(
        r"const effectsOnly=(true|false);",
        r"const effectsOnly=\1;\nconst isMac=/Mac|iPhone|iPad/i.test(navigator.platform||navigator.userAgent);",
        panel,
        count=1,
    )
    panel = replace_once(
        panel,
        '  font:14px/1.5 \\"Segoe UI\\",\\"Microsoft YaHei UI\\",\\"PingFang SC\\",system-ui,sans-serif;\\n  --mono:Consolas,\\"Cascadia Mono\\",ui-monospace,monospace;',
        '  font:14px/1.5 -apple-system,BlinkMacSystemFont,\\"PingFang SC\\",\\"Segoe UI\\",\\"Microsoft YaHei UI\\",system-ui,sans-serif;\\n  --mono:\\"SF Mono\\",Menlo,Consolas,\\"Cascadia Mono\\",ui-monospace,monospace;',
        "panel.js host fonts",
    )
    panel = replace_once(
        panel,
        '.menu kbd{font:12px/1.3 \\"Segoe UI\\",sans-serif;',
        '.menu kbd{font:12px/1.3 -apple-system,BlinkMacSystemFont,\\"PingFang SC\\",\\"Segoe UI\\",sans-serif;',
        "panel.js kbd font",
    )
    panel = replace_once(
        panel,
        '.dew-speed{font:12px/16px \\"Segoe UI\\",\\"Microsoft YaHei UI\\",sans-serif;color:inherit;min-width:0;box-sizing:border-box;font-variant-numeric:tabular-nums}\\n.speed-line,.speed-foot{display:flex;align-items:baseline;gap:4px;white-space:nowrap}\\n.speed-value{margin-left:auto;font:600 13px/16px Consolas,monospace}\\n.speed-unit{font:11px/15px Consolas,monospace}',
        '.dew-speed{font:12px/16px -apple-system,BlinkMacSystemFont,\\"PingFang SC\\",\\"Segoe UI\\",\\"Microsoft YaHei UI\\",sans-serif;color:inherit;min-width:0;box-sizing:border-box;font-variant-numeric:tabular-nums}\\n.speed-line,.speed-foot{display:flex;align-items:baseline;gap:4px;white-space:nowrap}\\n.speed-value{margin-left:auto;font:600 13px/16px \\"SF Mono\\",Menlo,Consolas,monospace}\\n.speed-unit{font:11px/15px \\"SF Mono\\",Menlo,Consolas,monospace}',
        "panel.js speed fonts",
    )
    panel = replace_once(
        panel,
        "  button(header,'undo','撤销 · Ctrl + Z','undo');\n  button(header,'redo','重做 · Ctrl + Shift + Z','redo');",
        "  button(header,'undo',isMac?'撤销 · ⌘ + Z':'撤销 · Ctrl + Z','undo');\n  button(header,'redo',isMac?'重做 · ⌘ + ⇧ + Z':'重做 · Ctrl + Shift + Z','redo');",
        "panel.js undo/redo labels",
    )
    panel = replace_once(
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
    panel = replace_once(
        panel,
        "layout.className='action';el('kbd',layout,'','Ctrl + Alt + L');icon(layout,'next')",
        "layout.className='action';el('kbd',layout,'',isMac?'⌃ + ⌥ + L':'Ctrl + Alt + L');icon(layout,'next')",
        "panel.js layout kbd",
    )
    panel = replace_once(
        panel,
        "el('div',wsBody,'frame-hint','沿用 AGY 的入口与托盘。遇到草稿时保留原页面。')",
        "el('div',wsBody,'frame-hint',isMac?'沿用 AGY 的入口与菜单栏。遇到草稿时保留原页面。':'沿用 AGY 的入口与托盘。遇到草稿时保留原页面。')",
        "panel.js menubar hint",
    )
    panel = replace_once(
        panel,
        "  for(const [k,desc] of [['Alt + Shift + D','打开/关闭晨露设置'],['Ctrl + Alt + L','调整壁纸与读数布局'],['M','开屏播放时静音'],['Esc','跳过开屏或关闭面板']]){",
        "  for(const [k,desc] of [[isMac?'⌥ + ⇧ + D':'Alt + Shift + D','打开/关闭晨露设置'],[isMac?'⌃ + ⌥ + L':'Ctrl + Alt + L','调整壁纸与读数布局'],['M','开屏播放时静音'],['Esc','跳过开屏或关闭面板']]){",
        "panel.js hotkey grid",
    )
    panel_path.write_text(panel, "utf-8")

    # 9. renderer.js
    renderer_path = plugin_dir / "renderer.js"
    renderer = renderer_path.read_text("utf-8")
    renderer = renderer.replace(
        '"Segoe UI","Microsoft YaHei UI",sans-serif',
        '-apple-system,BlinkMacSystemFont,"PingFang SC","Segoe UI","Microsoft YaHei UI",sans-serif',
    )
    renderer = renderer.replace("Consolas,monospace", '"SF Mono",Menlo,Consolas,monospace')
    renderer_path.write_text(renderer, "utf-8")

    # 10. wallpaper.js (preserves 1.0.1 trackOverview & avoidOverview intact)
    wp_path = plugin_dir / "wallpaper.js"
    wp = wp_path.read_text("utf-8")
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
    wp_path.write_text(wp, "utf-8")

    # 11. loading.js
    load_path = plugin_dir / "loading.js"
    load_js = load_path.read_text("utf-8")
    load_js = replace_once(
        load_js,
        "'font-family': 'Segoe UI, Arial, sans-serif'",
        "'font-family': '-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Segoe UI\", Arial, sans-serif'",
        "loading.js font-family",
    )
    load_path.write_text(load_js, "utf-8")

    # 12. dew-agy-ext.js
    ext_path = plugin_dir / "dew-agy-ext.js"
    ext_js = ext_path.read_text("utf-8")
    ext_js = replace_once(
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
    ext_path.write_text(ext_js, "utf-8")

    # 13. Native helpers
    ensure_native_helpers(macos_root, plugin_dir / "native")


def install_tools_and_launcher(macos_root: Path, unpacked_root: Path, home: Path) -> None:
    tools_dest = home / ".gemini" / "morning-dew-mac"
    tools_dest.mkdir(parents=True, exist_ok=True)

    scripts_src = macos_root / "scripts"
    for cmd_name in ("Start.command", "Check.command", "Uninstall.command", "Restore.command"):
        src = scripts_src / cmd_name
        if not src.is_file():
            src = macos_root / cmd_name
        dst = tools_dest / cmd_name
        shutil.copy2(src, dst)
        dst.chmod(0o755)

    for html_name in ("Studio-AGY.html", "开屏预览.html"):
        src = unpacked_root / html_name
        if src.is_file():
            shutil.copy2(src, tools_dest / html_name)

    readme_src = macos_root / "README.md"
    if readme_src.is_file():
        shutil.copy2(readme_src, tools_dest / "README-macOS.md")

    # Install Antigravity · 晨露.app into ~/Applications
    apps_dir = home / "Applications"
    apps_dir.mkdir(parents=True, exist_ok=True)
    app_dest = apps_dir / "Antigravity · 晨露.app"
    prebuilt_app = macos_root / "Antigravity · 晨露.app"
    if not prebuilt_app.is_dir():
        prebuilt_app = macos_root / "build" / "Antigravity · 晨露.app"

    if app_dest.exists():
        shutil.rmtree(app_dest)

    if prebuilt_app.is_dir():
        shutil.copytree(prebuilt_app, app_dest)
        (app_dest / "Contents/MacOS/LaunchMorningDew").chmod(0o755)
    else:
        # Build minimal launcher bundle on the fly if running directly from source tree.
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
  <key>CFBundleShortVersionString</key><string>1.0.1</string>
  <key>CFBundleVersion</key><string>1.0.1</string>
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
            check=False,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )


def backup_existing_plugin(target_plugin: Path, backup_root: Path) -> Path | None:
    if not target_plugin.exists():
        return None
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d-%H%M%S")
    slot = backup_root / f"pre-install-{stamp}"
    suffix = 1
    while slot.exists():
        slot = backup_root / f"pre-install-{stamp}-{suffix}"
        suffix += 1
    slot.mkdir(parents=True, exist_ok=True)
    dest = slot / "rhinelab-dew"
    shutil.move(str(target_plugin), str(dest))
    return dest


def interactive_choose_source(cache_dir: Path) -> Path:
    print("")
    print(f"  晨露 / Morning Dew {VERSION} · macOS 安装向导（Apple Silicon）")
    print("  ==============================================================")
    print("  1) 自动下载官方三语版（MorningDew-1.0.1-Voice-win-x64.zip，约 118 MiB）")
    print("  2) 自动下载官方纯音效版（MorningDew-1.0.1-win-x64.zip，约 41 MiB）")
    print("  3) 使用已下载的本地官方 ZIP 文件")
    print("")
    choice = input("  请选择 [1/2/3]（默认 1）: ").strip() or "1"
    if choice == "1":
        return download_official_zip("voice", cache_dir)
    if choice == "2":
        return download_official_zip("effects", cache_dir)
    if choice == "3":
        raw = input("  请拖入或粘贴官方 ZIP 路径: ").strip()
        # Handle Finder drag-and-drop shell escaping/quotes
        if (raw.startswith("'") and raw.endswith("'")) or (raw.startswith('"') and raw.endswith('"')):
            raw = raw[1:-1]
        raw = raw.replace("\\ ", " ")
        return Path(raw).expanduser().resolve()
    raise RuntimeError("已取消安装。")


def main() -> int:
    parser = argparse.ArgumentParser(description=f"Install Morning Dew {VERSION} for macOS")
    parser.add_argument("zip_path", nargs="?", help="Path to official MorningDew-1.0.1-*-win-x64.zip")
    parser.add_argument("--download", choices=["voice", "effects"], help="Download official agy-v1.0.1 ZIP directly")
    parser.add_argument("--home", help="Override target HOME directory (for sandboxed testing)")
    parser.add_argument("--allow-running", action="store_true", help="Allow installing even if Antigravity is running")
    args = parser.parse_args()

    if platform.system() != "Darwin":
        raise RuntimeError("本安装脚本仅支持 macOS。")
    if platform.machine() != "arm64":
        print("[警告] 当前仅在 Apple Silicon (arm64) 验证，检测到架构:", platform.machine())

    macos_root = Path(__file__).resolve().parent
    if macos_root.name == "scripts":
        macos_root = macos_root.parent

    home = Path(args.home).expanduser().resolve() if args.home else Path.home()
    is_sandbox = args.home is not None

    if not is_sandbox and not args.allow_running:
        running = subprocess.run(["/usr/bin/pgrep", "-x", "Antigravity"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if running.returncode == 0:
            raise RuntimeError("检测到 Antigravity 正在运行。请先保存工作，按 ⌘+Q 完全退出后再安装（或传 --allow-running 强制覆盖后手动重启）。")

    cache_dir = home / ".gemini" / "morning-dew-mac" / "cache"
    if args.zip_path:
        zip_path = Path(args.zip_path).expanduser().resolve()
    elif args.download:
        zip_path = download_official_zip(args.download, cache_dir)
    else:
        zip_path = interactive_choose_source(cache_dir)

    edition = verify_source_zip(zip_path)
    print(f"[OK] 核验官方安装包通过: {OFFICIAL_ZIPS[edition]['filename']} ({OFFICIAL_ZIPS[edition]['label']})")

    node_cmd = detect_node_binary(Path.home())
    print(f"[OK] 选用 Node 运行环境: {node_cmd}")

    with tempfile.TemporaryDirectory(prefix="morning-dew-mac-") as tmp_dir:
        tmp_root = Path(tmp_dir)
        safe_extract_zip(zip_path, tmp_root)
        plugin_src = tmp_root / "rhinelab-dew"
        if not (plugin_src / "plugin.json").is_file():
            raise RuntimeError("安装包内缺少 rhinelab-dew/plugin.json")

        patch_plugin_for_macos(plugin_src, macos_root, node_cmd, edition)

        # Syntax check every JS/MJS/CJS before touching user's plugin directory
        for js_file in list(plugin_src.glob("*.js")) + list((plugin_src / "sidecars/opening").glob("*.mjs")) + list((plugin_src / "sidecars/opening").glob("*.cjs")):
            subprocess.check_call([node_cmd, "--check", str(js_file)])

        target_plugin = home / ".gemini" / "config" / "plugins" / "rhinelab-dew"
        target_plugin.parent.mkdir(parents=True, exist_ok=True)
        backup = backup_existing_plugin(target_plugin, home / ".gemini" / "morning-dew-backups")
        if backup:
            print(f"[OK] 已备份旧插件到: {backup}")

        shutil.copytree(plugin_src, target_plugin)
        install_tools_and_launcher(macos_root, tmp_root, home)

    print("")
    print(f"[完成] 晨露 Morning Dew {VERSION}（{OFFICIAL_ZIPS[edition]['label']}）macOS 适配安装成功！")
    print(f"  插件目录: {home / '.gemini/config/plugins/rhinelab-dew'}")
    print(f"  配套工具: {home / '.gemini/morning-dew-mac'}")
    print(f"  图形启动: {home / 'Applications/Antigravity · 晨露.app'}")
    print("  下一步: 请使用「Antigravity · 晨露.app」或 Start.command 启动 Antigravity，进入工作区后按 ⌥ + ⇧ + D 打开设置。")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print(f"\n[错误] {exc}", file=sys.stderr)
        sys.exit(1)
