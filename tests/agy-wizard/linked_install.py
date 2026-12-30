"""Real linked Windows folders, simulated idle host, no installation on the real profile."""
from pathlib import Path
import _winapi
import argparse
import base64
import hashlib
import json
import os
import shutil
import subprocess
import tempfile
import zipfile

def digest(p):
    with p.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def files(root):
    return {p.relative_to(root).as_posix():digest(p) for p in root.rglob("*") if p.is_file()}

def run(args, here, other, case):
    print("CASE", case, flush=True)
    user=here/"Home"
    user.mkdir()
    assert user.resolve().parent==here and not user.samefile(Path.home())
    (user/"fixture-only").touch()
    gem=user/".gemini"
    plugins=gem/"config/plugins"
    moved=other/"搬家 目录 [1]"
    moved.mkdir()
    link={"gemini":gem,"plugins":plugins,"config":gem/"config"}[case]
    link.parent.mkdir(parents=True,exist_ok=True)
    if case=="config":
        link.symlink_to(moved, target_is_directory=True)
    else:
        _winapi.CreateJunction(str(moved),str(link))
    assert link.samefile(moved)
    physical=moved/{"gemini":"config/plugins","plugins":"","config":"plugins"}[case]
    history=gem/"morning-dew-backups"
    if case!="gemini" and here.drive.lower()!=other.drive.lower():
        history=physical/".morning-dew-backups"
    installed=physical/"rhinelab-dew"
    guard=gem/"antigravity/sidecar_data/rhinelab-dew/opening/data/settings.json"
    guard.parent.mkdir(parents=True)
    expected={"fixtureKey":"keep","voice":"zh"}
    guard.write_text(json.dumps(expected),encoding="utf8")
    marker=physical/"adjacent.txt"
    physical.mkdir(parents=True,exist_ok=True)
    marker.write_text("keep",encoding="utf8")
    old=args.old/f"MorningDew-{args.from_version}-Voice-win-x64.zip"
    assert digest(old)=={
        "1.0.0":"93e7335fa0a2e5f25e6c07a7ce6695d553002aed68e4bff028ed94b67c3aeeec",
        "1.0.1":"30f63ce517abc1012e8c6bbd49fd7127a898dc66d196bd95d1d8e996b8bc7f03",
    }[args.from_version]
    with zipfile.ZipFile(old) as z:
        original=json.loads(z.read("files.json"))["files"]
        for name in original:
            z.extract("rhinelab-dew/"+name,physical)
    assert files(installed)==original
    ps=Path(os.environ["WINDIR"])/"System32/WindowsPowerShell/v1.0/powershell.exe"
    tool=here/"Package"
    bundle=args.packages/"MorningDew-1.0.2-win-x64.zip"
    assert digest(bundle)+"  "+bundle.name in (args.packages/"SHA256SUMS").read_text("ascii")
    with zipfile.ZipFile(bundle) as z:
        assert all((tool/n).resolve().is_relative_to(tool) for n in z.namelist())
        z.extractall(tool)
        updated=json.loads(z.read("files.json"))["files"]
    env=dict(os.environ,USERPROFILE=str(user),HOME=str(user),LOCALAPPDATA=str(user/"local"),
             APPDATA=str(user/"roaming"),AGY_CLI_DISABLE_AUTO_UPDATE="true",DEW_TEST_ROOT=str(here),
             DEW_TEST_PREVIOUS=args.from_version)
    env.pop("ANTIGRAVITY_EXECUTABLE_DATA_DIR",None)
    def call(action,expect=0,answer=b""):
        script=r"""
$ErrorActionPreference="Stop"
if($env:USERPROFILE -cne (Join-Path $env:DEW_TEST_ROOT 'Home')){throw 'wrong test profile'}
function Get-CimInstance {param($ClassName,$Filter,$Property,$ErrorAction)
    if($ClassName -ne 'Win32_Process' -or $Filter -ne "Name='Antigravity.exe'"){throw 'unexpected query'}
}
# Simulate the process boundary. Never start a desktop in this harness.
function Start-Process {
    param($FilePath,$WorkingDirectory,$WindowStyle,$ArgumentList)
    if ($FilePath -ceq $env:DEW_EXPECTED_CLIENT -and
        $WorkingDirectory -ceq [IO.Path]::GetDirectoryName($FilePath)) {throw 'EXPECTED-LAUNCH-INTERCEPTED'}
    throw 'unexpected process request'
}
& .\tools\setup.ps1 -Action ACTION
exit $LASTEXITCODE
""".replace("ACTION",action)
        result=subprocess.run([ps,"-NoProfile","-NonInteractive","-ExecutionPolicy","RemoteSigned",
            "-EncodedCommand",base64.b64encode(script.encode("utf-16-le")).decode("ascii")],cwd=tool,env=env,
            input=answer,capture_output=True,timeout=60,creationflags=subprocess.CREATE_NO_WINDOW)
        msg=(result.stdout+result.stderr).decode("utf8","replace")
        assert result.returncode==expect,(action,msg[-1400:])
        assert marker.read_text()=="keep" and json.loads(guard.read_text("utf8"))==expected and link.samefile(moved)
        print("PASS",action,"exit",expect,flush=True)
        return msg
    assert str(installed) in call("Check") and not history.exists()
    subprocess.run([args.bin/"Wizard.Tests.exe",here/"report","moved"],cwd=here,env=env,timeout=90,check=True,
                   creationflags=subprocess.CREATE_NO_WINDOW)
    assert files(installed)==updated and link.samefile(moved)
    expected.update(mode="full",enabled=True,effectsAudio={"muted":False})
    backup,=list(history.glob("*/rhinelab-dew"))
    assert files(backup)==original and json.loads(guard.read_text("utf8"))==expected and marker.read_text()=="keep"
    assert not list(history.glob("staging-*"))
    assert "已安装文件与此包一致" in call("Check")
    if case=="gemini" and args.host:
        # The link and its target both live in the disposable test tree.
        app=here/"AGY"/"Antigravity.exe"
        app.parent.mkdir()
        shutil.copyfile(args.host,app)
        programs=user/"local/Programs"
        programs.mkdir(parents=True,exist_ok=True)
        _winapi.CreateJunction(str(app.parent),str(programs/"Antigravity"))
        env["DEW_EXPECTED_CLIENT"]=str(app)
        assert "已取消" in call("Start",1,b"n\r\n")
        assert "EXPECTED-LAUNCH-INTERCEPTED" in call("Start",1,b"Y\r\n")
        print("PASS linked signed desktop, decline and consent (launch simulated)",flush=True)
    if args.cli:
        assert digest(args.cli)=="a96005a611213c9136a0d54c3b842076c2ee93ee7fd40455e24bd84da1203018"
        results=subprocess.run([args.cli,"plugin","list","--json"],cwd=user,env=env,
                               timeout=25,capture_output=True,check=True,creationflags=subprocess.CREATE_NO_WINDOW)
        entries=json.loads(results.stdout)
        assert [e["name"] for e in entries]==["rhinelab-dew"]
        print("PASS official CLI sees exactly one plugin with a previous backup",flush=True)
        if case=="gemini":
            shutil.copyfile(args.cli,tool/"agy.exe")
            call("Quota")
            assert digest(guard.parent/"usage-1.6.4/agy.exe")==digest(args.cli)
    call("Restore")
    assert files(installed)==original
    call("Install")
    assert files(installed)==updated
    call("Uninstall")
    assert not installed.exists()
    call("Restore")
    assert files(installed)==updated
    # No plugin-level or history redirection is allowed even below a valid moved folder.
    nested=installed/"external"
    _winapi.CreateJunction(str(user),str(nested))
    assert "链接" in call("Uninstall",1)
    assert nested.samefile(user)
    os.rmdir(nested)
    assert files(installed)==updated
    print("PASS original link, selected preferences, neighboring data, exact backup and restored hashes",flush=True)

if __name__=="__main__":
    assert __debug__ and os.name=="nt"
    parser=argparse.ArgumentParser()
    for field in ("packages","bin","old","destination"):
        parser.add_argument(field,type=Path)
    parser.add_argument("--from-version", choices=("1.0.0","1.0.1"), default="1.0.0")
    parser.add_argument("--cli",type=Path)
    parser.add_argument("--host",type=Path)
    args=parser.parse_args()
    for case in ("gemini","plugins","config"):
        here=Path(tempfile.mkdtemp(prefix="dew-links-")).resolve()
        other=Path(tempfile.mkdtemp(prefix="dew-moved-",dir=args.destination)).resolve()
        assert here.parent==Path(tempfile.gettempdir()).resolve() and other.parent==args.destination.resolve()
        assert here.name.startswith("dew-links-") and other.name.startswith("dew-moved-")
        print(here.drive,"->",other.drive,flush=True)
        run(args,here,other,case)
        # shutil on supported Python versions does not follow Windows directory junctions.
        assert other.resolve().parent==args.destination.resolve() and here.resolve().parent==Path(tempfile.gettempdir()).resolve()
        shutil.rmtree(here)
        shutil.rmtree(other)
