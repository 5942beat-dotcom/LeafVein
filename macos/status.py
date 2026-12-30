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

home = pathlib.Path.home() / ".codex"
cache = {}
prev = None
online = {}
queried = 0
attempt = None
enabled_at = time.time()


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


def readlog(path, stat, ev, watch):
    last = cache.get(path)
    if last and stat.st_mtime_ns == last[0]:
        return last[1]
    with path.open("rb") as f:
        header = json.loads(f.readline())["payload"]
        if isinstance(header.get("source"), dict) and "subagent" in header["source"]:
            return None
        if header.get("originator") not in ("Codex Desktop", "codex_desktop"):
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
        if watch and t > max(enabled_at, last[2] if last else time.time() - 7):
            if typ == "task_complete" and p.get("root_turn_id") in (
                None,
                p.get("turn_id"),
            ):
                ev.append((p.get("duration_ms") or 0) / 1000)
            if typ in (
                "exec_approval_request",
                "apply_patch_approval_request",
                "request_permissions",
            ):
                ev.append("approval")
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
    cache[path] = stat.st_mtime_ns, result, stat.st_mtime
    return result


def poll(p):
    global prev, attempt, online, queried, enabled_at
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
        enabled_at = now
    if any(p.get(k) for k in ["speed", "quota", "task"]):
        files = []
        for i in [0, 1]:
            for path in (
                home
                / "sessions"
                / (dt.date.today() - dt.timedelta(i)).strftime("%Y/%m/%d")
            ).glob("rollout-*.jsonl"):
                try:
                    files.append((path, path.stat()))
                except OSError:
                    pass
        for path, st in sorted(files, key=lambda t: -t[1].st_mtime)[:28]:
            if seen and (not p.get("task") or st.st_mtime < now - 20):
                break
            try:
                r = readlog(path, st, ev, p.get("task"))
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
        changed=bool(seen and prev and seen != prev), events=ev, desktop=desktop()
    )
    prev = seen
    return res


if __name__ == "__main__":
    for li in sys.stdin:
        try:
            print(json.dumps(poll(json.loads(li))), flush=True)
        except Exception:
            print('{"desktop":["system",[14,13]]}', flush=True)
