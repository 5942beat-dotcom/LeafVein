"""Windows / Edge offline verification of a built edition. No connection to the daily app."""
from pathlib import Path
import json,sys,subprocess,os,time,hashlib,datetime,tempfile,shutil
from playwright.sync_api import sync_playwright
if not __debug__:raise SystemExit('Test assertions must be enabled')
ROOT=Path(sys.argv[1]).resolve()
PREFIX=Path(sys.argv[2]).resolve()
PREFIX.mkdir(exist_ok=True,parents=True)
plugin=ROOT/'rhinelab-dew'
meta=json.loads((ROOT/'files.json').read_text())
FX=meta['edition']=='Effects'
local_url='http://127.0.0.1:43123/'
stamp=lambda:datetime.datetime.now().astimezone().isoformat(timespec='milliseconds')
events=[]
def saved(result):
    (PREFIX/'result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),'utf8')
def proof(cond,label):
    if not cond:raise AssertionError(label)
    events.append(label)
    print('PASS',label,flush=True)
def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def snap(p,name):
    p.screenshot(path=PREFIX/(name+'.png'),animations='disabled')
def spin(p,cond,seconds=10):
    until=time.monotonic()+seconds
    while time.monotonic()<until:
        if cond():return True
        p.wait_for_timeout(100)
    return False
def obj(f):
    try:return json.loads(f.read_bytes())
    except (FileNotFoundError,ValueError,PermissionError):return {}
flags=['--disable-extensions','--disable-component-update','--no-first-run','--disable-sync','--disable-background-networking','--disable-default-apps','--mute-audio','--autoplay-policy=no-user-gesture-required','--disable-gpu','--disable-background-timer-throttling']
work=Path(tempfile.mkdtemp(prefix='dew-edge-')).resolve()
app=work/'AppData'
edge=app/'Antigravity'
data=work/'test-data'
edge.mkdir(parents=True)
data.mkdir()
state=data/'status.json'
prefs=data/'settings.json'
errors=[]
result=dict(start=stamp(),edition=meta['edition'],hash=sha(ROOT/'files.json'),events=events,errors=errors)
def checkPages(b):
    p=b.new_page()
    p.on('pageerror',lambda err:errors.append(str(err)))
    p.set_default_timeout(12000)
    p.goto((ROOT/'从这里开始.html').as_uri())
    assert spin(p,lambda:p.evaluate('Array.from(document.images).every(i=>i.complete&&i.naturalWidth)'))
    for width in [1440,390]:
        p.set_viewport_size(dict(width=width,height=900 if width>400 else 844))
        proof(p.evaluate('document.documentElement.scrollWidth<=innerWidth'),'welcome fits '+str(width))
        first=p.locator('body').inner_text()
        assert 'Start.cmd' in first and '本机调试' in first and '代理' in first
        snap(p,f'first-{width}')
    p.get_by_role('link',name='开屏试映',exact=False).click()
    p.wait_for_url((ROOT/'开屏预览.html').as_uri())
    proof(p.locator('#voices').is_visible()!=FX,'language controls')
    for voice in (['ja'] if FX else ['ja','zh','en']):
        if not FX:p.locator(f'input[name=voice][value={voice}]').check()
        for cut,length in [('short',6),('full',14)]:
            p.locator(f'input[name=cut][value={cut}]').check()
            assert spin(p,lambda:p.evaluate('film.readyState>=1&&film.videoWidth>0'))
            info=p.evaluate('[film.getAttribute("src"),film.duration,film.paused,film.muted,film.videoWidth,film.videoHeight]')
            rel='rhinelab-dew/media/'+('' if voice=='ja' else voice+'/')+cut+'.mp4'
            proof(info==[rel,length,True,True,1920,1080],f'preview {voice}/{cut} paused and muted')
            if cut=='short':
                p.evaluate('film.play()')
                assert spin(p,lambda:p.evaluate('film.currentTime>.12'))
    p.set_viewport_size(dict(width=1440,height=900))
    p.evaluate('film.currentTime=4')
    assert spin(p,lambda:p.evaluate('film.readyState>=2&&!film.seeking'))
    snap(p,'preview')
    p.goto((ROOT/'Studio-AGY.html').as_uri())
    proof(p.locator('#about .mono').inner_text().strip()=='1.4.7 β1','studio release label')
    p.locator('#about').click()
    notice=p.locator('#dialogBody pre').text_content()
    proof('LeafVein No Paid Redistribution License 1.0' in notice and 'MIT License' in notice and
          '原工坊许可和历史版本声明' in notice, 'current and prior Studio notices')
    p.keyboard.press('Escape')
    p.locator('#export').click()
    with p.expect_download(timeout=30000) as result_download:p.locator('[data-out=wallpaper]').click()
    out=PREFIX/'export.png'
    result_download.value.save_as(out)
    proof(out.read_bytes()[16:24]==bytes.fromhex('00000f0000000870') and 0<out.stat().st_size<=10485760,'studio 3840x2160 PNG')
    result['studio']=dict(bytes=out.stat().st_size,sha256=sha(out))
    snap(p,'studio')
    p.close()
def run(b):
    # A synthetic loopback target, routed by Playwright. Only this private Edge profile is exposed to the test sidecar.
    p=b.new_page()
    p.set_default_timeout(10000)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:print('BROWSER',m.text[:140],flush=True) if m.type=='error' else None)
    # A home page has a visible composer. Login and empty panes deliberately do not mount a wallpaper.
    guest="""<!doctype html><meta charset="utf-8"><style>
      body{margin:0} main{position:relative;height:100vh}
      .surface-composer{position:absolute;bottom:12%;left:22%;width:56%;height:108px}
    </style><main data-main-content-body><div class="surface-composer"></div></main>"""
    if len(sys.argv)>3:guest=Path(sys.argv[3]).read_text('utf8')
    p.route(local_url,lambda route:route.fulfill(status=200,body=guest,content_type='text/html;charset=UTF-8'))
    p.add_init_script("""for(const k of ['electronNative','nativeNotifications','nativeStorage','extensions'])window[k]={};
     window.audioEvents=[];window.chimes=[];
     const real=window.Audio;window.Audio=function(url){const a=new real(url);const item={len:url?.length??0};
     audioEvents.push(item);a.addEventListener('playing',()=>item.started=true);a.addEventListener('ended',()=>item.ended=true);return a};
     const orig=AudioContext.prototype.createOscillator;
     AudioContext.prototype.createOscillator=function(){const o=orig.call(this);chimes.push(o);return o};
     window.menu=()=>document.querySelector('rhine-dew-settings')?.shadowRoot;
     window.control=k=>menu()?.getElementById('lv-'+k);
     window.panel=()=>window[Symbol.for('rhine.dew.panel.v1')];
     window.paper=()=>window[Symbol.for('rhine.dew.print.v1')];""")
    p.goto(local_url)
    proof((edge/'DevToolsActivePort').is_file(),'dedicated Edge endpoint')
    # A non-empty custom alert must not supply speech to the FX edition.
    if FX:
        clips=data/'audio/completion/ja'
        clips.mkdir(parents=True)
        (clips/'approval-local.wav').write_bytes(b'RIFF1234WAVE'+bytes(104))
    env={**os.environ,'APPDATA':str(app),'USERPROFILE':str(work),'LOCALAPPDATA':str(work),
         'ANTIGRAVITY_EXECUTABLE_DATA_DIR':str(data)}
    side=plugin/'sidecars/opening'
    args=obj(side/'sidecar.json')
    assert args['command']=='node' and args['args']==['--no-warnings','main.mjs','1.4.7']
    assert work.parent==Path(tempfile.gettempdir()).resolve() and app.is_relative_to(work)
    worker=subprocess.Popen(['node',*args['args']],cwd=side,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,creationflags=subprocess.CREATE_NO_WINDOW)
    try:
        proof(spin(p,lambda:obj(state).get('phase')=='ready'), 'sidecar panel ready')
        st=obj(state)
        result['status']={k:st.get(k) for k in ['version','voice','mode','phase','complete','approval']}
        proof(st['pid']==worker.pid and st['version']=='1.4.7' and st['voice']=='ja' and st['mode']=='short','actual plugin PID and defaults')
        proof((st['complete'],st['approval'])==((0,0) if FX else (2,1)), 'edition selection and private clip policy')
        p.wait_for_function('paper()?.state?.().connected')
        snap(p,'desktop')
        p.keyboard.press('Alt+Shift+d')
        p.locator('#lv-settings').wait_for()
        def click(key):p.locator('#lv-'+key).click()
        def checked(key):return p.locator('#lv-'+key).is_checked()
        def shots(name):
            p.wait_for_timeout(300)
            snap(p,name)
            p.locator('#lv-settings .dock').screenshot(path=PREFIX/(name+'-menu.png'))
        def toast(contains):
            el=p.locator('#lv-settings .agy-ext-toast')
            el.wait_for()
            proof(contains in el.inner_text() and el.evaluate("""n=>{
                const r=n.getBoundingClientRect(),s=getComputedStyle(n)
                return !n.hidden&&s.visibility==='visible'&&r.top>=0&&r.left>=0&&r.bottom<=innerHeight&&r.right<=innerWidth&&r.width>20&&r.height>10
            }"""),'visible alert '+contains)
        shots('workspace')
        click('focus')
        proof(checked('focus') and p.evaluate('panel().quiet()'),'focus mode active')
        click('agy-tab-alerts')
        proof(spin(p,lambda:obj(prefs).get('ext',{}).get('activeTab')=='alerts'),'tab saved')
        p.wait_for_function("control('settings').querySelector('.saved').textContent.includes('已保存')")
        # Deliver the first real acknowledgement only after two fast user changes.
        p.evaluate("""() => {
         window.acks=[];window.applySaved=panel().update
         panel().update=(...a)=>acks.push(a)
         control('mode-full').click();control('mode-trace').click()
        }""")
        p.wait_for_function('acks.length>=2')
        proof(p.evaluate("acks[0][0].mode==='full'&&acks[1][0].mode==='trace'"),'two real distinct save responses')
        p.evaluate('() => {applySaved(acks[0][0]);applySaved(...acks.shift())}')
        proof(p.evaluate("control('mode-trace').getAttribute('aria-pressed')==='true'"),'older save response cannot undo a newer edit')
        p.evaluate('() => {panel().update=applySaved; for (const a of acks) applySaved(...a)}')
        proof(obj(prefs).get('mode')=='trace' and checked('focus') and p.evaluate('panel().quiet()'),'quiet and last selection after mode change')
        click('preview')
        toast('专注模式')
        p.locator('#lv-settings .dock').screenshot(path=PREFIX/'quiet-message.png')
        click('mode-short')
        click('agy-tab-workspace')
        proof(checked('focus'),'trace preview preserves quiet setting')
        click('focus')
        click('agy-tab-alerts')
        proof(not checked('sound') and not checked('ext-comp') and not checked('whispers'),'fresh setup silent and opt-in')
        proof((p.locator('#lv-voice-ja').count()==0)==FX,'voice button presence')
        shots('alerts')
        if not FX:
            for k in ['en','zh','ja']:
                click('voice-'+k)
                proof(spin(p,lambda:obj(prefs).get('voice')==k),'persist '+k)
                if k=='en':shots('english')
        click('comp-options')
        proof(checked('ext-comp-bg') and not checked('ext-comp-sound'),'background-only and sound off')
        click('ext-comp')
        click('ext-comp-sound')
        proof(spin(p,lambda:obj(prefs).get('effectsAudio' if FX else 'ext',{}).get('completionSound')==True),'enable alert sound')
        proof(not p.locator('.agy-ext-toast').is_visible(),'prior message dismissed on next action')
        shots('complete')
        p.locator('#lv-comp-volume').press('Home')
        click('comp-approval')
        toast('请先调高')
        p.wait_for_function("control('settings').querySelector('.saved').textContent.includes('已保存')")
        proof(p.evaluate("""() => {
          const slider=control('comp-volume')
          slider.value='55';slider.dispatchEvent(new Event('input',{bubbles:true}))
          applySaved(acks.at(-1)[0])
          const ok=slider.value==='55'
          slider.dispatchEvent(new Event('change',{bubbles:true}))
          return ok
        }"""),'save acknowledgement preserves drag before release')
        p.locator('#lv-comp-volume').press('End')
        p.locator('#lv-comp-volume').fill('30')
        if FX:
            p.evaluate('window.savedCtx=window.AudioContext;window.AudioContext=window.webkitAudioContext=undefined')
            click('comp-approval')
            toast('未能播放')
            p.evaluate('() => {window.AudioContext=window.savedCtx}')
        for voice,k in ([('ja','complete'),('ja','approval')] if FX else [(v,k) for v in ['en','zh','ja'] for k in ('complete','approval')]):
            if not FX:
                click('voice-'+voice)
                proof(spin(p,lambda:obj(prefs).get('voice')==voice),'selected '+voice)
                p.wait_for_timeout(320)
            p.evaluate('audioEvents.length=0;chimes.length=0')
            click('comp-'+k)
            toast('审批' if k=='approval' else '后台任务已完成')
            if FX:
                p.wait_for_function('chimes.length===3')
                proof(p.evaluate('audioEvents.length===0'),'FX chime only '+k)
                p.wait_for_timeout(850)
            else:
                p.wait_for_function('audioEvents.some(i=>i.started)')
                p.wait_for_function('audioEvents.some(i=>i.ended)')
                proof(p.evaluate('chimes.length===0'),'voice played '+voice+' '+k)
        click('comp-options')
        click('whisper-options')
        shots('whispers')
        click('whisper-try')
        lines=[]
        for i in range(8):
            if i: click('whisper-next')
            line=p.locator('.whisper-sample span').first.inner_text()
            lines.append(line)
            if not FX:p.wait_for_timeout(130)
        proof(len(set(lines))==8 and all(lines),'eight caption previews')
        if FX: proof(p.evaluate('audioEvents.length===0') and p.locator('#lv-whisper-volume').count()==0,'FX no whisper audio')
        click('whisper-print')
        p.locator('.rl09-whisper').wait_for()
        snap(p,'caption')
        p.keyboard.press('Alt+Shift+d')
        click('agy-tab-appearance')
        shots('appearance')
        with p.expect_file_chooser() as pick:click('import')
        pick.value.set_files(PREFIX/'export.png')
        proof(spin(p,lambda:obj(prefs).get('custom')==True),'import actual Studio PNG')
        proof(sha(data/'wallpaper.png')==result['studio']['sha256'],'PNG exact')
        click('restore')
        proof(spin(p,lambda:obj(prefs).get('custom')==False),'restore built-in wallpaper')
        click('agy-tab-workspace')
        click('quota')
        proof(spin(p,lambda:obj(prefs).get('quota')==True),'enable optional quota')
        p.wait_for_timeout(600)
        result['usage']=p.locator('#lv-usage').inner_text()
        proof('未安装额度组件' in result['usage'] and '%' not in result['usage'],'optional CLI absent, no false balance')
        shots('quota')
        click('quota')
        p.reload()
        p.wait_for_function('!!menu()')
        p.keyboard.press('Alt+Shift+d')
        click('agy-tab-alerts')
        proof(checked('ext-comp') and checked('ext-comp-sound'),'settings persisted after reload')
        proof(not errors,'no page exceptions')
        result['complete']=True
    finally:
        if not result.get('complete'):
            print('ERROR',errors,obj(state).get('phase'),p.evaluate("menu()?.querySelector('#lv-settings')?.innerText?.slice(0,500)"),flush=True)
            snap(p,'error')
        p.close()
        b.close()
        try:worker.wait(timeout=5)
        except subprocess.TimeoutExpired:worker.terminate();worker.wait(timeout=3)
        print(worker.stderr.read().decode('utf8','replace')[:500],flush=True)
try:
    with sync_playwright() as pw:
        with pw.chromium.launch_persistent_context(user_data_dir=edge,channel='msedge',args=flags+['--remote-debugging-port=0'],headless=True,offline=True,accept_downloads=True,locale='zh-CN',viewport=dict(width=1920,height=1080),device_scale_factor=1.5,service_workers='block',reduced_motion='reduce') as b:
            checkPages(b)
            run(b)
finally:
    result['end']=stamp()
    saved(result)
    if result.get('complete') and work.name.startswith('dew-edge-') and work.parent==Path(tempfile.gettempdir()).resolve():
        shutil.rmtree(work,ignore_errors=True)
