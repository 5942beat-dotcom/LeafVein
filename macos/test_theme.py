"""Offline checks for the theme helper. No Codex installation or ZIP required."""

import importlib.util
import json
import os
from pathlib import Path
import tempfile
import tomllib
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("theme", Path(__file__).with_name("theme.py"))
theme = importlib.util.module_from_spec(spec)
spec.loader.exec_module(theme)

LIGHT = "appearanceLightChromeTheme"
DARK = "appearanceDarkChromeTheme"
ORIGINAL = """[desktop]
sansFontSize = 15
[desktop.appearanceLightChromeTheme]
surface = "#abcdef"
[desktop.appearanceLightChromeTheme.fonts]
ui = "字体 🍃"
[desktop.appearanceDarkChromeTheme]
surface = "#222222"
[unrelated]
level = 2
"""


class ThemeTests(unittest.TestCase):
    def setUp(self):
        home = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.dict(os.environ, HOME=home, USERPROFILE=home))
        self.assertEqual(Path.home().resolve(), Path(home).resolve())
        self.data = Path(home) / "Library/Application Support/LeafVeinMacPreview"
        self.backup = self.data / "original.json"
        self.config = Path(home) / ".codex/config.toml"
        self.config.parent.mkdir()
        self.config.write_bytes(ORIGINAL.encode())
        for mode in ("light", "dark"):
            asset = self.data / "0.4.3-p1/themes" / mode / "codex-theme.txt"
            asset.parent.mkdir(parents=True)
            asset.write_text(
                'fixture:{"theme":{"surface":"#112233","semanticColors":{}}}',
                encoding="utf-8",
            )

    def read(self):
        return tomllib.loads(self.config.read_text(encoding="utf-8"))

    def test_repeat_and_restore_with_unrelated_edits(self):
        theme.update("apply", dry_run=True)
        self.assertFalse(self.backup.exists())
        theme.update("apply")
        saved = self.backup.read_bytes()
        self.assertNotIn(b"unrelated", saved)
        current = self.read()["desktop"]
        for key in (LIGHT, DARK):
            self.assertEqual(current[key]["surface"], "#112233")
        self.assertEqual(current[LIGHT]["fonts"]["ui"], "字体 🍃")
        theme.update("apply")
        self.assertEqual(self.backup.read_bytes(), saved)
        changed = self.config.read_bytes().replace(b"level = 2", b"level = 8")
        self.config.write_bytes(changed)
        theme.update("restore", dry_run=True)
        self.assertEqual(self.config.read_bytes(), changed)
        self.assertEqual(self.backup.read_bytes(), saved)
        theme.update("restore")
        expected = ORIGINAL.replace("level = 2", "level = 8")
        self.assertEqual(self.read(), tomllib.loads(expected))
        self.assertFalse(self.backup.exists())

    def test_inline_failure_then_retry_with_tables(self):
        # Put the inline key inside desktop, alongside a standard light table.
        inline = ORIGINAL.replace(
            '[desktop.appearanceDarkChromeTheme]\nsurface = "#222222"', "",
        ).replace(
            "[desktop]\n",
            '[desktop]\nappearanceDarkChromeTheme = { surface = "#222222" }\n',
        )
        self.assertEqual(tomllib.loads(inline), tomllib.loads(ORIGINAL))
        self.config.write_bytes(inline.encode())
        with self.assertRaises(theme.ThemeError):
            theme.update("apply")
        self.assertEqual(self.config.read_bytes(), inline.encode())
        self.assertFalse(self.backup.exists())
        self.config.write_bytes(ORIGINAL.replace("\n", "\r\n").encode())
        theme.update("apply")
        theme.update("restore")
        self.assertEqual(self.read(), tomllib.loads(ORIGINAL))

    def test_originally_absent_palettes(self):
        for original in ("", "[desktop]\n", "another = 7\n", "[desktop]\nx = 1\n"):
            with self.subTest(original=original):
                self.config.write_bytes(original.encode())
                theme.update("apply")
                theme.update("apply")
                theme.update("restore")
                self.assertEqual(self.read(), tomllib.loads(original))
                self.assertFalse(self.backup.exists())

    def test_valid_previous_preview_backup(self):
        sections = [f'[desktop.{LIGHT}]\nsurface = "#111111"\n', f"[desktop.{DARK}]\n"]
        saved = json.dumps(sections).encode()
        self.backup.write_bytes(saved)
        theme.update("apply")
        self.assertEqual(self.backup.read_bytes(), saved)
        theme.update("restore")
        self.assertEqual(self.read()["desktop"][LIGHT], {"surface": "#111111"})
        self.assertEqual(self.read()["desktop"][DARK], {})

    def test_old_single_theme_backup_after_successful_apply(self):
        dark = f'[desktop.{DARK}]\nsurface = "#222222"\n'
        original = "[desktop]\n" + dark
        self.config.write_bytes(original.encode())
        theme.update("apply")
        self.backup.write_bytes(json.dumps([dark]).encode())
        theme.update("apply")
        theme.update("restore")
        self.assertEqual(self.read(), tomllib.loads(original))

    def test_partial_legacy_backup_cannot_erase_an_unrecorded_palette(self):
        dark = f'[desktop.{DARK}]\nsurface = "#222222"\n'
        partial = json.dumps([dark]).encode()
        self.backup.write_bytes(partial)
        for action in ("apply", "restore"):
            with self.assertRaises(theme.ThemeError):
                theme.update(action)
            self.assertEqual(self.config.read_bytes(), ORIGINAL.encode())
            self.assertEqual(self.backup.read_bytes(), partial)

    def test_invalid_backup_stops_apply_and_restore(self):
        for raw in (
            b"[]",
            b'[""]',
            b"{",
            b"{}",
            b'["[other]\\nx = 3\\n"]',
            b'{"version": 1, "sections": ""}',
            b'["[desktop]\\n"]',
        ):
            self.backup.write_bytes(raw)
            for action in ("apply", "restore"):
                with self.subTest(raw=raw, action=action), self.assertRaises(ValueError):
                    theme.update(action)
                self.assertEqual(self.config.read_bytes(), ORIGINAL.encode())
                self.assertEqual(self.backup.read_bytes(), raw)

    def test_missing_backup_does_not_remove_user_themes(self):
        theme.update("restore")
        self.assertEqual(self.config.read_bytes(), ORIGINAL.encode())

    def test_invalid_candidate_toml_stops_before_backup(self):
        for value in ("[desktop.notATheme]\na = 1\n", "[broken\n"):
            with patch.object(theme, "render", return_value=value):
                with self.assertRaises(ValueError):
                    theme.update("apply")
            self.assertFalse(self.backup.exists())
            self.assertEqual(self.config.read_bytes(), ORIGINAL.encode())

    def test_nonfile_backup_refused(self):
        self.backup.mkdir()
        for action in ("apply", "restore"):
            with self.assertRaises(theme.ThemeError):
                theme.update(action)
            self.assertTrue(self.backup.is_dir())
            self.assertEqual(self.config.read_bytes(), ORIGINAL.encode())

    def test_config_changed_before_backup(self):
        render = theme.render

        def edit(*args):
            self.config.write_bytes(b"edited = true\n")
            return render(*args)

        with patch.object(theme, "render", edit), patch.object(os, "link") as publish:
            with self.assertRaises(theme.ThemeError):
                theme.update("apply")
            publish.assert_not_called()
        self.assertEqual(self.config.read_bytes(), b"edited = true\n")

    def test_config_changed_after_backup(self):
        link = os.link

        def edit(*args):
            link(*args)
            self.config.write_bytes(b"edited = true\n")

        with patch.object(os, "link", edit), self.assertRaises(theme.ThemeError):
            theme.update("apply")
        self.assertEqual(self.config.read_bytes(), b"edited = true\n")
        self.assertFalse(self.backup.exists())

    def test_config_changed_during_restore(self):
        theme.update("apply")
        saved = self.backup.read_bytes()
        load = theme.backup_contents

        def edit(*args):
            self.config.write_bytes(b"edited = true\n")
            return load(*args)

        with patch.object(theme, "backup_contents", edit), self.assertRaises(theme.ThemeError):
            theme.update("restore")
        self.assertEqual(self.config.read_bytes(), b"edited = true\n")
        self.assertEqual(self.backup.read_bytes(), saved)

    def test_competing_backup_is_not_overwritten(self):
        link = os.link

        def compete(*args):
            self.backup.write_bytes(b"competing backup")
            link(*args)

        with patch.object(os, "link", compete), self.assertRaises(FileExistsError):
            theme.update("apply")
        self.assertEqual(self.config.read_bytes(), ORIGINAL.encode())
        self.assertEqual(self.backup.read_bytes(), b"competing backup")

    def test_failed_first_write_removes_only_new_backup_and_staging(self):
        for method in ("link", "replace"):
            with (
                patch.object(os, method, side_effect=PermissionError),
                self.assertRaises(OSError),
            ):
                theme.update("apply")
            self.assertEqual(self.config.read_bytes(), ORIGINAL.encode())
            self.assertEqual(list(self.config.parent.iterdir()), [self.config])
            self.assertEqual(list(self.data.iterdir()), [self.data / "0.4.3-p1"])

    def test_write_failure_keeps_first_valid_backup(self):
        theme.update("apply")
        saved, before = self.backup.read_bytes(), self.config.read_bytes()
        for action in ("apply", "restore"):
            with (
                patch.object(os, "replace", side_effect=PermissionError),
                self.assertRaises(OSError),
            ):
                theme.update(action)
            self.assertEqual(self.backup.read_bytes(), saved)
            self.assertEqual(self.config.read_bytes(), before)
        theme.update("restore")
        self.assertEqual(self.read(), tomllib.loads(ORIGINAL))


if __name__ == "__main__":
    unittest.main()
