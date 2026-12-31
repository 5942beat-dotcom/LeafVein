"""Offline, real pointer regression for the optional trilingual portrait ripple.

    python -B tests/portrait_ripple.py [--preview path.png]
No real portrait, speech, desktop application, or network resources are used.
"""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
VOICE = ROOT / 'editions' / 'Trilingual' / 'studio'
POINT = (1700, 395)
KEY = 'leafvein.portrait-ripple.v1'

# The exact (inert) portrait geometry of the desktop hit test; artwork is a
# neutral color field with no imported media or copyrighted visual reference.
PAGE = """<!doctype html><meta charset=utf-8>
<style>
body{margin:0;background:#fffefa;color:#272923;font:15px system-ui}
main{position:fixed;inset:0}
#fixture-print{position:fixed;inset:0;pointer-events:none}
#fixture-print::after{content:'';position:absolute;left:1536px;top:108px;width:369px;height:795px;
 background-image:linear-gradient(150deg,#eeeade,#d7e2c1);opacity:.8;visibility:visible;border:1px solid #a3b589}
#fixture-ui{position:fixed;inset:0;pointer-events:none}
</style><main data-ds-part=main><div id=native style="position:absolute;left:580px;top:200px">
 <textarea>unchanged draft</textarea></div></main><div id=fixture-print></div><div id=fixture-ui></div>
"""
SETUP = """css=>{
  const root=document.querySelector('#fixture-ui').attachShadow({mode:'open'});
  const sheet=document.createElement('style');sheet.textContent=css+
    ':host{pointer-events:none;--mono:monospace;--paper:#fffefa;--ink:#272923;--accent:#e9762a;--olive:#8ba72f;--line:#ddd;--muted:#666;--field:#eee}'+
    '#controls{position:absolute;pointer-events:auto;left:20px;top:30px;width:330px;background:white;padding:12px}'+
    '#controls .whispers{display:none}';
  root.append(sheet);
  const controls=document.createElement('section');controls.id='controls';root.append(controls);
  const el=(tag,parent,cls='',text='')=>{
    const e=document.createElement(tag);if(cls)e.className=cls;
    if(text)e.textContent=text;parent.append(e);return e;
  };
  const button=(parent,id,text)=>{const e=el('button',parent);e.id='lv-'+id;el('span',e,'',text);return e};
  const input=(id,text)=>{
    const label=el('label',controls,'',text),e=el('input',label);
    e.type='checkbox';e.id='lv-'+id;return e;
  };
  const voice=input('portrait-voice','点击立绘播放语音');
  const ripple=input('portrait-ripple','立绘水波反馈');
  const hint=el('div',controls);
  const menu=document.createElement('dialog');root.append(menu);
  window.fixture={root,voice,ripple,hint,blocked:false,suppressed:false,saves:0,motions:[],unwatch:[],audioStarts:0};
  window.ui=id=>root.getElementById('lv-'+id);
  window.ring=()=>root.querySelector('.rl09-portrait-ripple');
  window.note=()=>root.querySelector('.rl09-whisper');
  window.animateNative=Element.prototype.animate;
  Element.prototype.animate=function(...args){
    const a=animateNative.apply(this,args);
    if(this.classList.contains('rl09-portrait-ripple'))fixture.motions.push(a);
    return a;
  };
  window.Audio=class {
    constructor(){this.paused=true;this.ended=false}
    play(){fixture.audioStarts++;this.paused=false;this.onplaying?.();return Promise.resolve()}
    pause(){this.paused=true;this.onpause?.()}
    removeAttribute(){} load(){}
  };
  localStorage.setItem('leafvein.whispers.v1',JSON.stringify({enabled:false,timer:false,volume:0,minutes:50}));
  const watch=(target,type,handler,opts)=>{
    target.addEventListener(type,handler,opts);fixture.unwatch.push(()=>target.removeEventListener(type,handler,opts));
  };
  const print=document.querySelector('#fixture-print');
  const geo={left:0,top:0,w:1920,h:1080,scale:1,compact:false};
  const portrait={left:1536,top:108,width:368.64,height:794.88,opacity:.8,show:true};
  fixture.place=(show=true)=>fixture.whispers.place(geo,{...portrait,show});
  fixture.shift=()=>fixture.whispers.place(geo,{...portrait,left:portrait.left-65});
  fixture.whispers=leafWhispers({
    ui:{root,el,button,dialog:{open:false}},body:controls,menu,watch,syncSaved:()=>fixture.saves++,
    blocked:()=>fixture.blocked,suppressed:()=>fixture.suppressed,close:()=>{},print,
    voice:'ja',languages:{ja:'日配',zh:'中配',en:'英配'},portraitToggle:voice,rippleToggle:ripple,rippleHint:hint
  });
  fixture.place();
  fixture.whispers.anchor(0,0,260,false);
  fixture.dispose=()=>{fixture.whispers.suspend();for(const remove of fixture.unwatch)remove();root.host.remove()};
}"""

def install(page, fixture):
    page.goto(fixture.as_uri())
    source=(VOICE/'whispers.js').read_text('utf8')
    pack={"enabled":False,"languages":{
        lang:[{"name":"fixture","first":"离线字幕","mp3":"AA=="} for _ in range(8)] for lang in ["ja","zh","en"]
    }}
    assert source.count('null /* LEAFVEIN_SPEECH */')==1
    page.add_script_tag(content=source.replace('null /* LEAFVEIN_SPEECH */',json.dumps(pack)))
    css=(VOICE/'settings.css').read_text('utf8')
    page.evaluate(SETUP,css)


def count(page):
    return page.evaluate("fixture.motions.length")


def freeze(page):
    page.evaluate("()=>{const a=fixture.motions.at(-1);a.pause();a.currentTime=150}")


def tap(page):
    page.mouse.click(*POINT)


def exercise(page, preview):
    key = json.dumps(KEY)
    assert not page.locator('#lv-portrait-ripple').is_checked()
    assert page.evaluate(f'localStorage.getItem({key})') is None
    assert page.locator('#lv-portrait-voice').is_checked()
    tap(page)
    assert count(page)==0
    assert page.locator('.rl09-whisper').is_visible()
    assert page.locator('.rl09-whisper').inner_text().strip()=='离线字幕'
    page.locator('#lv-portrait-ripple').check()
    assert page.evaluate(f'localStorage.getItem({key})')=='true'
    baseline=page.evaluate("JSON.stringify(localStorage)")
    tap(page)
    page.wait_for_function("!!ring()")
    freeze(page)
    ring=page.evaluate("""()=>{const el=ring(),a=fixture.motions.at(-1),s=getComputedStyle(el);
      return [parseFloat(el.style.left),parseFloat(el.style.top),s.pointerEvents,el.getAttribute('aria-hidden'),
        s.borderTopColor,a.effect.getTiming().duration,rootCount(),a.effect.getKeyframes().map(f=>[f.transform,f.opacity])];
      function rootCount(){return fixture.root.querySelectorAll('.rl09-portrait-ripple').length}
    }""")
    assert ring[:7]==[1700,395,'none','true','rgb(139, 167, 47)',540,1],ring
    assert float(ring[7][0][1])>.9 and float(ring[7][-1][1])==0
    assert all(f[0].startswith('translate(') for f in ring[7])
    if preview:
        page.screenshot(path=str(preview),clip={"x":1580,"y":290,"width":260,"height":220})
    # Nothing on a different window surface should consume the tap or write settings.
    n=count(page)
    page.mouse.click(1590,175)
    page.mouse.click(*POINT,button='right')
    page.keyboard.down("Control");tap(page);page.keyboard.up("Control")
    page.evaluate("document.elementFromPoint(1700,395).click()")
    page.mouse.move(*POINT);page.mouse.down();page.mouse.move(1715,395);page.mouse.move(*POINT);page.mouse.up()
    assert count(page)==n
    # Native control covering the portrait must receive ordinary input.
    page.evaluate("""()=>{let b=document.createElement('button');b.id='cover';b.textContent='native';
      b.style='position:absolute;left:1660px;top:370px;width:100px;height:50px';b.onclick=()=>b.dataset.clicked='yes';
      document.querySelector('main').append(b)}""")
    tap(page)
    assert page.locator('#cover').get_attribute('data-clicked')=='yes' and count(page)==n
    page.locator('#cover').evaluate("b=>b.remove()")
    tap(page)
    freeze(page)
    assert count(page)==n+1
    assert page.evaluate("fixture.motions.at(-2).playState")=='idle'
    assert page.locator('.rl09-portrait-ripple').count()==1
    # Third tap still starts the existing easter egg, and no preference is written.
    assert '叫我' in page.locator('.rl09-whisper').inner_text()
    assert page.evaluate("JSON.stringify(localStorage)")==baseline
    assert page.evaluate("fixture.audioStarts")==0
    page.evaluate("fixture.motions.at(-1).finish()")
    page.wait_for_function("!ring()")
    assert page.locator('.rl09-whisper').is_visible()
    tap(page)
    n=count(page)
    page.wait_for_function('!ring()')  # Natural finish, not a forced cleanup.
    page.wait_for_timeout(700)
    assert count(page)==n and page.locator('.rl09-portrait-ripple').count()==0
    print("PASS isolated, real hit test; repeat tap replaces one ring, native controls unchanged, original easter egg remains")
    # Pause instead of playing hidden motion on preference/capability changes.
    tap(page);freeze(page)
    page.emulate_media(reduced_motion='reduce')
    page.wait_for_function("!ring() && ui('portrait-ripple').disabled")
    assert page.locator('#lv-portrait-ripple').is_checked()
    n=count(page);tap(page);assert count(page)==n
    assert page.locator('.rl09-whisper').is_visible()
    page.emulate_media(reduced_motion='no-preference')
    page.wait_for_function("!ui('portrait-ripple').disabled")
    tap(page);freeze(page)
    page.emulate_media(forced_colors='active')
    page.wait_for_function("!ring() && ui('portrait-ripple').disabled")
    page.emulate_media(forced_colors='none')
    page.wait_for_function("!ui('portrait-ripple').disabled")
    tap(page);freeze(page)
    page.evaluate("""()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'))}""")
    assert page.locator('.rl09-portrait-ripple').count()==0
    n=count(page);tap(page);assert count(page)==n
    page.evaluate("""()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}""")
    assert count(page)==n and page.locator('.rl09-portrait-ripple').count()==0
    for event,resume in [('blur','focus'),('pagehide','pageshow'),('resize','resize')]:
        tap(page);freeze(page)
        n=count(page)
        page.evaluate("event=>dispatchEvent(new Event(event))",event)
        assert page.locator('.rl09-portrait-ripple').count()==0
        page.evaluate("event=>dispatchEvent(new Event(event))",resume)
        assert count(page)==n and page.locator('.rl09-portrait-ripple').count()==0
    tap(page);freeze(page)
    page.evaluate("fixture.whispers.open()")
    assert page.locator('.rl09-portrait-ripple').count()==0
    page.evaluate("fixture.blocked=true")
    n=count(page);tap(page);assert count(page)==n
    page.evaluate("fixture.blocked=false;fixture.suppressed=true")
    tap(page);assert count(page)==n
    page.evaluate("fixture.suppressed=false")
    tap(page);freeze(page)
    page.evaluate("fixture.place()")
    assert page.locator('.rl09-portrait-ripple').count()==1
    page.evaluate("fixture.shift()")
    assert page.locator('.rl09-portrait-ripple').count()==0
    page.evaluate("fixture.place()")
    tap(page);freeze(page)
    page.evaluate("fixture.place(false)")
    assert page.locator('.rl09-portrait-ripple').count()==0
    n=count(page);tap(page);assert count(page)==n
    page.evaluate("fixture.place(true)")
    tap(page);freeze(page)
    page.locator('#lv-portrait-voice').uncheck()
    assert not page.evaluate("!!ring()") and page.locator('#lv-portrait-ripple').is_disabled()
    n=count(page);tap(page);assert count(page)==n
    assert page.locator('#lv-portrait-ripple').is_checked()
    page.locator('#lv-portrait-voice').check()
    tap(page);freeze(page)
    # Another window can disable the setting without restarting LeafVein.
    page.evaluate("""key=>{localStorage.setItem(key,'false');
      dispatchEvent(new StorageEvent('storage',{key,newValue:'false'}))}""",KEY)
    assert not page.evaluate("!!ring()") and not page.locator('#lv-portrait-ripple').is_checked()
    n=count(page);tap(page);assert count(page)==n
    page.locator('#lv-portrait-ripple').check()
    # Stubbed nonzero-volume playback: the first tap starts one ordinary line,
    # the second acknowledges the gesture but must not start any new audio.
    page.evaluate("""()=>{fixture.whispers.open();fixture.whispers.close();
      const slider=ui('whisper-volume');slider.value=30;slider.dispatchEvent(new Event('change'))}""")
    assert page.evaluate("fixture.audioStarts")==0
    tap(page);freeze(page)
    assert page.evaluate("fixture.audioStarts")==1
    tap(page);freeze(page)
    assert page.evaluate("fixture.audioStarts")==1
    tap(page);freeze(page)
    assert page.evaluate("fixture.audioStarts")==1 and '叫我' in page.locator('.rl09-whisper').inner_text()
    page.evaluate("fixture.dispose()")
    assert page.evaluate("fixture.motions.at(-1).playState")=='idle'
    assert not page.evaluate("document.querySelector('#fixture-ui')")
    print("PASS reduced motion, high contrast, hidden/background, dialogs, suppression, layout motion, setting persistence, mocked audio, storage and cleanup")


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--preview',type=Path)
    args=parser.parse_args()
    with TemporaryDirectory() as temp,sync_playwright() as pw:
        fixture=Path(temp)/'mock.html'
        fixture.write_text(PAGE,encoding='utf8')
        browser=pw.chromium.launch(channel='msedge',headless=True,args=['--mute-audio','--disable-background-networking'])
        with browser.new_context(viewport={'width':1920,'height':1080},offline=True,
                                 reduced_motion='no-preference',service_workers='block') as context:
            context.route('http*://**',lambda route:route.abort())
            page=context.new_page()
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            install(page,fixture)
            exercise(page,args.preview)
            assert not errors,errors
            install(page,fixture)
            assert page.locator('#lv-portrait-ripple').is_checked(),'opt-in did not persist'
            page.evaluate("""()=>{Element.prototype.animate=function(){
              if(this.classList.contains('rl09-portrait-ripple'))throw Error('No animation support');
              return animateNative.apply(this,arguments)}}""")
            tap(page)
            assert not page.locator('.rl09-portrait-ripple').count()
            assert page.locator('.rl09-whisper').inner_text().strip()=='离线字幕'
            assert not errors,errors
            print("PASS unavailable animation leaves the existing portrait interaction intact")
        browser.close()
