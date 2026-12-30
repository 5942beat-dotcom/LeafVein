#!/usr/bin/env python3
"""Offline LeafCore importer. Only Git objects or a pinned source archive are read."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile

LIMIT, COUNT = 32 * 1024 * 1024, 1024
ROOTS = ("contracts", "desktop", "workspace", "legal")
META = "core.lock"
VERSION = 1
HEX = r"[0-9a-f]{40}"


def require(ok, why="invalid core manifest"):
    if not ok:
        raise ValueError(why)


def unique(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs), "duplicate lock property")
    return result


def parse(raw):
    require(len(raw) < 1024)
    obj = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=unique)
    require(type(obj) is dict and sorted(obj) == ["commit", "contract", "manifestSha256", "schema"])
    for k in ("schema", "contract"):
        require(type(obj[k]) is int and obj[k] == VERSION, "incompatible core version")
    require(re.fullmatch(HEX, obj["commit"]))
    require(re.fullmatch("[0-9a-f]{64}", obj["manifestSha256"]))
    return obj


def normal(path):
    parts = path.split("/")
    require(2 <= len(parts) <= 10 and parts[0] in ROOTS and len(path) <= 200)
    for name in parts:
        require(re.fullmatch(r"[a-zA-Z0-9_-][a-zA-Z0-9_.-]*", name)
                and not name.endswith(".")
                and not re.fullmatch(r"(con|prn|aux|nul|com\d|lpt\d)(\..*)?", name, re.I),
                "unsafe core name")
    return not any(p.lower() in ("tests", "test", "__tests__") for p in parts) and ".test." not in parts[-1].lower()


def manifest(commit, files):
    require(re.fullmatch(HEX, commit), "need full commit")
    require(0 < len(files) <= COUNT and sum(map(len, files.values())) <= LIMIT)
    require(len({name.lower() for name in files}) == len(files), "duplicate core name")
    for name in ("contracts/contract.json", "desktop/PreferenceRequest.cs", "workspace/preferences.mjs", "legal/LICENSE"):
        require(files.get(name), "missing " + name)
    require(parse_contract(files["contracts/contract.json"]) == VERSION, "incompatible core contract")
    lines = []
    for name in sorted(files):
        require(normal(name))
        lines.append(hashlib.sha256(files[name]).hexdigest() + "  " + name + "\n")
    return dict(schema=VERSION, contract=VERSION, commit=commit,
                manifestSha256=hashlib.sha256("".join(lines).encode("ascii")).hexdigest())


def parse_contract(raw):
    info = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=unique)
    require(type(info) is dict and type(info.get("schema")) is int)
    return info["schema"]


def git_files(repo, commit):
    require(re.fullmatch(HEX, commit), "need full commit")

    def git(*args):
        return subprocess.check_output(["git", "--no-replace-objects", "-C", str(repo), *args],
                                       env=dict(os.environ, GIT_NO_LAZY_FETCH="1", GIT_ALLOW_PROTOCOL="file",
                                                GIT_TERMINAL_PROMPT="0"))

    require(git("cat-file", "-t", commit).strip() == b"commit", "missing commit")
    files = {}
    total = 0
    tree = git("ls-tree", "-rlz", commit, "--", *("core/" + r + "/" for r in ROOTS))
    for item in tree.rstrip(b"\0").split(b"\0"):
        require(item, "empty core tree")
        meta, raw = item.split(b"\t", 1)
        mode, kind, oid, size = meta.split()
        require(mode == b"100644" and kind == b"blob" and raw.startswith(b"core/"), "unsafe core object")
        name = raw[5:].decode("ascii")
        if not normal(name):
            continue
        total += int(size)
        require(total <= LIMIT and len(files) < COUNT)
        files[name] = git("cat-file", "blob", oid.decode("ascii"))
    return files


def encoded(lock):
    return (json.dumps(lock, separators=(",", ":")) + "\n").encode("ascii")


def pack(path, lock, files):
    with zipfile.ZipFile(path, "x") as out:
        for k, v in [(META, encoded(lock)), *sorted(files.items())]:
            info = zipfile.ZipInfo(k)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            out.writestr(info, v)


def unpack(path, lock):
    require(path.stat().st_size < LIMIT * 2)
    with zipfile.ZipFile(path) as source:
        entries = source.infolist()
        require(len(entries) <= COUNT + 1 and sum(i.file_size for i in entries) <= LIMIT + 1024)
        require(len({i.filename.lower() for i in entries}) == len(entries))
        for info in entries:
            require(info.filename == info.orig_filename and (info.filename == META or normal(info.filename)))
            require((info.external_attr >> 16) == 0o100644 and info.compress_type == zipfile.ZIP_DEFLATED)
        require(parse(source.read(META)) == lock, "wrong archive lock")
        return {i.filename: source.read(i) for i in entries if i.filename != META}


def ordinary(path):
    info = path.lstat()
    require(not stat.S_ISLNK(info.st_mode) and not getattr(info, "st_file_attributes", 0) & 1024,
            "linked core path")
    return info


def readfile(path, limit=1024):
    info = ordinary(path)
    require(stat.S_ISREG(info.st_mode) and info.st_size <= limit)
    with path.open("rb") as stream:
        raw = stream.read(limit + 1)
        require(len(raw) <= limit)
        return raw


def verify(dest, expected=None):
    require(stat.S_ISDIR(ordinary(dest).st_mode))
    own = parse(readfile(dest / META))
    require(expected is None or own == expected, "wrong installed core revision")
    files, dirs, todo, budget = {}, set(), [dest], LIMIT
    while todo:
        for entry in todo.pop().iterdir():
            if entry == dest / META:
                continue
            require(len(files) + len(dirs) < 2 * COUNT)
            name = entry.relative_to(dest).as_posix()
            if stat.S_ISDIR(ordinary(entry).st_mode):
                require(normal(name + "/x"))
                dirs.add(name)
                todo.append(entry)
            else:
                require(normal(name))
                files[name] = readfile(entry, budget)
                budget -= len(files[name])
    require(dirs == {str(p.as_posix()) for f in files for p in Path(f).parents if p != Path(".")})
    require(manifest(own["commit"], files) == own, "core missing or changed")
    return own


def install(project, lock, files):
    dest = project / ".leaf-core"
    with tempfile.TemporaryDirectory(dir=project, prefix=".core-stage-") as tmp:
        temp = Path(tmp)
        staged, previous = temp / "new", temp.with_name(temp.name + "-previous")
        for name, data in files.items():
            path = staged / name
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("xb") as stream:
                stream.write(data)
        (staged / META).write_bytes(encoded(lock))
        verify(staged, lock)
        if os.path.lexists(dest):
            # Do not silently overwrite local edits or unknown data.
            if verify(dest) == lock:
                return
            require(not os.path.lexists(previous))
            dest.rename(previous)
        try:
            staged.rename(dest)
        except BaseException:
            if previous.exists():
                previous.rename(dest)
            raise
        if previous.exists():
            verify(previous)
            shutil.rmtree(previous)


def main():
    root = argparse.ArgumentParser(description=__doc__)
    commands = root.add_subparsers(dest="action", required=True)
    for action in ("pin", "pack", "sync", "verify"):
        parser = commands.add_parser(action)
        if action != "pack":
            parser.add_argument("--project", type=Path, required=True)
        if action in ("pin", "pack"):
            parser.add_argument("--repo", type=Path, required=True)
            parser.add_argument("--commit", required=True)
        if action == "pack":
            parser.add_argument("--out", type=Path, required=True)
        if action == "sync":
            src = parser.add_mutually_exclusive_group(required=True)
            src.add_argument("--repo", type=Path)
            src.add_argument("--archive", type=Path)
    args = root.parse_args()
    if args.action != "pack":
        project = args.project.resolve(strict=True)
        lockfile = project / META
        require(project.is_dir())
    if args.action in ("pin", "pack"):
        files = git_files(args.repo, args.commit)
        lock = manifest(args.commit, files)
        if args.action == "pin":
            if os.path.lexists(lockfile):
                parse(readfile(lockfile))
            with tempfile.TemporaryDirectory(dir=project, prefix=".pin-") as temp:
                tmp = Path(temp) / META
                tmp.write_bytes(encoded(lock))
                tmp.replace(lockfile)
        else:
            pack(args.out, lock, files)
    else:
        lock = parse(readfile(lockfile))
        if args.action == "sync":
            files = unpack(args.archive, lock) if args.archive else git_files(args.repo, lock["commit"])
            require(manifest(lock["commit"], files) == lock, "core digest mismatch")
            install(project, lock, files)
        verify(project / ".leaf-core", lock)
    print(encoded(lock).decode().strip())


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, TypeError, subprocess.CalledProcessError, KeyError, zipfile.BadZipFile) as exc:
        sys.exit("LeafCore: " + str(exc))
