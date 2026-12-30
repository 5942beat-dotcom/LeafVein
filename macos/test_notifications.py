"""Run with python3 macos/test_notifications.py. No account, audio or real logs."""

import datetime as dt
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest


class Alerts(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "status", Path(__file__).with_name("status.py")
        )
        self.mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.mod)
        home = tempfile.TemporaryDirectory()
        self.addCleanup(home.cleanup)
        self.mod.home = Path(home.name)
        self.path = self.create("main")
        self.assertEqual(self.poll(), [])

    def create(self, name, source="vscode", days=0):
        date = dt.date.today() - dt.timedelta(days=days)
        folder = self.mod.home / "sessions" / date.strftime("%Y/%m/%d")
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / f"rollout-{name}.jsonl"
        header = {"originator": "Codex Desktop", "source": source}
        path.write_text(json.dumps(dict(type="session_meta", payload=header)) + "\n")
        return path

    def poll(self, active=True):
        return self.mod.poll({"task": active, "quota": True, "online": False})["events"]

    def record(self, n=1, kind="task_complete", root=None):
        now = dt.datetime.now(dt.timezone.utc).isoformat()
        p = dict(
            type=kind, duration_ms=5222, turn_id=str(n), root_turn_id=root or str(n)
        )
        return (
            json.dumps(dict(timestamp=now, ordinal=n, type="event_msg", payload=p))
            + "\n"
        )

    def append(self, text, path=None):
        with (path or self.path).open("a") as f:
            f.write(text)

    def test_delayed(self):
        row = self.record()
        self.append(self.record(2, "token_count"))
        old = self.path.stat().st_mtime + 1
        os.utime(self.path, (old, old))
        self.assertEqual(self.poll(), [])
        self.append(row)
        self.assertEqual(self.poll(), [5.222])
        self.assertEqual(self.poll(), [])

    def test_partial_and_duplicate(self):
        row = self.record()
        self.append(row[:-4])
        self.assertEqual(self.poll(), [])
        self.append(row[-4:] + row)
        self.assertEqual(self.poll(), [5.222])

    def test_subagents(self):
        self.append(self.record(root="other"))
        self.append(self.record(), self.create("child", {"subagent": {}}))
        self.assertEqual(self.poll(), [])

    def test_startup_and_disable(self):
        self.assertEqual(self.poll(False), [])
        self.append(self.record())
        self.assertEqual(self.poll(), [])
        self.append(self.record(2))
        self.assertEqual(self.poll(), [5.222])

    def test_new_and_resumed(self):
        for days in (0, 5):
            self.append(self.record(), self.create(str(days), days=days))
        self.assertEqual(self.poll(), [5.222, 5.222])

    def test_malformed_then_approval(self):
        self.append(
            '{"type":"event_msg",oops}\n'
            + self.record(1, "exec_approval_request")
            + self.record(2)
        )
        self.assertEqual(self.poll(), ["approval", 5.222])
        self.assertEqual(self.poll(), [])

    def test_busy_workspace(self):
        self.append(self.record())
        for i in range(32):
            self.create(str(i), {"subagent": {}})
        self.assertEqual(self.poll(), [5.222])


if __name__ == "__main__":
    unittest.main()
