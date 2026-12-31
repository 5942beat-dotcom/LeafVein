#!/usr/bin/env python3
"""Regression tests for Morning Dew macOS alert playback, stereo WAV
preparation, direct upgrade preservation, and privacy-safe notification logging.

Run: python3 agy/macos/test_notifications.py [/path/to/MorningDew-1.0.2-Voice-win-x64.zip]
"""

import json
import os
import subprocess
import sys
import tempfile
import unittest
import wave
from pathlib import Path

MACOS_DIR = Path(__file__).resolve().parent
ALERTS_MJS = MACOS_DIR / "alerts-macos.mjs"
INSTALL_PY = MACOS_DIR / "install.py"


def find_node():
    for cand in (
        "/opt/homebrew/bin/node",
        "/usr/local/bin/node",
        str(Path.home() / "Library/Application Support/Antigravity/bin/agy-node"),
    ):
        if Path(cand).is_file() and os.access(cand, os.X_OK):
            return cand
    return "node"


NODE = find_node()


class AlertPlayerTests(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory(prefix="dew-alert-test-")
        self.addCleanup(self.td.cleanup)
        self.root = Path(self.td.name) / "plugin"
        self.data = Path(self.td.name) / "data"
        self.data.mkdir(parents=True)
        for lang, names in (
            ("zh", ["complete-01", "complete-02", "approval-01", "approval-02", "approval-03"]),
            ("ja", ["complete-01", "complete-02", "approval-01"]),
            ("en", ["complete-01", "complete-02", "approval-01"]),
        ):
            d = self.root / "audio/completion" / lang
            d.mkdir(parents=True, exist_ok=True)
            for name in names:
                # Write minimal valid WAV + MP3 stubs
                (d / f"{name}.mp3").write_bytes(b"ID3" + b"\x00" * 64)
                with wave.open(str(d / f"{name}.wav"), "wb") as w:
                    w.setnchannels(2)
                    w.setsampwidth(2)
                    w.setframerate(48000)
                    w.writeframes(b"\x00\x00\x00\x00" * 100)

    def run_js(self, script):
        res = subprocess.run(
            [NODE, "--input-type=module", "-e", script],
            text=True,
            capture_output=True,
            check=True,
        )
        return res.stdout

    def test_prefers_stereo_wav_and_rotates_zh_approvals(self):
        script = f"""
import assert from 'node:assert/strict';
import {{EventEmitter}} from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import {{createAlertPlayer}} from {json.dumps(ALERTS_MJS.as_uri())};

const calls = [];
function fakeSpawn(cmd, args) {{
  calls.push({{cmd, args}});
  const child = new EventEmitter();
  child.exitCode = null;
  child.kill = () => {{ child.exitCode = 0; child.emit('close', 0); }};
  setTimeout(() => {{ child.exitCode = 0; child.emit('close', 0); }}, 15);
  return child;
}}

const player = createAlertPlayer({{
  root: {json.dumps(str(self.root))},
  data: {json.dumps(str(self.data))},
  spawnFn: fakeSpawn,
  getOptions: () => ({{ext: {{completionEnabled: true, completionSound: true}}}}),
  platform: 'darwin',
}});

player.enqueue({{kind: 'approval', voice: 'zh', volume: 40}});
player.enqueue({{kind: 'approval', voice: 'zh', volume: 40}});
player.enqueue({{kind: 'approval', voice: 'zh', volume: 40}});
player.enqueue({{kind: 'approval', voice: 'zh', volume: 40}});

await new Promise(r => setTimeout(r, 150));
assert.equal(calls.length, 4);
assert.deepEqual(
  calls.map(c => path.basename(c.args[2])),
  ['approval-01.wav', 'approval-02.wav', 'approval-03.wav', 'approval-01.wav']
);
assert.equal(calls[0].cmd, '/usr/bin/afplay');
assert.equal(calls[0].args[0], '-v');
assert.equal(calls[0].args[1], '0.400');

const log = fs.readFileSync(player.logFile, 'utf8');
assert.match(log, /approval-01\\.wav/);
assert.match(log, /afplay exit=0/);
"""
        self.run_js(script)

    def test_queue_limit_volume_zero_and_preview_toggle(self):
        script = f"""
import assert from 'node:assert/strict';
import {{EventEmitter}} from 'node:events';
import fs from 'node:fs';
import {{createAlertPlayer}} from {json.dumps(ALERTS_MJS.as_uri())};

const children = [];
function fakeSpawn(cmd, args) {{
  const child = new EventEmitter();
  child.exitCode = null;
  child.killed = false;
  child.kill = () => {{ child.killed = true; child.exitCode = 0; child.emit('close', 0); }};
  children.push({{cmd, args, child}});
  return child;
}}

const player = createAlertPlayer({{
  root: {json.dumps(str(self.root))},
  data: {json.dumps(str(self.data))},
  spawnFn: fakeSpawn,
  getOptions: () => ({{ext: {{completionEnabled: true, completionSound: true}}}}),
  platform: 'darwin',
}});

// Volume 0 is skipped
assert.equal(player.enqueue({{kind: 'complete', voice: 'ja', volume: 0}}), false);
assert.equal(children.length, 0);

// Preview starts playback; pressing preview again stops it cleanly
assert.equal(player.enqueue({{kind: 'complete', preview: true, voice: 'ja', volume: 50}}), true);
assert.equal(children.length, 1);
assert.equal(player.enqueue({{kind: 'complete', preview: true, voice: 'ja', volume: 50}}), true);
assert.equal(children[0].child.killed, true);

// Queue cap (1 active + 4 queued -> 6th rejected)
assert.equal(player.enqueue({{kind: 'complete', voice: 'en', volume: 30}}), true);
for (let i = 0; i < 4; i++) assert.equal(player.enqueue({{kind: 'complete', voice: 'en', volume: 30}}), true);
assert.equal(player.enqueue({{kind: 'complete', voice: 'en', volume: 30}}), false);

// Stop clears queue and terminates active child
player.stop('voice-changed');
assert.equal(player.busy(), false);

const log = fs.readFileSync(player.logFile, 'utf8');
assert.match(log, /reason=volume-0/);
assert.match(log, /reason=preview-toggle/);
assert.match(log, /reason=queue-full/);
assert.match(log, /reason=voice-changed/);
"""
        self.run_js(script)

    def test_diag_log_sanitizes_paths_and_rotates(self):
        script = f"""
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {{createAlertPlayer}} from {json.dumps(ALERTS_MJS.as_uri())};

const player = createAlertPlayer({{
  root: {json.dumps(str(self.root))},
  data: {json.dumps(str(self.data))},
  platform: 'darwin',
}});

player.recordDiag({{kind: 'complete', result: 'skip:/Users/secret/file', elapsedSec: 12, background: true}});
let text = fs.readFileSync(player.logFile, 'utf8');
assert.ok(!text.includes('/Users/secret'), 'Must sanitize POSIX user paths');
assert.match(text, /elapsed=12s background=1/);

// Verify 32 KiB rotation
fs.writeFileSync(player.logFile, 'x'.repeat(33000));
player.recordDiag({{kind: 'approval', result: 'accepted', elapsedSec: 2, background: true}});
text = fs.readFileSync(player.logFile, 'utf8');
assert.ok(text.length < 1024, 'Log should rotate when exceeding 32 KiB');
"""
        self.run_js(script)


class UpgradeAndStereoWavTests(unittest.TestCase):
    official_zip = None

    @unittest.skipUnless(sys.platform == "darwin", "macOS only")
    def test_stereo_wav_lead_in_and_direct_upgrade_preserves_user_data(self):
        if not self.official_zip:
            self.skipTest("Provide MorningDew-1.0.2-Voice-win-x64.zip as argv[1] to run upgrade & WAV tests")
        with tempfile.TemporaryDirectory(prefix="dew-upgrade-test-") as td:
            fake_home = Path(td) / "home"
            fake_home.mkdir()
            env = dict(os.environ, HOME=str(fake_home), USERPROFILE=str(fake_home))
            env.pop("ANTIGRAVITY_EXECUTABLE_DATA_DIR", None)

            # 1. Initial install from an official Voice ZIP
            subprocess.run(
                [sys.executable, str(INSTALL_PY), str(self.official_zip), "--home", str(fake_home)],
                env=env,
                check=True,
                text=True,
                capture_output=True,
            )
            plugin = fake_home / ".gemini/config/plugins/rhinelab-dew"
            wavs = sorted((plugin / "audio/completion").rglob("*.wav"))
            self.assertEqual(len(wavs), 11, f"Expected 11 stereo WAV clips, found {len(wavs)}")
            for wav_path in wavs:
                with wave.open(str(wav_path), "rb") as w:
                    self.assertEqual((w.getnchannels(), w.getframerate(), w.getsampwidth()), (2, 48000, 2))
                    # First 650 ms (31200 frames) must be pure digital silence for USB DAC wake-up
                    lead = w.readframes(31200)
                    self.assertFalse(any(lead), f"{wav_path.name} lead-in must be silent")
                    body = w.readframes(w.getnframes() - 31200)
                    self.assertTrue(any(body), f"{wav_path.name} audio body must not be empty")

            # 2. Simulate user settings, custom wallpaper, and an installation missing alerts-macos.mjs
            data_dir = fake_home / ".gemini/antigravity/sidecar_data/rhinelab-dew/opening/data"
            data_dir.mkdir(parents=True, exist_ok=True)
            user_settings = {"mode": "full", "voice": "zh", "ext": {"completionEnabled": True, "completionSound": True}}
            (data_dir / "settings.json").write_text(json.dumps(user_settings), "utf-8")
            (data_dir / "wallpaper.png").write_bytes(b"custom-user-wallpaper-fixture")
            (plugin / "sidecars/opening/alerts-macos.mjs").unlink()
            for w in wavs:
                w.unlink()

            # 3. Direct --upgrade without providing the 118 MiB ZIP again
            res = subprocess.run(
                [sys.executable, str(INSTALL_PY), "--upgrade", "--home", str(fake_home)],
                env=env,
                check=True,
                text=True,
                capture_output=True,
            )
            self.assertIn("升级成功", res.stdout)
            # User settings & custom wallpaper untouched
            self.assertEqual(json.loads((data_dir / "settings.json").read_text("utf-8")), user_settings)
            self.assertEqual((data_dir / "wallpaper.png").read_bytes(), b"custom-user-wallpaper-fixture")
            # Backup of previous plugin created
            backups = list((fake_home / ".gemini/morning-dew-backups").glob("pre-upgrade-*/rhinelab-dew"))
            self.assertEqual(len(backups), 1)
            # Upgraded plugin has alerts-macos.mjs and regenerated 11 stereo WAVs
            self.assertTrue((plugin / "sidecars/opening/alerts-macos.mjs").is_file())
            self.assertEqual(len(list((plugin / "audio/completion").rglob("*.wav"))), 11)
            self.assertEqual(len(list((plugin / "media").rglob("*.mp4"))), 6)


if __name__ == "__main__":
    if len(sys.argv) > 1 and not sys.argv[1].startswith("-"):
        UpgradeAndStereoWavTests.official_zip = Path(sys.argv.pop(1)).expanduser().resolve()
    unittest.main()
