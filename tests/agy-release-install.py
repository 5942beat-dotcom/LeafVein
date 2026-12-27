"""Exercise packaged Windows tooling on a disposable profile. Never run Install on a real home."""
from pathlib import Path
import datetime, json, os, subprocess, sys, hashlib, tempfile, zipfile, shutil, base64
def digest(f):
    with f.open('rb') as fh:
        return hashlib.file_digest(fh,'sha256').hexdigest()
def now():
    return datetime.datetime.now().astimezone().isoformat(timespec='seconds')
def run():
    if not __debug__: raise SystemExit('Test assertions must be enabled')
    if os.name!='nt':
        raise SystemExit('Windows PowerShell 5.1 required')
    inputs=Path(sys.argv[1]).resolve()
    work=Path(tempfile.mkdtemp(prefix='dew-test-')).resolve()
    ps=Path(os.environ['WINDIR'])/'System32/WindowsPowerShell/v1.0/powershell.exe'
    cmd=Path(os.environ['WINDIR'])/'System32/cmd.exe'
    profile=work/'新用户 New & [1] (x64)'
    profile.mkdir()
    if profile.samefile(Path.home()):
        raise ValueError('Refusing to use the real profile')
    osenv=dict(os.environ,HOME=str(profile),USERPROFILE=str(profile),LOCALAPPDATA=str(profile/'local'),
               APPDATA=str(profile/'roaming'),AGY_CLI_DISABLE_AUTO_UPDATE='true')
    testdir=profile/'.gemini'
    installed=testdir/'config/plugins/rhinelab-dew'
    store=testdir/'antigravity/sidecar_data/rhinelab-dew/opening/data'
    history=testdir/'morning-dew-backups'
    osenv.pop('ANTIGRAVITY_EXECUTABLE_DATA_DIR',None)
    mounts={}
    print(now(),'TEMP',work,flush=True)
    packages = {
        'Trilingual': 'MorningDew-1.0.0-Voice-win-x64.zip',
        'Effects': 'MorningDew-1.0.0-win-x64.zip',
    }
    hashes=[line.split('  ',1) for line in (inputs/'SHA256SUMS').read_text('ascii').splitlines()]
    assert sorted(k for h,k in hashes)==sorted([*packages.values(), 'Studio-AGY.html'])
    for name,filename in packages.items():
        dist=inputs/filename
        assert [h for h,key in hashes if key==dist.name]==[digest(dist)],'Check package SHA-256'
        mounts[name]=work/(name+' 中文 (x64) & [1]')
        with zipfile.ZipFile(dist) as z:
            if len(z.namelist())!=len(set(z.namelist())) or any('\\' in f or ':' in f or '..' in f or f.startswith('/') for f in z.namelist()):
                raise ValueError('Invalid filenames')
            z.extractall(mounts[name])
        print(name,digest(dist),flush=True)
        assert json.loads((mounts[name]/'files.json').read_text('utf8'))['edition']==name
        plugin=mounts[name]/'rhinelab-dew'
        license_text=(plugin/'LICENSE').read_text('utf8')
        assert 'LeafVein No Paid Redistribution License 1.0' in license_text
        assert (plugin/'legal/leafvein-mit.txt').read_bytes()==(plugin/'LICENSE-LeafVein.txt').read_bytes()
        notices=(plugin/'THIRD_PARTY_NOTICES.md').read_text('utf8')
        assert '原有 MIT 权利' in notices and '均不随代码许可授权' in notices
        assert ('GPT-SoVITS' in notices)==(name=='Trilingual')
    def plugin_version():
        return json.loads((installed/'plugin.json').read_text('utf8'))['displayName']
    def fullmap(p):
        return {f.relative_to(p).as_posix():digest(f) for f in p.rglob('*') if f.is_file()}
    def match(name):
        assert fullmap(installed)==fullmap(mounts[name]/'rhinelab-dew')
    def call(which,action,expect=0,*,real=False,lock=None,tag=''):
        here=mounts[which]
        env=dict(osenv,DEW_TEST_ROOT=str(profile),DEW_SRC=str(here/'tools/setup.ps1'))
        if tag=='custom-path': env['ANTIGRAVITY_EXECUTABLE_DATA_DIR']=str(work/'custom')
        assert Path(env['USERPROFILE']).resolve().parent==work and work.name.startswith('dew-test-')
        if real:
            if action not in ('Check','Quota'):
                raise ValueError('Only read-only package checks or disposable CLI imports via CMD')
            args=[str(cmd),'/d','/c',action+'.cmd']
        else:
            # Simulate an idle AGY desktop without closing any application. All other I/O remains real.
            script="""
$ErrorActionPreference='Stop'
if($env:USERPROFILE -ne $env:DEW_TEST_ROOT -or !(Test-Path -LiteralPath $env:DEW_TEST_ROOT -PathType Container)){throw 'isolation'}
function Get-CimInstance {param($ClassName,$Filter,$Property,$ErrorAction)
    if($ClassName -ne 'Win32_Process' -or $Filter -ne "Name='Antigravity.exe'"){throw 'Unexpected check'}
    if($env:DEW_FAKE_BUSY){return [pscustomobject]@{SessionId=[Diagnostics.Process]::GetCurrentProcess().SessionId}}
}
if($env:DEW_LOCK){$stream=[IO.File]::OpenRead($env:DEW_LOCK)}
try {& $env:DEW_SRC -Action ACTION; exit $LASTEXITCODE} finally {if($stream){$stream.Dispose()}}
""".replace('ACTION',action)
            if lock: env['DEW_LOCK']=str(lock)
            if tag=='busy':env['DEW_FAKE_BUSY']='yes'
            args=[str(ps),'-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-EncodedCommand',
                  base64.b64encode(script.encode('utf-16-le')).decode()]
        value=subprocess.run(args,cwd=here,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,input=b'\r\n',
                             timeout=80,creationflags=subprocess.CREATE_NO_WINDOW)
        (work/f'{which}-{action}-{tag}.txt').write_bytes(value.stdout+b'\n'+value.stderr)
        if value.returncode!=expect:
            print(value.stdout.decode('utf-8','replace')[:900],value.stderr.decode('utf-8','replace')[:800])
            raise AssertionError((action,tag,value.returncode,expect))
        print(now(),'PASS',which,action,tag,expect,flush=True)
        return value.stdout.decode('utf8','replace')
    tri,fx='Trilingual','Effects'
    call(tri,'Check',real=True,tag='fresh')
    assert 'Install.cmd' in call(tri,'Start',1,tag='missing')
    call(fx,'Install',1,tag='busy')
    assert not installed.exists()
    call(fx,'Uninstall',tag='empty')
    assert 'Start.cmd' in call(tri,'Install',tag='fresh')
    match(tri)
    assert not store.exists()
    if '--cli' in sys.argv:
        cli=Path(sys.argv[sys.argv.index('--cli')+1]).resolve()
        if digest(cli)!='a96005a611213c9136a0d54c3b842076c2ee93ee7fd40455e24bd84da1203018':
            raise ValueError('Unexpected CLI')
        raw=subprocess.check_output([cli,'plugin','list','--json'],cwd=profile,env=osenv,timeout=18)
        entries=json.loads(raw)
        assert len(entries)==1 and entries[0]['name']=='rhinelab-dew', 'Isolated discovery failed'
        print('Google CLI isolated discovery',entries[0]['name'],entries[0].get('enabled'),flush=True)
        (work/'discovery.json').write_bytes(raw)
    assert '退出' in call(tri,'Start',1,tag='busy')
    assert 'Start.cmd' in call(fx,'Start',1,tag='different-edition')
    repeat=call(tri,'Install',tag='repeat')
    assert 'Alt + Shift + D' in repeat and 'Start.cmd' in repeat
    assert not list(history.glob('*/backup.json'))
    assert 'Start.cmd' in call(tri,'Check',real=True,tag='installed')
    assert '三语版' in plugin_version()
    original=(installed/'plugin.json').read_bytes()
    (installed/'plugin.json').write_bytes(original.replace('三语版'.encode(),b'X'))
    call(tri,'Check',1,real=True,tag='display-name')
    (installed/'plugin.json').write_bytes(original)
    store.mkdir(parents=True,exist_ok=True)
    for name,data in [('settings.json','{"mode":"off","voice":"zh","muted":false}'),('wallpaper.png','EXAMPLE'),('usage-1.6.4/port.txt','EXAMPLE')]:
        f=store/name;f.parent.mkdir(parents=True,exist_ok=True);f.write_text(data,'utf8')
    sibling=installed.parent/'other-plugin';sibling.mkdir()
    (sibling/'user.txt').write_text('keep')
    config=installed.parent.parent/'config.json'
    config.write_text('{"plugins":{"other":{"enabled":true}}}')
    before=fullmap(store),fullmap(sibling),digest(config)
    # The next patch and an unrecognised build with a historical number must both be protected.
    identity = [installed/'plugin.json',installed/'sidecars/opening/sidecar.json']
    pristine = {p:p.read_bytes() for p in identity}
    for version in ('1.0.1','1.4.7'):
        for path,data in pristine.items():
            assert b'1.0.0' in data
            path.write_bytes(data.replace(b'1.0.0',version.encode()))
        untouched=fullmap(installed)
        for action in ('Check','Install'):
            assert '更高版本' in call(fx,action,1,tag='protect-'+version)
            assert untouched==fullmap(installed)
    for path,data in pristine.items():
        path.write_bytes(data)
    call(fx,'Install',tag='switch')
    match(fx)
    assert '音效版' in plugin_version()
    first,=history.glob('*/rhinelab-dew')
    future=history/('20800411-174513-1234567-'+first.parent.name[-8:])
    first.parent.rename(future)
    for name in ('Count','Keys'):
        (installed/name).write_bytes(b'extra')
    fxmap=fullmap(installed)
    call(fx,'Uninstall',tag='remove-fx')
    assert not installed.exists()
    call(fx,'Restore',tag='undelete-fx')
    assert fullmap(installed)==fxmap
    for name in ('Count','Keys'):(installed/name).unlink()
    snap,=history.glob('*/rhinelab-dew')
    result=call(fx,'Restore',1,lock=snap/'plugin.json',tag='locked-backup')
    assert '先前版本已放回' in result,'Expected an actual rollback'
    match(fx)
    assert snap.exists()
    call(fx,'Restore',tag='switch-back')
    match(tri)
    call(tri,'Uninstall',tag='remove')
    assert not installed.exists()
    call(tri,'Restore',tag='undelete')
    match(tri)
    assert before==(fullmap(store),fullmap(sibling),digest(config))
    malformed=mounts[fx]/'rhinelab-dew/media/short.mp4'
    save=malformed.read_bytes()
    malformed.write_bytes(save[:-12])
    call(fx,'Install',1,tag='corrupt')
    match(tri)
    malformed.write_bytes(save)
    extra=mounts[fx]/'rhinelab-dew/port.txt';extra.write_text('unexpected')
    call(fx,'Install',1,tag='extra')
    extra.unlink()
    (installed/'plugin.json').write_text('{"name":[],"version":"1.0.0"}')
    call(tri,'Uninstall',1,tag='identity-array')
    assert (installed/'plugin.json').is_file()
    (installed/'plugin.json').write_text('{"name":"other","version":"1.0.0"}')
    call(tri,'Uninstall',1,tag='foreign')
    call(fx,'Install',1,tag='foreign')
    assert json.loads((installed/'plugin.json').read_text())['name']=='other'
    shutil.copyfile(mounts[tri]/'rhinelab-dew/plugin.json',installed/'plugin.json')
    link=installed/'link'
    subprocess.run([str(cmd),'/d','/c','mklink','/j','link','..\\other-plugin'],cwd=installed,env=osenv,check=True,stdout=subprocess.PIPE)
    try:call(fx,'Install',1,tag='junction')
    finally:os.rmdir(link)
    match(tri)
    src=mounts[tri]/'agy.exe'
    call(tri,'Quota',1,real=True,tag='missing')
    src.write_bytes(b'fake')
    call(tri,'Quota',1,real=True,tag='wrong')
    assert before==(fullmap(store),fullmap(sibling),digest(config))
    if '--cli' in sys.argv:
        shutil.copyfile(cli,src)
        dest=store/'usage-1.6.4/agy.exe'
        call(tri,'Quota',1,real=True,tag='custom-path')
        assert not dest.exists() and not (work/'custom').exists()
        call(tri,'Quota',real=True,tag='signed')
        assert digest(dest)==digest(cli)
        call(tri,'Quota',real=True,tag='repeat')
        dest.write_bytes(b'other')
        call(tri,'Quota',1,real=True,tag='protect')
        assert dest.read_bytes()==b'other'
        dest.unlink();src.unlink()
        assert before==(fullmap(store),fullmap(sibling),digest(config))
    print(now(),'Windows install lifecycle passed.',flush=True)
    if '--keep' not in sys.argv and work.parent==Path(tempfile.gettempdir()).resolve() and work.name.startswith('dew-test-'):
        shutil.rmtree(work)
if __name__=='__main__':
    run()
