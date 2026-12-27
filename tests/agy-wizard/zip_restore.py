"""Confirm both archive identities, and restore a native snapshot using the unmodified ZIP scripts."""
from pathlib import Path
import base64, json, os, sys, hashlib, tempfile, subprocess, datetime, zipfile, shutil

def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()

def fullmap(root):
    return {p.relative_to(root).as_posix():sha(p) for p in root.rglob("*") if p.is_file()}

def now():
    return datetime.datetime.now().astimezone().isoformat(timespec="seconds")

def run(dist,build,results):
    checks=json.loads((results/"result.json").read_text("utf-8"))
    assert checks["exe"]==sha(build/"MorningDew-1.4.7-beta.1-Setup-win-x64.exe")
    assert "busy, retry and switch" in checks["cases"]
    existing=results/"home-ui"/".gemini"
    assert existing.is_dir() and existing.resolve().is_relative_to(results.resolve())
    assert existing.resolve()!=(Path.home()/".gemini").resolve()
    origin=dist/"SHA256SUMS"
    assert sha(origin)=="8f1d381b5699d9fa27fe231a61f311770d34e19a03d24f91a0c5673ca7947822"
    verified={n:val for val,n in (line.split('  ',1) for line in origin.read_text('utf-8-sig').splitlines())}
    start=now()
    testroot=Path(tempfile.mkdtemp(prefix="dew-native-restore-"))
    print("Isolated test",testroot,flush=True)
    user=testroot/"临时 用户 & 测试"
    profile=user/".gemini"
    installed=profile/"config"/"plugins"/"rhinelab-dew"
    assert not user.exists()
    user.mkdir()
    assert user.resolve().parent==testroot.resolve()
    shutil.copytree(existing,profile)
    bundles={}
    for n,val in verified.items():
        assert sha(dist/n)==val
        if not n.endswith('.zip'):continue
        name="voice" if "-Voice-" in n else "effects"
        folder=testroot/name
        with zipfile.ZipFile(dist/n) as z:z.extractall(folder)
        bundles[name]=fullmap(folder/"rhinelab-dew")
    assert fullmap(installed)==bundles["effects"]
    backup,=list((profile/"morning-dew-backups").glob("*/backup.json"))
    record=json.loads(backup.read_text("utf-8-sig"))
    assert record["files"]==bundles["voice"]
    assert fullmap(backup.parent/"rhinelab-dew")==bundles["voice"]
    marker=profile/"antigravity"/"sidecar_data"/"rhinelab-dew"/"opening"/"data"/"settings.json"
    marker.parent.mkdir(parents=True)
    marker.write_text('{"fixture":"unchanged"}')
    ps=Path(os.environ["SystemRoot"])/"System32/WindowsPowerShell/v1.0/powershell.exe"
    shell=Path(os.environ["SystemRoot"])/"System32/cmd.exe"
    log=[]
    def invoke(action,from_cmd=False):
        assert action in ("Restore","Uninstall","Check") and (not from_cmd or action=="Check")
        cwd=testroot/"effects"
        profileenv=dict(os.environ,USERPROFILE=str(user),DEW_CHECK=str(user),DEW_FOR_TEST=str(cwd/"tools/setup.ps1"))
        if from_cmd:
            args=[str(shell),"/d","/c","Check.cmd"]
        else:
            wrapper="""
$ErrorActionPreference='Stop'
if($env:USERPROFILE -cne $env:DEW_CHECK -or !(Test-Path -LiteralPath $env:DEW_CHECK -PathType Container)){throw 'wrong root'}
function Get-CimInstance {
    param($ClassName,$Filter,$Property,$ErrorAction)
    if($ClassName -ne 'Win32_Process' -or $Filter -ne "Name='Antigravity.exe'"){throw 'unexpected query'}
}
& $env:DEW_FOR_TEST -Action TASK
exit $LASTEXITCODE
""".replace('TASK',action)
            args=[str(ps),"-NoProfile","-NonInteractive","-ExecutionPolicy","RemoteSigned","-EncodedCommand",
                  base64.b64encode(wrapper.encode("utf-16-le")).decode()]
        v=subprocess.run(args,env=profileenv,cwd=cwd,input=b"\r\n",timeout=60,creationflags=subprocess.CREATE_NO_WINDOW,capture_output=True)
        if v.returncode:raise RuntimeError((action,(v.stdout+v.stderr).decode("utf8","replace")[-700:]))
        assert marker.read_text()=='{"fixture":"unchanged"}'
        print("PASS",action,"via",("CMD" if from_cmd else "setup.ps1 with idle-host simulation"),flush=True)
        log.append(dict(at=now(),action=action,cmd=from_cmd,exit=v.returncode))
    invoke("Check",True)
    invoke("Restore")
    assert fullmap(installed)==bundles["voice"]
    invoke("Restore")
    assert fullmap(installed)==bundles["effects"]
    invoke("Uninstall")
    assert not installed.exists()
    invoke("Restore")
    assert fullmap(installed)==bundles["effects"]
    data=dict(start=start,end=now(),exe=checks["exe"],verified=verified,sequence=log,initial=record["version"],
              counts={k:len(v) for k,v in bundles.items()},sampleSettingsPreserved=True)
    (results/"restore.json").write_text(json.dumps(data,indent=2),"utf8")
    assert testroot.resolve().parent==Path(tempfile.gettempdir()).resolve() and testroot.name.startswith("dew-native-restore-")
    shutil.rmtree(testroot)
    print("All restored correctly.")

if __name__=='__main__':
    assert __debug__
    run(*(Path(p).resolve() for p in sys.argv[1:]))
