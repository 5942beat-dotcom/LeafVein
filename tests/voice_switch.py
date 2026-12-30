"""Offline test of built voice and FX packages with source MP3s (no desktop app).
python -B tests/voice_switch.py VOICE_DIR PACKS_DIR FX_ZIP_OR_DIR LOG_DIR
"""
from datetime import datetime
from hashlib import sha256
import json
import re
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from playwright.sync_api import sync_playwright
from appearance import PAGE
import navigation as nav

LINES = dict(walk='散步', water='喝水', care='休息', candy='糖果', rest='歇脚',
             umbrella='撑伞', pause='烦恼', **{'break':'放松'})
JA = {
    'walk':dict(first='别太拼啦。',second='一起出去散散步吧。',cue=2900),
    'water':dict(first='平时也要记得多喝水哦。'),
    'care':dict(first='欸，最近有好好休息吗？'),
    'candy':dict(first='要来颗糖吗？'),
    'rest':dict(first='要是走累了，',second='就坐下来歇一歇吧。',cue=2210),
    'umbrella':dict(first='辛苦啦。',second='要我帮你撑伞吗？',cue=1580),
    'pause':dict(first='要是有烦心事，',second='先放一放吧。',cue=2250),
    'break':dict(first='好好休息哦。')
}
# Capture the exact bytes consumed by the native HTMLAudioElement. The probe
# neither synthesizes a media event nor replaces play(), pause() or decode().
PROBE = """
const make=URL.createObjectURL.bind(URL), revoke=URL.revokeObjectURL.bind(URL);
const blobs=new Map(), Native=window.Audio, AC=window.AudioContext;
window.audit={sounds:[],contexts:0,active:()=>blobs.size};
URL.createObjectURL=b=>{
  const u=make(b);
  if(b.type==='audio/mpeg')blobs.set(u,b);
  return u;
};
URL.revokeObjectURL=u=>{blobs.delete(u);revoke(u)};
window.AudioContext=class extends AC{constructor(...args){super(...args);audit.contexts++}};
window.Audio=class extends Native{
 constructor(url){
   super(url);
   const entry={url,element:this,hash:'',played:false,error:false};
   audit.sounds.push(entry);
   blobs.get(url).arrayBuffer().then(b=>crypto.subtle.digest('SHA-256',b)).then(h=>{
     entry.hash=Array.from(new Uint8Array(h),x=>x.toString(16).padStart(2,'0')).join('')
   });
   this.addEventListener('playing',()=>{
     entry.played=true;entry.duration=this.duration;entry.volume=this.volume
   });
   this.addEventListener('error',()=>entry.error=true);
 }
};
"""

def run(p, fixture, voice, fx, packs, report):
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)[:160]))
    p.on('request',lambda r:errors.append('network') if r.url.startswith(('http:','https:','ws:','wss:')) else None)
    p.context.set_offline(True)
    p.add_init_script(PROBE)
    p.set_default_timeout(4800)
    p.clock.install(time=1798099200)
    nav.install(p, fixture, voice)
    p.clock.pause_at(1798099215)
    captions={'ja':JA, **{lang:json.loads((packs/lang/'cues.json').read_text(encoding='utf8')) for lang in ('zh','en')}}
    blobs={sha256((packs/lang/(name+'.mp3')).read_bytes()).hexdigest():(lang,name)
           for lang in captions for name in LINES}
    assert len(blobs)==24
    def ui(name):return p.locator('#lv-'+name)
    def click(name):
        ui(name).evaluate('e=>e.click()')
        p.clock.run_for(50)
    def set_volume(volume):
        ui('whisper-volume').evaluate("""(el,n)=>{el.value=n;
            el.dispatchEvent(new Event('input'));el.dispatchEvent(new Event('change'))}""",volume)
    def open_alerts():
        click('trigger')
        click('tab-alerts')
        assert ui('panel-alerts').is_visible() and ui('voice-ja').is_visible()
    def get(k):return p.evaluate("k=>localStorage.getItem('leafvein.'+k+'.v1')",k)
    def count():return p.evaluate('audit.sounds.length')
    def state():return [get(k) for k in ('startup','whispers','whispers.captions')]
    def selected(lang):
        assert [x for x in captions if ui('voice-'+x).get_attribute('aria-pressed')=='true']==[lang]
    def clean():
        assert p.evaluate("""audit.active()===0 && audit.contexts===0 &&
            audit.sounds.every(e=>!e.error&&e.element.paused&&!e.element.hasAttribute('src'))""")
        assert not errors and not p.evaluate('renderErrors'),errors
    def played(before):
        for _ in range(80):
            row=p.evaluate("""i=>{const e=audit.sounds[i];if(e?.played&&e.hash)
                return {hash:e.hash,duration:e.duration,volume:e.volume,error:e.error}}""", before)
            if row:break
            p.wait_for_timeout(25)
        assert row and count()==before+1 and row['duration']>0 and not row['error'],(before,row)
        return row
    def listen(lang, expected, event, before):
        row=played(before)
        assert row['volume']==.27,(event,lang,expected,row)
        language,name=blobs[row['hash']]
        assert language==lang and (expected is None or name==expected),(event,lang,expected,language,name)
        assert p.evaluate('audit.active()===1 && audit.contexts===0')
        cue=captions[language][name]
        if event=='preview':
            assert LINES[name] in ui('whisper-print').text_content()
            assert sample.is_visible() and sample.text_content()==cue['first']+cue.get('second','')
        else:
            assert note.is_visible() and note.locator('span').all_text_contents()==[cue['first'],cue.get('second','')]
        report['plays'].append(dict(event=event,language=language,line=name,**row))
        return name
    def stop():
        click('whisper-try')
        clean()
    def switch(lang):
        old=state()
        clicks=count()
        click('voice-'+lang)
        selected(lang)
        assert get('voice')==lang and old==state() and count()==clicks
        assert sample.is_hidden() and note.is_hidden()
        clean()
    def close():
        p.evaluate('window.__CODEX_DREAM_SKIN_STATE__.cleanup()')
        clean()
    def press_try(lang, name, first):
        n=count()
        click('whisper-try' if first else 'whisper-next')
        listen(lang,name,'preview',n)
    sample=p.locator('.whisper-sample span[role=status]')
    note=p.locator('.rl09-whisper')
    clock=p.locator('.rl09-clock')
    open_alerts()
    selected('ja')
    assert get('voice') is None and not ui('whispers').is_checked()
    click('whispers')
    if not ui('show-timer').is_checked():click('show-timer')
    click('whisper-30')
    set_volume(27)
    baseline=state()
    assert json.loads(baseline[1])==dict(enabled=True,minutes=30,timer=True,volume=27)
    assert not json.loads(baseline[0])['sound']
    # Changing languages while a sample is playing must release that audio,
    # preserve the clock and keep the current line ready for another preview.
    p.clock.fast_forward(65000)
    assert '01:05' in clock.inner_text()
    for i,name in enumerate(LINES):
        for j,lang in enumerate(('ja','zh','en')):
            if i or j:switch(lang)
            if i and not j:
                # Replaying after a switch returns to the previous line.
                press_try(lang,list(LINES)[i-1],True)
            press_try(lang,name,not i or j!=0)
            assert baseline==state()
    stop()
    assert len({r['hash'] for r in report['plays']})==24
    assert '01:' in clock.inner_text() and '28:' in clock.inner_text(),clock.inner_text()
    report['clockAfterSwitch']=clock.inner_text()
    print('PASS 24 distinct decoded MP3 blobs and captions, switch during playback, replay, preferences and timer',flush=True)
    close()
    p.reload()
    p.evaluate(voice)
    p.clock.run_for(300)
    open_alerts()
    selected('en')
    assert baseline==state() and ui('whispers').is_checked()
    click('whisper-options')
    assert ui('whisper-volume').input_value()=='27'
    for lang in ('en','zh','ja'):
        if lang!='en':switch(lang)
        n=count()
        click('whisper-print')
        listen(lang,'walk','on-screen',n)
        second=note.locator('span').nth(1)
        assert not second.is_visible()
        p.clock.fast_forward(captions[lang]['walk']['cue'])
        assert second.is_visible(),lang
        open_alerts()
        clean()
        click('whisper-options')
    print('PASS reloaded language, three on-screen voice/caption pairs and second lines',flush=True)
    for lang in ('zh','en'):
        switch(lang)
        click('done')
        n=count()
        for minute in range(30):
            p.mouse.click(770,170)
            p.clock.fast_forward(60000)
            if minute<29:assert count()==n and note.is_hidden(),(lang,minute)
        listen(lang,None,'scheduled',n)
        open_alerts()
        clean()
    assert state()==baseline
    print('PASS automatic foreground reminders in zh and en with preserved preference',flush=True)
    close()
    p.evaluate(fx)
    p.clock.run_for(350)
    click('trigger')
    assert not p.locator('[id^=lv-voice-]').count() and not ui('whisper-volume').count()
    assert not ui('whispers').is_checked() and not ui('show-timer').is_checked()
    n=count()
    click('whispers')
    click('whisper-45')
    for i,name in enumerate(LINES):
        click('whisper-try' if not i else 'whisper-next')
        assert sample.text_content()==JA[name]['first']+JA[name].get('second','')
        assert '仅字幕' in p.locator('.whisper-result').text_content()
    assert count()==n and get('voice')=='en' and get('whispers')==baseline[1]
    assert json.loads(get('whispers.captions'))['minutes']==45
    close()
    p.evaluate(voice)
    p.clock.run_for(350)
    open_alerts()
    selected('en')
    press_try('en','walk',True)
    close()
    print('PASS eight FX captions without human voice or AudioContext, return to en and cleanup',flush=True)

    def open_scenes(payload):
        p.reload()
        p.evaluate(payload)
        p.clock.run_for(350)
        open_alerts()
        click('voice-ja')
        click('voice-details')
    open_scenes(voice)
    egg=p.locator('.voice-egg')
    public,has_local=re.subn(r',"portraitJa":\[[^]]*\]','',voice,count=1)
    assert egg.is_visible()
    if has_local:
        assert '使用日配' in egg.inner_text()
    else:
        assert '字幕' in egg.inner_text() and '日配' not in egg.inner_text()
    click('voice-approval-en')
    click('interaction-settings')
    click('completion-alert')
    click('completion-background')
    assert ui('completion-alert').is_checked() and not ui('completion-background').is_checked()
    click('whisper-options')
    n=count()
    click('whisper-print')
    listen('ja','walk','on-screen',n)
    # The automatic approval must release the window sample synchronously.
    assert p.evaluate("""()=>{
        const previous=audit.sounds.at(-1).element;
        if(previous.paused||document.hidden||!document.hasFocus())return false;
        window.dispatchEvent(new MessageEvent('message',{
            origin:location.origin,source:window,data:{type:'mcp-request',hostId:'local',request:{
                method:'item/commandExecution/requestApproval',id:'preview-approval',
                params:{threadId:'voice-test',turnId:'turn-1'}}}
        }));
        return previous.paused&&!previous.hasAttribute('src')&&audit.active()===1;
    }""")
    assert note.is_hidden() and ui('whisper-retry').is_hidden()
    approval=played(n+1)
    approval_file=Path(report['voice'])/'audio/completion/en/approval-01.mp3'
    assert approval['hash']==sha256(approval_file.read_bytes()).hexdigest()
    assert p.evaluate('audit.active()===1 && audit.contexts===0')
    report['approval']=approval
    for _ in range(200):
        if not p.evaluate('audit.active()'):break
        p.wait_for_timeout(50)
    p.clock.fast_forward(12000)
    assert count()==n+2 and note.is_hidden()
    clean()
    print('PASS foreground English approval stops Japanese window preview without replay',flush=True)

    open_alerts()
    click('whisper-options')
    set_volume(0)
    click('voice-details')
    status=p.locator('.voice-list .sample-status[role=status]')
    muted=state()
    n=count()
    for scene,lang in [('rest','ja'),('portrait','en')]:
        if scene=='portrait':
            click('voice-portrait-en')
            assert '字幕' in egg.inner_text()
        button='voice-'+scene+'-try'
        click(button)
        cue=captions[lang]['walk']
        assert ui('voice-controls').is_hidden() and sample.is_hidden()
        assert status.is_visible() and '字幕' in status.inner_text()
        assert cue['first']+cue.get('second','') in status.inner_text()
        assert status.evaluate('''el=>{
            const box=el.getBoundingClientRect(),view=el.closest('.content').getBoundingClientRect();
            return box.top>=view.top-1&&box.bottom<=view.bottom+1&&el.scrollWidth<=el.clientWidth;
        }''')
        assert count()==n and state()==muted
        clean()
        click(button)
        assert status.is_hidden() and not status.text_content()
    click('voice-portrait-follow')
    close()
    if has_local:
        # Exercise the public build without the optional ten recordings as well.
        open_scenes(public)
        assert egg.is_visible() and '字幕' in egg.inner_text() and '日配' not in egg.inner_text()
        click('voice-portrait-en')
        assert '字幕' in egg.inner_text() and '日配' not in egg.inner_text()
        close()
    print('PASS complete muted scene captions without audio and resource-aware portrait reply hint',flush=True)

if __name__=='__main__':
    base,packs,fx,logs=[Path(arg).resolve() for arg in sys.argv[1:]]
    logs.mkdir(exist_ok=True,parents=True)
    report={'start':datetime.now().astimezone().isoformat(),'plays':[],
            'voice':str(base),'fx':str(fx),'packs':str(packs)}
    with TemporaryDirectory(dir=logs) as folder, sync_playwright() as pw:
        tmp=Path(folder)
        if fx.is_file():
            with ZipFile(fx) as z:
                for entry in z.infolist():
                    parts=Path(entry.filename).parts
                    assert parts[0]==fx.stem and '..' not in parts
                    if len(parts)>1 and parts[1] in ('studio','engine','themes'):
                        z.extract(entry,tmp)
            fx=tmp/fx.stem
        def payload(root, key):
            report[key+'RendererSHA256']=sha256((root/'engine/assets/renderer-inject.js').read_bytes()).hexdigest()
            return nav.load(root,tmp,False)
        fixture=tmp/'desktop.html'
        fixture.write_text(PAGE,encoding='utf8')
        browser=pw.chromium.launch(headless=True,args=['--mute-audio'])
        try:
            report['chromium']=browser.version
            page=browser.new_page(viewport=dict(width=2195,height=1187),reduced_motion='reduce')
            run(page,fixture,payload(base,'voice'),payload(fx,'fx'),packs,report)
            report['success']=True
        finally:
            browser.close()
            report['end']=datetime.now().astimezone().isoformat()
            (logs/'switch.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
