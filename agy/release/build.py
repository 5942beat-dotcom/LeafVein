# SPDX-License-Identifier: MIT
"""Build two Windows release ZIPs from pinned, separately supplied media."""
from __future__ import annotations
import argparse
import hashlib
import json
import subprocess
import tempfile
import zipfile
from pathlib import Path

RELEASE = Path(__file__).resolve().parent
AGY = RELEASE.parent
ID = 'rhinelab-dew'
VERSION = json.loads((AGY/'plugin/plugin.json').read_text('utf-8-sig'))['version']
PACKAGE = 'MorningDew-'+VERSION
STUDIO = 'Studio-AGY.html'
NOTICE_URL = f'https://github.com/5942beat-dotcom/LeafVein/blob/agy-v{VERSION}/THIRD_PARTY_NOTICES.md'
PINS = {
    'short.mp4': '61dbdb5c83fa8c1f52bd9580e308d234260f6b2dee5a4b7ddaafec6644cd34bd',
    'full.mp4': '19d2de2088355048327af124a25e3f798666f856c69943855fe91a45f6f77142',
    STUDIO: '4b44c61f87ab575cd0aa0c1a40df82640075b90b90936f9a0a6f7133cac5fd8c'
}
SIDE = 'sidecars/opening/'
SCRIPTS = ('setup', 'inspect', 'quota')
COMMANDS = ('Install', 'Check', 'Restore', 'Uninstall', 'Quota', 'Start')


def sha(data):
    return hashlib.sha256(data).hexdigest()


def approved(file):
    stat = file.lstat()
    if file.is_symlink() or not file.is_file() or stat.st_nlink != 1 or not 0 < stat.st_size < 48*1024*1024:
        raise ValueError('Invalid media file ' + file.name)
    data = file.read_bytes()
    if sha(data) != PINS[file.name]:
        raise ValueError('Unexpected media ' + file.name)
    return data


def single(text, needle, value):
    if text.count(needle) != 1:
        raise ValueError('Unexpected template ' + needle[:40])
    return text.replace(needle, value)


def project_license():
    # Keep one canonical copy and normalize Git's Windows checkout line endings.
    text=(AGY.parent/'LICENSE').read_text('utf-8-sig')
    if 'LeafVein No Paid Redistribution License 1.0' not in text:
        raise ValueError('Expected the current LeafVein license')
    return text


def offline_studio(source):
    # Only the About badge and license text change. Preserve the full earlier notices.
    text=single(source.decode('utf8'),'<span class="mono">0.3.0 β</span>',
                '<span class="mono">'+VERSION+'</span>')
    key='"notices":'
    if text.count(key)!=1:
        raise ValueError('Expected one Studio credits field')
    pos=text.index(key)+len(key)
    original,length=json.JSONDecoder().raw_decode(text[pos:])
    if not isinstance(original,str) or 'MIT License' not in original:
        raise ValueError('Missing original Studio notices')
    scope=(f'晨露离线工坊 {VERSION} · agy-v{VERSION}\n\n'
           '新增并由项目方有权授权的发行文档与打包改动采用下列许可，允许正常商业工作，未经书面许可不得有偿再分发。'
           '原工坊代码、原 MIT 权利及第三方许可不变，历史许可和第三方声明附后。'
           '游戏角色、美术、标志、壁纸和导出的同人素材不随代码授权，使用和分享需自行核实权利。'
           '本工坊单文件不含 Google 客户端、Node 或语音。\n\n'
           f'{NOTICE_URL}\n\n')
    notices=scope+project_license()+'\n原工坊许可和历史版本声明\n\n'+original
    value=json.dumps(notices,ensure_ascii=False).replace('<',r'\u003c')
    return (text[:pos]+value+text[pos+length:]).encode('utf8')


def flavor(text, effects):
    return single(text, 'false /*__DEW_FX__*/', 'true' if effects else 'false')


def raw(obj):
    return (json.dumps(obj, ensure_ascii=False, indent=2) + '\n').encode()


def cmd(action):
    # Fixed entrypoints only. No arbitrary command line forwarding or permanent policy changes.
    return ('@echo off\nsetlocal DisableDelayedExpansion\nchcp 65001 >nul\n'
            '"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy RemoteSigned '
            '-File "%~dp0tools\\setup.ps1" -Action ' + action + '\n'
            'set "status=%errorlevel%"\necho.\npause\nexit /b %status%\n').replace('\n','\r\n').encode('ascii')


def edition(common, fx, studio, effects):
    lang = 'Effects' if effects else 'Trilingual'
    short = '音效版' if effects else '三语版'
    label = '晨露 · 莱茵生命（' + short + '）'
    msg = ('环境音开屏、八句无声字幕和任务提示音。' if effects else
           '中、日、英三语开屏、八句悄悄话和任务语音。')
    plugin = {k:v for k,v in common.items() if not effects or not k.startswith(('media/', 'audio/'))}
    if effects:
        plugin.update({'media/'+k:v for k,v in fx.items()})
    manifest = json.loads(plugin['plugin.json'])
    side = json.loads(plugin[SIDE+'sidecar.json'])
    if manifest.get('name') != ID or manifest.get('version') != VERSION or side['args'][-1] != VERSION:
        raise ValueError('Wrong plugin version')
    manifest.update(displayName=label, description=msg+'按 Alt + Shift + D 设置壁纸、前台计时、完成和审批提醒。')
    # A normal start without the optional debugging port is an intentional idle session.
    side.update(restart_policy='on-failure',display_name='晨露 · '+short, description=msg+'在本机工作区显示壁纸、读数和任务提醒。')
    plugin['plugin.json'] = raw(manifest)
    plugin[SIDE+'sidecar.json'] = raw(side)
    bridge = flavor(plugin[SIDE+'bridge.mjs'].decode(),effects)
    plugin[SIDE+'bridge.mjs'] = single(bridge, 'false /*__DEW_RELEASE__*/', 'true').encode()
    panel = flavor(plugin['panel.js'].decode(),effects)
    if effects:
        lines = [s for s in panel.splitlines() if s.startswith('  const pack=')]
        if len(lines) != 1 or not lines[0].endswith(';'):
            raise ValueError('Missing local voice data')
        clips = json.loads(lines[0][len('  const pack='):-1])['ja']['clips']
        captions = [{k:c[k] for k in ('name','first','second','cue') if k in c} for c in clips]
        if len(captions) != 8 or not all(c.get('first') for c in captions):
            raise ValueError('Unexpected captions')
        panel = single(panel, lines[0], '  const pack='+json.dumps({'clips':captions},ensure_ascii=False)+';')
        if len(panel.encode()) > 500000 or '"mp3":' in panel:
            raise ValueError('Unintended voice data in effects package')
    plugin['panel.js'] = panel.encode()
    templates = {'EDITION':short,'FEATURES':msg,
                 'SOUND':'播放提示音' if effects else '播放语音提醒',
                 'OPENING':'播放开屏音效' if effects else '播放开屏配音和环境音',
                 'SWITCH':'音效版不含人声。悄悄话在窗内显示字幕，审批和完成分别使用两种提示音。' if effects else
                          '默认日配。选中文、日语或英语，开屏、悄悄话和任务语音一起切换。中文审批有三句轮播。'}
    def content(name):
        txt=(RELEASE/name).read_text('utf-8-sig')
        for k,v in templates.items():
            txt=txt.replace('{{'+k+'}}',v)
        if '{{' in txt:
            raise ValueError('Missing content for '+name)
        return txt
    guide=content('guide.txt')
    # Reuse the verified upstream attribution notes. Do not ship the local author's installation history.
    original = plugin['README.md'].decode('utf-8-sig').replace('\r\n','\n')
    credits = original.split('## 素材与许可',1)[1].split('### 休息提醒录音',1)[0]
    credits = credits[credits.index('- 莱茵生命'):]
    credits = credits.replace('日配提醒、设置','提醒、设置')
    # Rebase the repository's license links to the installed plugin directory.
    notice = content('credits.md').replace('](../../THIRD_PARTY_NOTICES.md)', f']({NOTICE_URL})')
    notice = notice.replace('](../../', '](').replace('](../plugin/', '](')
    if not effects:
        notice+='\n'+(RELEASE/'voices.md').read_text('utf8')
        notice+='\n### 三语提醒选段\n\n| 提醒 | 语音包 | 游戏资源 |'+original.split('| 提醒 | 语音包 | 游戏资源 |',1)[1]
    plugin['LICENSE']=project_license().encode()
    legacy=(AGY.parent/'legal'/'leafvein-mit.txt').read_bytes()
    if legacy!=plugin['LICENSE-LeafVein.txt']:
        raise ValueError('Historical MIT notice changed')
    plugin['legal/leafvein-mit.txt']=legacy
    plugin['THIRD_PARTY_NOTICES.md']=(notice+'\n\n### 引用与署名\n\n'+credits.strip()+'\n').encode()
    plugin['README.md']=(f'# 晨露 · Morning Dew {VERSION} · '+short+'\n\n'+guide+
                         '\n\n[本版许可](LICENSE) · [素材与第三方说明](THIRD_PARTY_NOTICES.md)\n').encode()
    tools={STUDIO:studio,'开屏预览.html':flavor((RELEASE/'preview.html').read_text('utf8'),effects).encode(),
           '从这里开始.html':content('start.html').encode(),'使用说明.txt':guide.replace('\n','\r\n').encode('utf-8-sig')}
    for tool in SCRIPTS:
        src=(RELEASE/(tool+'.ps1')).read_text('utf-8-sig')
        if tool=='setup':
            paths=(RELEASE/'wizard/LocalPaths.cs').read_text('utf-8-sig')
            if any(line.startswith("'@") for line in paths.splitlines()):
                raise ValueError('Invalid embedded resolver')
            src=single(src,'/*__DEW_LOCAL_PATHS__*/',paths)
        tools['tools/'+tool+'.ps1']=src.replace('\n','\r\n').encode('utf-8-sig')
    for action in COMMANDS:
        tools[action+'.cmd']=cmd(action)
    if len(plugin)!=(28 if effects else 43):
        raise ValueError('Review plugin file count '+str(len(plugin)))
    meta = dict(product=ID,version=VERSION,edition=lang,label=label,
                files={k:sha(v) for k,v in sorted(plugin.items())},tools={k:sha(v) for k,v in sorted(tools.items())})
    return {**tools,'files.json':raw(meta),**{ID+'/'+k:v for k,v in plugin.items()}}


def archive(output,entries):
    with zipfile.ZipFile(output,'x') as z:
        for name,data in sorted(entries.items()):
            info=zipfile.ZipInfo(name,(2026,12,31,0,0,0))
            info.create_system=0
            info.external_attr=0x20
            z.writestr(info,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=6)
    with zipfile.ZipFile(output) as z:
        if sorted(z.namelist())!=sorted(entries) or any(z.read(k)!=v for k,v in entries.items()):
            raise ValueError('ZIP verification failed')


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    for name in ('plugin','fx','studio','out'):
        cli.add_argument(name,type=Path)
    a=cli.parse_args()
    for p in (a.plugin,a.fx,a.studio,a.out):
        if p.absolute().drive.startswith('\\\\'):
            raise ValueError('Use local drives')
    target=a.out.resolve()
    for parent in (a.plugin.resolve(),a.fx.resolve(),AGY.parent):
        if target.is_relative_to(parent):
            raise ValueError('Keep release output outside the repository and inputs')
    if a.studio.name!=STUDIO or target.exists() or not target.parent.is_dir():
        raise ValueError('Expected Studio-AGY.html and an unused output under an existing directory')
    studio=offline_studio(approved(a.studio))
    fx={k:approved(a.fx/k) for k in ('short.mp4','full.mp4')}
    with tempfile.TemporaryDirectory(dir=target.parent,prefix='dew-build-') as temp:
        work=Path(temp)
        built=work/ID
        # The existing builder uses a fixed allowlist for both source and private assets.
        result=subprocess.run(['node',str(AGY/'build.mjs'),str(a.plugin.resolve()),str(built)],
                              check=True,stdout=subprocess.PIPE)
        receipt=json.loads(result.stdout)
        if receipt.get('baseVersion')!=VERSION or receipt.get('version')!=VERSION or receipt.get('name')!=ID:
            raise ValueError(f'Expected the reviewed {VERSION} local asset set')
        common={}
        # Read only the fixed entries chosen by the Node builder. Compare against its in-memory input.
        for name,expected in receipt['digests'].items():
            f=built/name
            if not f.resolve().is_relative_to(built) or f.is_symlink() or f.stat().st_nlink!=1:
                raise ValueError('Invalid staged file '+name)
            data=f.read_bytes()
            if sha(data)!=expected:
                raise ValueError('File changed after staging '+name)
            common[name]=data
        ready=work/'out'
        ready.mkdir()
        for effects in (False,True):
            entries=edition(common,fx,studio,effects)
            suffix = '' if effects else '-Voice'
            archive(ready/(PACKAGE+suffix+'-win-x64.zip'),entries)
        (ready/STUDIO).write_bytes(studio)
        checks=''.join(sha(f.read_bytes())+'  '+f.name+'\n' for f in sorted(ready.iterdir()))
        (ready/'SHA256SUMS').write_text(checks,encoding='ascii',newline='\n')
        ready.rename(target)
        print(checks,end='')


if __name__=='__main__':
    main()
