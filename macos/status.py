"""One private stdio pipe. Return numeric counters only. No message bodies leave this process."""

import time
import os
import sys
import json
import pathlib
import datetime as dt
import subprocess
import select
import tomllib
import threading
import math
from collections import deque

home = pathlib.Path.home() / ".codex"
cache = {}
prev = None
online = {}
queried = 0
attempt = None


def stamp(s):
    return dt.datetime.fromisoformat(s).timestamp()


def limits(q):
    result = {}
    for name in ("primary", "secondary"):
        r = q.get(name) or {}
        n = r.get("window_minutes", r.get("windowDurationMins"))
        if n not in (300, 10080):
            continue
        u = r.get("used_percent", r.get("usedPercent"))
        reset = r.get("resets_at", r.get("resetsAt", 0))
        if isinstance(u, (float, int)) and (not reset or reset > time.time()):
            result[str(n)] = [max(0, min(100, round(100 - u))), reset]
    return result


def cli():
    global online
    args = [
        "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex",
        "app-server",
        "--listen",
        "stdio://",
    ]
    proc = subprocess.Popen(
        args,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        bufsize=0,
        cwd="/",
    )
    try:

        def send(o):
            proc.stdin.write((json.dumps(o) + "\n").encode())

        send(
            dict(
                id=1,
                method="initialize",
                params={"clientInfo": {"name": "leafvein_mac", "version": "0.4.3"}},
            )
        )
        end = time.monotonic() + 12
        buf = b""
        while (
            time.monotonic() < end
            and select.select([proc.stdout], [], [], max(0, end - time.monotonic()))[0]
        ):
            data = os.read(proc.stdout.fileno(), 65536)
            if not data:
                break
            buf += data
            while b"\n" in buf:
                line, buf = buf.split(b"\n", 1)
                o = json.loads(line)
                if o.get("id") == 1:
                    send(dict(method="initialized"))
                    send(dict(id=2, method="account/rateLimits/read", params={}))
                if o.get("id") == 2:
                    a = o.get("result", {})
                    r = limits(
                        (a.get("rateLimitsByLimitId") or {}).get("codex")
                        or a.get("rateLimits")
                        or {}
                    )
                    if r:
                        online = dict(r, cli=True, stamp=time.time())
                    return
    finally:
        proc.stdin.close()
        try:
            proc.wait(timeout=1)
        except subprocess.TimeoutExpired:
            proc.terminate()


def desktop():
    try:
        d = tomllib.loads((home / "config.toml").read_text())["desktop"]
        return [
            d.get("appearanceTheme", "system"),
            [d.get("sansFontSize", 14), d.get("codeFontSize", 13)],
        ]
    except Exception:
        return ["system", [14, 13]]


# Notification offsets are independent of quota snapshots. The timestamp inside
# a delayed event can predate a previous write to the same file.
cursors = {}
delivered = deque(maxlen=512)
started = None
EVENTS = {
    "task_complete",
    "exec_approval_request",
    "apply_patch_approval_request",
    "request_permissions",
}


def desktop_session(header):
    source = header.get("source")
    return header.get("originator") in ("Codex Desktop", "codex_desktop") and not (
        isinstance(source, dict) and "subagent" in source
    )


def notice(path, stat, initial):
    key = (stat.st_dev, stat.st_ino)
    old = cursors.get(path)
    size = stat.st_size
    if initial:
        # No replay after launch or after enabling notifications.
        with path.open("rb") as stream:
            stream.seek(max(0, size - 4096))
            tail = stream.read(min(size, 4096))
            if tail and not tail.endswith(b"\n") and b"\n" in tail:
                size -= len(tail) - tail.rfind(b"\n") - 1
        cursors[path] = (key, size, None)
        return []
    fresh = not old or old[0] != key or old[1] > size
    offset = max(0, size - 1024 * 1024) if fresh else old[1]
    if not fresh and size == offset:
        return []
    desktop = None if fresh else old[2]
    results = []
    with path.open("rb") as stream:
        if desktop is None:
            desktop = desktop_session(json.loads(stream.readline())["payload"])
        if not desktop:
            cursors[path] = (key, size, False)
            return []
        stream.seek(offset)
        while offset < size:
            line = stream.readline(size - offset)
            if not line.endswith(b"\n"):
                break  # Retry the entire record when its newline arrives.
            offset += len(line)
            if b'"event_msg"' not in line[:256]:
                continue
            try:
                row = json.loads(line)
                p = row["payload"]
                kind = p["type"]
                if row.get("type") != "event_msg" or kind not in EVENTS:
                    continue
                if fresh and stamp(row["timestamp"]) < started:
                    continue
                if p.get("root_turn_id") not in (None, p.get("turn_id")):
                    continue
                if kind == "task_complete":
                    uid = (
                        key,
                        kind,
                        p.get("turn_id") or row.get("ordinal") or row["timestamp"],
                    )
                    value = float(p.get("duration_ms") or 0) / 1000
                    if not math.isfinite(value) or value < 0:
                        continue
                else:
                    uid = (key, kind, row.get("ordinal") or row["timestamp"])
                    value = "approval"
                if uid not in delivered:
                    delivered.append(uid)
                    results.append(value)
            except (TypeError, ValueError, OverflowError, KeyError, AttributeError):
                continue
    cursors[path] = (key, offset, desktop)
    return results


def detect(files, active):
    global started
    if not active:
        started = None
        cursors.clear()
        return []
    initial = started is None
    if initial:
        started = time.time()
    out = []
    for path, stat in files:
        try:
            out.extend(notice(path, stat, initial))
        except (OSError, TypeError, ValueError, AttributeError, KeyError):
            continue
    for stale in cursors.keys() - {path for path, _ in files}:
        del cursors[stale]
    return out


def readlog(path, stat):
    last = cache.get(path)
    if last and stat.st_mtime_ns == last[0]:
        return last[1]
    with path.open("rb") as f:
        header = json.loads(f.readline())["payload"]
        if not desktop_session(header):
            cache[path] = stat.st_mtime_ns, None
            return None
        f.seek(max(0, stat.st_size - 1024 * 1024))
        rows = f.read(1024 * 1024).splitlines()
    result = {}
    points = []
    for line in reversed(rows):
        if b'"event_msg"' not in line[:140]:
            continue
        try:
            o = json.loads(line)
            p = o["payload"]
            typ = p["type"]
            t = stamp(o["timestamp"])
        except (ValueError, TypeError, KeyError):
            continue
        if typ != "token_count":
            continue
        q = p.get("rate_limits") or {}
        if not result and q.get("limit_id") in (None, "codex"):
            result = limits(q)
            if result:
                result["stamp"] = t
        u = (p.get("info") or {}).get("total_token_usage") or {}
        v = u.get("output_tokens")
        if isinstance(v, int) and (
            not points or t < points[-1][0] and v < points[-1][1]
        ):
            points.append((t, v))
        if len(points) >= 8:
            break
    if len(points) >= 2:
        t, v = points[0]
        d = t - points[1][0]
        if 0.1 < d < 120:
            result.update(speed=round((v - points[1][1]) / d, 1), at=t)
            a, b = points[1]
            for i, j in points[2:]:
                if a - i > 90:
                    break
                a, b = i, j
            result["average"] = round((v - b) / (t - a), 1)
    cache[path] = stat.st_mtime_ns, result
    return result


def poll(p):
    global prev, attempt, online, queried
    now = time.time()
    if p.get("online") and p.get("quota"):
        if now - queried > 300 and not (attempt and attempt.is_alive()):
            queried = now
            attempt = threading.Thread(target=cli, daemon=True)
            attempt.start()
    else:
        online = {}
        queried = 0
    res = {}
    ev = []
    seen = None
    if not p.get("task"):
        detect([], False)
    if any(p.get(k) for k in ["speed", "quota", "task"]):
        files = []
        for i in range(7 if p.get("task") else 2):
            for path in (
                home
                / "sessions"
                / (dt.date.today() - dt.timedelta(i)).strftime("%Y/%m/%d")
            ).glob("rollout-*.jsonl"):
                try:
                    files.append((path, path.stat()))
                except OSError:
                    pass
        if p.get("task"):
            ev = detect(files, True)
        for path, st in sorted(files, key=lambda t: -t[1].st_mtime)[:28]:
            if seen or not (p.get("speed") or p.get("quota")):
                break
            try:
                r = readlog(path, st)
            except Exception:
                continue
            if r is not None and not seen:
                res = r.copy()
                seen = path
    if not p.get("speed"):
        res.pop("speed", None)
        res.pop("average", None)
    if not p.get("quota") or online:
        for k in ["300", "10080", "stamp"]:
            res.pop(k, None)
    if online and p.get("online") and now - online["stamp"] < 330:
        res.update(online)
    if len(cache) > 100:
        cache.clear()
    res.update(
        changed=bool(seen and prev and seen != prev),
        events=ev,
        watched=len(cursors),
        desktop=desktop(),
    )
    prev = seen
    return res


if __name__ == "__main__":
    for li in sys.stdin:
        try:
            print(json.dumps(poll(json.loads(li))), flush=True)
        except Exception:
            print('{"desktop":["system",[14,13]],"readError":true}', flush=True)
