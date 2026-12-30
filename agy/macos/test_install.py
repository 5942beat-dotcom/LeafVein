#!/usr/bin/env python3
"""Isolated end-to-end tests for Morning Dew 1.0.1 macOS installer & native helpers."""

import json
import os
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

MACOS_DIR = Path(__file__).resolve().parent
INSTALL_PY = MACOS_DIR / "install.py"


def run_cmd(cmd, env=None, check=True):
    return subprocess.run(cmd, env=env, text=True, capture_output=True, check=check)


def main() -> int:
    if len(sys.argv) != 2:
        print("Usage: python3 agy/macos/test_install.py /path/to/MorningDew-1.0.1-Voice-win-x64.zip", file=sys.stderr)
        return 2
    official_zip = Path(sys.argv[1]).expanduser().resolve()
    if not official_zip.is_file():
        print(f"Missing official zip: {official_zip}", file=sys.stderr)
        return 2

    with tempfile.TemporaryDirectory(prefix="dew-mac-test-") as td:
        tmp = Path(td)
        fake_home = tmp / "home"
        fake_home.mkdir()

        # 1. Verify tampered ZIP is rejected by SHA-256 check
        bad_zip = tmp / "tampered.zip"
        with zipfile.ZipFile(bad_zip, "w") as zf:
            zf.writestr("rhinelab-dew/plugin.json", "{}")
        res_bad = run_cmd([sys.executable, str(INSTALL_PY), str(bad_zip), "--home", str(fake_home)], check=False)
        assert res_bad.returncode != 0, "Expected tampered zip to fail SHA-256 verification"
        print("[PASS] Tampered ZIP rejected")

        # 2. Full isolated install from verified official 1.0.1 ZIP
        res_ok = run_cmd([sys.executable, str(INSTALL_PY), str(official_zip), "--home", str(fake_home)])
        assert "安装成功" in res_ok.stdout, res_ok.stdout
        print("[PASS] Isolated 1.0.1 install succeeded")

        plugin = fake_home / ".gemini/config/plugins/rhinelab-dew"
        pjson = json.loads((plugin / "plugin.json").read_text("utf-8"))
        sjson = json.loads((plugin / "sidecars/opening/sidecar.json").read_text("utf-8"))
        assert pjson["name"] == "rhinelab-dew" and pjson["version"] == "1.0.1"
        assert sjson["args"] == ["--no-warnings", "main.mjs", "1.0.1"]
        assert not (plugin / "native/DewAudio.exe").exists()
        assert not (plugin / "native/LocationDialog.ps1").exists()
        assert (plugin / "native/DewAudio").is_file()
        assert (plugin / "native/DewLocation.app/Contents/MacOS/DewLocation").is_file()
        wp_text = (plugin / "wallpaper.js").read_text("utf-8")
        assert "trackOverview" in wp_text
        assert "isGutterScrollFade" in wp_text and "data-rhine-dew-fade" in wp_text
        assert "overview-panel-host-sibling" in wp_text
        run_cmd([sjson["command"], "--check", str(plugin / "wallpaper.js")])
        assert (fake_home / "Applications/Antigravity · 晨露.app/Contents/MacOS/LaunchMorningDew").is_file()
        assert (fake_home / ".gemini/morning-dew-mac/Studio-AGY.html").is_file()
        print("[PASS] Manifests, 1.0.1 wallpaper overview fix, and bundle layout verified")

        # 3. Verify all 6 trilingual MP4 tracks via bridge.mjs + DewAudio handshake + watchdog
        node_bin = sjson["command"]
        bridge_url = (plugin / "sidecars/opening/bridge.mjs").as_uri()
        usage_url = (plugin / "sidecars/opening/usage.mjs").as_uri()
        test_js = f"""
import assert from 'node:assert/strict';
import {{spawn}} from 'node:child_process';
import * as bridge from {json.dumps(bridge_url)};
import {{normalise, extractProxyPortFromCmd}} from {json.dumps(usage_url)};

const cfg = bridge.forPanel(bridge.settings());
for (const v of ['ja','zh','en']) {{
  assert.equal(cfg.openingReady[v].short, true);
  assert.equal(cfg.openingReady[v].full, true);
}}
assert.equal(extractProxyPortFromCmd('/Applications/Antigravity.app/Contents/MacOS/Antigravity --proxy-server=http://127.0.0.1:7890'), '7890');
assert.equal(extractProxyPortFromCmd('/Applications/Antigravity.app/Contents/MacOS/Antigravity --remote-debugging-port=0'), '');
assert.throws(() => extractProxyPortFromCmd('/Applications/Antigravity.app/Contents/MacOS/Antigravity --no-proxy-server --proxy-server=127.0.0.1:7890'));
const n = normalise(JSON.stringify({{status:'SUCCESS',command:{{data:{{groups:[{{buckets:[{{id:'gemini-5h',window:'5h',remaining_fraction:0.8}}]}}]}}}}}}));
assert.equal(n.phase, 'ready');
assert.equal(n.rows['gemini-5h'].fraction, 0.8);

const bin = {json.dumps(str(plugin / 'native/DewAudio'))};
for (const [mode, voice] of [['short','ja'],['full','ja'],['short','zh'],['full','zh'],['short','en'],['full','en']]) {{
  const r = await new Promise(resolve => {{
    const p = spawn(bin, [mode, voice], {{stdio:['pipe','pipe','pipe']}});
    let out = '';
    p.stdout.on('data', d => {{ out += d.toString(); if (out.includes('ready')) p.stdin.end(Buffer.from([50,0,0])); }});
    p.on('exit', code => resolve({{code, out: out.trim()}}));
  }});
  assert.equal(r.code, 0, mode + ':' + voice);
  assert.equal(r.out, 'ready', mode + ':' + voice);
}}
"""
        run_cmd([node_bin, "--input-type=module", "-e", test_js])
        print("[PASS] bridge.mjs, usage.mjs proxy parser, and all 6 DewAudio tracks verified")

        # 4. Verify DewAudio 1.8s watchdog exits cleanly without EOF
        t0 = time.monotonic()
        p = subprocess.Popen(
            [str(plugin / "native/DewAudio"), "short", "ja"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        ready = p.stdout.readline().decode().strip()
        assert ready == "ready"
        p.stdin.write(bytes([50, 0, 0]))
        p.stdin.flush()
        code = p.wait(timeout=6)
        elapsed = time.monotonic() - t0
        assert code == 0 and 1.6 <= elapsed <= 5.0, f"Unexpected watchdog: code={code}, elapsed={elapsed:.2f}s"
        print(f"[PASS] DewAudio 1.8s watchdog verified ({elapsed:.2f}s)")

        # 5. Verify DewLocation.app --inspect
        loc = run_cmd([str(plugin / "native/DewLocation.app/Contents/MacOS/DewLocation"), "--inspect"])
        loc_data = json.loads(loc.stdout.strip())
        assert loc_data.get("inspect") is True
        print("[PASS] DewLocation.app --inspect verified")

        # 6. Verify Check.command runs cleanly in isolated HOME
        env = dict(os.environ, HOME=str(fake_home))
        chk = run_cmd(["bash", str(fake_home / ".gemini/morning-dew-mac/Check.command")], env=env)
        assert "v1.0.1" in chk.stdout and "6/6" in chk.stdout and "11/11" in chk.stdout
        print("[PASS] Check.command verified")

    print("\nALL MACOS 1.0.1 INSTALL & HELPER TESTS PASSED!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
