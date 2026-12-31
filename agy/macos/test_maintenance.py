"""Portable backup and installer tests. Pass the four supported ZIPs for integration tests."""

import contextlib
import io
import json
import os
import plistlib
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import install
from scripts import maintenance as ops

ROOT = Path(__file__).resolve().parent


class Sandbox(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="dew-mac-test-")
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.home = self.tmp / "用户 home"
        self.home.mkdir()
        env = mock.patch.dict(os.environ, HOME=str(self.home), USERPROFILE=str(self.home))
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop("ANTIGRAVITY_EXECUTABLE_DATA_DIR", None)
        self.assertEqual(Path.home().resolve(), self.home.resolve())
        self.target = self.home / ".gemini/config/plugins/rhinelab-dew"
        self.backups = self.home / ".gemini/morning-dew-backups"
        self.data = self.home / ".gemini/antigravity/sidecar_data/rhinelab-dew/opening/data"
        self.data.mkdir(parents=True)
        (self.data / "settings.json").write_bytes(b'{"enabled":true}')
        (self.data / "wallpaper.png").write_bytes(b"custom wallpaper")

    def check_user_data(self):
        self.assertEqual((self.data / "settings.json").read_bytes(), b'{"enabled":true}')
        self.assertEqual((self.data / "wallpaper.png").read_bytes(), b"custom wallpaper")

    def action(self, *args):
        out = io.StringIO()
        with mock.patch.object(sys, "argv", ["maintenance.py", *args]), contextlib.redirect_stdout(out):
            self.assertEqual(ops.main(), 0)
        return out.getvalue()


def fixture(plugin: Path, tag: str, voice=False):
    sidecar = plugin / "sidecars/opening"
    sidecar.mkdir(parents=True)
    (plugin / "plugin.json").write_text('{"name":"rhinelab-dew","version":"1.0.1"}')
    (sidecar / "sidecar.json").write_text('{"args":["--no-warnings","main.mjs","1.0.1"]}')
    flag = "false" if voice else "true"
    (plugin / "panel.js").write_text(f"const effectsOnly={flag};")
    (sidecar / "bridge.mjs").write_text(f"export const effectsOnly={flag}")
    (plugin / "tag").write_text(tag)
    for name in ("main.mjs", "location.mjs", "sound.mjs", "usage.mjs", "layout-model.mjs", "layout-png.cjs", "import.mjs"):
        (sidecar / name).write_bytes(b"script")
    for name in ("assets/day.png", "assets/night.png", "assets/logo.svg", "loading.js",
                 "wallpaper.js", "dew-agy-ext.js", "renderer.js", "native/DewAudio",
                 "native/DewLocation.app/Contents/MacOS/DewLocation"):
        file = plugin / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(b"fixture")
    for language in (["", "zh", "en"] if voice else [""]):
        media = plugin / "media" / language
        media.mkdir(parents=True, exist_ok=True)
        for name in ("short", "full"):
            (media / f"{name}.mp4").write_bytes(b"film")
    if voice:
        for name in ops.CLIPS:
            clip = plugin / name
            clip.parent.mkdir(parents=True, exist_ok=True)
            clip.write_bytes(b"recording")


class MaintenanceTests(Sandbox):
    def test_uninstalled_version_wins_over_older_prefixed_backups(self):
        fixture(self.target, "old")
        staged = self.tmp / "new"
        fixture(staged, "new")
        previous = ops.activate_plugin(staged, self.target, self.backups, "pre-upgrade")
        self.assertEqual((previous / "tag").read_text(), "old")
        self.action("uninstall")
        self.assertFalse(self.target.exists())
        self.action("restore")
        self.assertEqual((self.target / "tag").read_text(), "new")
        self.assertEqual((previous / "tag").read_text(), "old")
        self.check_user_data()

    def test_legacy_dates_suffixes_invalid_and_empty_slots(self):
        for slot in ("pre-upgrade-20250101-123000-2", "pre-install-20250101-123001",
                     "20250101-123002-pre-restore", "20250101-123003", "20250101-123004-1",
                     "20250231-123001", "other-20260101-000000"):
            fixture(self.backups / slot / ops.PLUGIN, slot)
        (self.backups / "20260101-000000").mkdir()
        broken = self.backups / "20250102-010203" / ops.PLUGIN
        fixture(broken, "broken")
        (broken / "media/short.mp4").unlink()
        for expected in ("20250101-123004-1", "20250101-123003", "20250101-123002-pre-restore",
                         "pre-install-20250101-123001", "pre-upgrade-20250101-123000-2"):
            chosen = ops.choose_backup(self.backups)
            self.assertEqual((chosen / "tag").read_text(), expected)
            chosen.rename(self.tmp / expected)

    def test_skip_newer_backups_with_missing_mac_components(self):
        usable = self.backups / "20250101-120000" / ops.PLUGIN
        fixture(usable, "working")
        for index, missing in enumerate(("native/DewAudio", "native/DewLocation.app/Contents/MacOS/DewLocation",
                                         "sidecars/opening/alerts-macos.mjs"), start=1):
            plugin = self.backups / f"20250101-12000{index}" / ops.PLUGIN
            fixture(plugin, "incomplete")
            if missing.endswith(".mjs"):
                (plugin / "sidecars/opening/main.mjs").write_text("import './alerts-macos.mjs'")
            else:
                (plugin / missing).unlink()
            with self.assertRaisesRegex(RuntimeError, Path(missing).name):
                ops.check_plugin(plugin)
        self.action("restore")
        self.assertEqual((self.target / "tag").read_text(), "working")
        self.check_user_data()

    def test_ambiguous_times_keep_every_copy_until_explicit_selection(self):
        fixture(self.target, "current")
        first = "pre-upgrade-20250401-012345"
        last = "20250401-012345-1"
        for slot in (first, last):
            fixture(self.backups / slot / ops.PLUGIN, slot)
        with self.assertRaisesRegex(RuntimeError, "时间相同"):
            self.action("restore")
        with self.assertRaises(RuntimeError):
            self.action("restore", "../" + first)
        self.assertEqual((self.target / "tag").read_text(), "current")
        self.action("restore", last)
        self.assertEqual((self.target / "tag").read_text(), last)
        self.assertTrue((self.backups / first / ops.PLUGIN).is_dir())
        self.assertEqual((ops.choose_backup(self.backups) / "tag").read_text(), "current")
        self.check_user_data()

    def test_restore_failure_preserves_live_install_and_selected_backup(self):
        fixture(self.target, "current")
        chosen = self.backups / "20250101-123456" / ops.PLUGIN
        fixture(chosen, "previous")
        rename = Path.rename

        def reject_activation(path, dest):
            if path == chosen:
                raise PermissionError("simulated busy file")
            return rename(path, dest)

        with mock.patch.object(Path, "rename", reject_activation), self.assertRaises(PermissionError):
            self.action("restore")
        self.assertEqual((self.target / "tag").read_text(), "current")
        self.assertEqual(ops.choose_backup(self.backups), chosen)
        self.assertEqual((chosen / "tag").read_text(), "previous")
        self.check_user_data()

    def test_effects_without_voice_directory_and_missing_video(self):
        fixture(self.target, "effects")
        out = self.action("check")
        self.assertIn("2/2", out)
        self.assertIn("0/0", out)
        self.assertIn("无需转换", out)
        (self.target / "media/full.mp4").unlink()
        with self.assertRaisesRegex(RuntimeError, "full.mp4"):
            self.action("check")

    def test_voice_clips_checked_by_name_and_wav_reported_separately(self):
        fixture(self.target, "voice", voice=True)
        out = self.action("check")
        self.assertIn("6/6", out)
        self.assertIn("11/11", out)
        self.assertIn("0/11", out)
        (self.target / ops.CLIPS[0]).rename(self.target / "audio/completion/unexpected.mp3")
        with self.assertRaisesRegex(RuntimeError, ops.CLIPS[0].name):
            self.action("check")

    def test_unsupported_inputs_leave_plugin_and_backups_untouched(self):
        fixture(self.target, "current")
        bad = self.tmp / "unrecognized.zip"
        bad.write_bytes(b"not a supported archive")
        with self.assertRaisesRegex(RuntimeError, "SHA-256"):
            install.install_plugin(ROOT, self.home, "node", bad, True)
        (self.target / "plugin.json").write_text('{"name":"rhinelab-dew","version":"9.9.9"}')
        with self.assertRaisesRegex(RuntimeError, "不受支持"):
            install.install_plugin(ROOT, self.home, "node", None, True)
        self.assertFalse(self.backups.exists())
        self.assertEqual((self.target / "tag").read_text(), "current")
        self.check_user_data()

    def test_patch_requires_exactly_one_complete_target(self):
        for text in ("missing", "before before", "after before", "after after"):
            with self.subTest(text=text), self.assertRaises(RuntimeError):
                install.replace_idempotent(text, "before", "after", "test")
        for text in ("before", "after"):
            self.assertEqual(install.replace_idempotent(text, "before", "after", "test"), "after")


class ArchiveTests(Sandbox):
    archives = {}

    def setUp(self):
        if not self.archives:
            self.skipTest("Pass four official 1.0.1 and 1.0.2 ZIPs to run archive tests")
        super().setUp()
        self.assertEqual(set(self.archives), {(v, e) for v in install.ZIP_HASHES for e in ops.EDITIONS})
        # Use inert stand-ins for Apple-only apps. JS generation, syntax checks,
        # archive verification, filesystem publication and backup are real.
        self.pkg = self.tmp / "package"
        shutil.copytree(ROOT / "scripts", self.pkg / "scripts")
        for name in ("alerts-macos.mjs", "usage-macos.mjs"):
            shutil.copy2(ROOT / name, self.pkg / "scripts" / name)
        for name in ("native/DewAudio", "native/DewLocation.app/Contents/MacOS/DewLocation",
                     "Antigravity · 晨露.app/Contents/MacOS/LaunchMorningDew"):
            file = self.pkg / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(b"fixture")
        plist = self.pkg / "Antigravity · 晨露.app/Contents/Info.plist"
        plist.write_bytes(plistlib.dumps({"CFBundleIdentifier": "com.rhinelab.dew.launcher"}))
        self.node = install.detect_node_binary(self.home)
        no_audio = mock.patch.object(install, "prepare_stereo_completion_wavs", return_value=0)
        no_audio.start()
        self.addCleanup(no_audio.stop)

    def exercise_edition(self, edition):
        for version in ("1.0.1", "1.0.2"):
            archive = self.archives[version, edition]
            self.assertEqual(install.install_plugin(self.pkg, self.home, self.node, archive, version == "1.0.2"),
                             (version, edition))
            self.assertEqual(ops.check_plugin(self.target), (version, edition))
            self.assertIn("2/2" if edition == "effects" else "6/6", self.action("check"))
            self.assertTrue((self.home / ".gemini/morning-dew-mac/maintenance.py").is_file())
            self.assertFalse((self.target / "native/DewAudio.exe").exists())
            self.check_user_data()
        self.assertEqual(ops.check_plugin(ops.choose_backup(self.backups)), ("1.0.1", edition))
        self.action("uninstall")
        self.action("restore")
        self.assertEqual(ops.check_plugin(self.target), ("1.0.2", edition))
        self.assertEqual(install.install_plugin(self.pkg, self.home, self.node, None, True), ("1.0.2", edition))
        self.check_user_data()

    def test_upgrade_effects(self):
        self.exercise_edition("effects")

    def test_upgrade_voice(self):
        self.exercise_edition("voice")

    def test_failed_adapter_never_replaces_active_plugin(self):
        fixture(self.target, "current")
        extract = install.safe_extract_zip
        signature = "async function showDialog(root,dark,signal,onShown){"
        for copies in (0, 2):
            def change_target(archive, stage):
                extract(archive, stage)
                js = stage / "rhinelab-dew/sidecars/opening/location.mjs"
                text = js.read_text("utf-8")
                self.assertEqual(text.count(signature), 1)
                js.write_text(text.replace(signature, "") if not copies else text + "\n" + text, "utf-8")

            with self.subTest(copies=copies), mock.patch.object(install, "safe_extract_zip", change_target):
                with self.assertRaisesRegex(RuntimeError, f"showDialog readiness, found {copies}"):
                    install.install_plugin(self.pkg, self.home, self.node, self.archives["1.0.2", "effects"], True)
                self.assertEqual((self.target / "tag").read_text(), "current")
                self.assertFalse(self.backups.exists())
                self.check_user_data()


if __name__ == "__main__":
    while len(sys.argv) > 1 and not sys.argv[1].startswith("-"):
        path = Path(sys.argv.pop(1)).expanduser().absolute()
        ArchiveTests.archives[install.verify_source_zip(path)] = path
    unittest.main()
