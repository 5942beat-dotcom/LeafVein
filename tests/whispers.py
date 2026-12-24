"""Exercise reminders in a local fixture. Usage: python tests/whispers.py <JP pack> [screenshots]"""
from pathlib import Path
from tempfile import TemporaryDirectory
import sys
from playwright.sync_api import sync_playwright
from appearance import PAGE
import navigation as nav

KEY = 'leafvein.whispers.v1'
# Chromium still decodes and plays the real files. Count playbacks and URL cleanup
# in the fixture only. No captured input or desktop connection is needed.
PROBE = """window.startEvents=[];window.endEvents=[];window.bad=[];window.liveClips=new Set();
const Native=window.Audio,release=URL.revokeObjectURL.bind(URL);
URL.revokeObjectURL=url=>{liveClips.delete(url);release(url)};
window.Audio=class extends Native{
  constructor(src){
    super(src);liveClips.add(src);
    this.addEventListener('playing',()=>startEvents.push([this.volume,this.duration]));
    this.addEventListener('error',()=>bad.push('decode'));
    this.addEventListener('ended',()=>endEvents.push(this.currentTime));
  }
};"""

def exercise(page, fixture, payload, shots):
    p=page
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)[:200]))
    p.on('request',lambda r:errors.append('network') if r.url.startswith(('http:','https:','ws:','wss:')) else None)
    p.set_default_timeout(3900)
    p.context.set_offline(True)
    p.add_init_script(PROBE)
    p.clock.install(time=1798099200)
    nav.install(p,fixture,payload)
    p.clock.pause_at(1798099215)
    tick=p.clock.fast_forward
    def ui(name):
        return p.locator('#lv-'+name)
    def click(name):
        ui(name).evaluate('el=>el.click()')
        p.clock.run_for(100)
    def prefs():
        return p.evaluate('JSON.parse(localStorage.getItem("'+KEY+'"))')
    def level(n):
        ui('whisper-volume').evaluate("""(el,n)=>{
          el.value=n;el.dispatchEvent(new Event('input'));el.dispatchEvent(new Event('change'))
        }""",n)
    def active(minutes):
        for _ in range(minutes):
            p.mouse.click(770,170)
            tick(60000)
    note=p.locator('.rl09-whisper')
    def check(on=False):
        assert note.is_visible()==on, (on,note.evaluate('e=>e.outerHTML'),p.evaluate('startEvents'))
    def still(name):
        if not shots:return
        shots.mkdir(parents=True,exist_ok=True)
        if 'menu' in name:
            box=p.locator('#lv-settings .dock').bounding_box()
            clip=dict(x=box['x']-6,y=box['y']-6,width=box['width']+12,height=box['height']+12)
        else:
            clip=p.evaluate("""()=>{
                const root=carrier(),box=root.getBoundingClientRect(),css=getComputedStyle(root,'::after');
                const w=parseFloat(css.width),h=parseFloat(css.height);
                return {x:box.right-parseFloat(css.right)-w-8,y:box.top+parseFloat(css.top)-h/2-7,
                  width:w+16,height:h+14}
            }""")
        p.screenshot(path=shots/(name+'.png'),clip=clip,animations='disabled')
    check()
    click('trigger')
    still('menu-collapsed')
    assert ui('whispers').count()==1
    if not ui('whispers').is_checked():
        assert not p.locator('.rl09-clock').count()
        click('whispers')
        if not ui('show-timer').is_checked():click('show-timer')
    else:click('whisper-options')
    assert ui('whisper-50').get_attribute('aria-pressed')=='true'
    assert ui('whisper-volume').input_value()=='35'
    still('menu-light')
    p.evaluate("document.documentElement.dataset.theme='dark'")
    p.wait_for_timeout(85);p.clock.run_for(450)
    still('menu-dark')
    p.evaluate("document.documentElement.dataset.theme='light'")
    p.wait_for_timeout(85);p.clock.run_for(300)
    clock=p.locator('.rl09-clock')
    assert ui('show-timer').is_checked() and clock.is_visible()
    tick(1250)
    assert '下次提醒' in clock.inner_text()
    click('show-timer')
    assert not clock.count() and ui('whispers').is_checked()
    click('show-timer')
    click('whisper-30')
    assert prefs()==dict(minutes=30,enabled=True,volume=35,timer=True)
    # Tests run headless. The OS volume is never touched.
    p.mouse.click(40,100)
    if not ui('settings').is_visible():click('trigger')
    if not ui('whisper-controls').is_visible():click('whisper-options')
    click('whisper-try')
    p.wait_for_timeout(600)
    assert p.evaluate('startEvents.length===1 && startEvents[0][0]===.35'),p.evaluate('startEvents')
    assert '散步' in p.locator('.whisper-sample').inner_text()
    still('menu-preview')
    click('whisper-next')
    assert '水' in p.locator('.whisper-sample').inner_text()
    assert p.evaluate('liveClips.size===1')
    click('whisper-try')
    assert p.evaluate('liveClips.size===0')
    click('whisper-print')
    assert not ui('settings').is_visible()
    check(True)
    assert '水' in note.text_content()  # replays the last preview even after Stop
    p.evaluate("window.dispatchEvent(new Event('blur'))")
    check()
    assert p.evaluate('liveClips.size===0')
    # An idle desktop must not count 30 minutes or fire a reminder on return.
    p.mouse.click(770,170)
    tick(3600000)
    check()
    active(12)
    p.evaluate("select(1)")
    p.clock.run_for(240)
    active(17)
    check()
    # The actual deadline lands while typing; the whole clip waits for a pause.
    p.mouse.click(770,170);tick(58400)
    p.keyboard.press('a');tick(1750)
    check()
    n=p.evaluate('startEvents.length')
    tick(1500);p.wait_for_timeout(650)
    check(True)
    assert p.evaluate('startEvents.length')==n+1,p.evaluate('startEvents')
    assert p.evaluate('liveClips.size===1')
    seen=[note.text_content()]
    assert note.evaluate("n=>n.getBoundingClientRect().left>current().querySelector('article').getBoundingClientRect().right")
    p.evaluate("current().style.setProperty('--preview','840px')")
    p.wait_for_timeout(75);p.clock.run_for(250)
    # A preview pane removes the portrait but keeps the voice and the clock.
    check(True)
    assert note.get_attribute('data-compact') is not None
    assert note.evaluate("n=>n.getBoundingClientRect().right<=current().querySelector('.preview').getBoundingClientRect().left")
    assert p.evaluate('liveClips.size===1')
    tick(11000);check()
    assert p.evaluate('liveClips.size===0')
    active(1);check()
    p.evaluate("current().style.removeProperty('--preview')")
    p.wait_for_timeout(80);p.clock.run_for(220)
    click('trigger')
    click('focus');click('done')
    active(35);check()
    click('trigger');click('focus')
    click('whisper-options')
    level(0)
    assert prefs()['volume']==0
    click('done')
    # First auto-play above + seven muted lines complete the deck. Then the next one.
    # A muted reminder must not even create an Audio object.
    n=p.evaluate('startEvents.length')
    for i in range(8):
        active(30);p.clock.run_for(400)
        check(True)
        assert p.evaluate('liveClips.size===0')
        tick(3050)
        seen.append(note.text_content())
        if i==0 or '散步' in seen[-1]:
            still('portrait-light')
            p.evaluate("document.documentElement.dataset.theme='dark'")
            p.wait_for_timeout(100);p.clock.run_for(460)
            still('portrait-dark')
            p.evaluate("document.documentElement.dataset.theme='light'")
            p.wait_for_timeout(85);p.clock.run_for(300)
        tick(7500);check()
    assert len(set(seen[:8]))==8 and seen[7]!=seen[8],seen
    assert p.evaluate('startEvents.length')==n
    click('trigger')
    click('whisper-options')
    level(27);click('whisper-90')
    click('whispers')
    assert not ui('whisper-controls').is_visible()
    click('done')
    active(91);check()
    assert prefs()==dict(enabled=False,minutes=90,volume=27,timer=True)
    assert clock.is_visible() and '提醒已关' in clock.inner_text()
    p.evaluate('window.__CODEX_DREAM_SKIN_STATE__.cleanup()')
    assert not note.count()
    assert not errors and not p.evaluate('bad') and not p.evaluate('renderErrors'),errors
    # Reloaded menu and other windows use the stored preference. Activating a
    # preview must never turn on reminders or change the startup sound.
    p.reload()
    p.evaluate(payload)
    p.clock.run_for(450)
    click('trigger')
    assert not ui('whispers').is_checked()
    click('whisper-options')
    assert ui('whisper-volume').input_value()=='27'
    assert ui('whisper-90').get_attribute('aria-pressed')=='true'
    p.evaluate("""() => {
       HTMLMediaElement.prototype.play=()=>Promise.reject(new DOMException('blocked','NotAllowedError'));
    }""")
    click('whisper-try')
    assert '未能播放' in p.locator('.whisper-sample').inner_text()
    click('whisper-print')
    check(True)
    tick(3300)
    assert '散步' in note.inner_text()
    assert ui('whisper-retry').is_visible()
    tick(7600);check()
    assert prefs()['enabled'] is False and p.evaluate('liveClips.size===0')
    # Simulate a real client storage event and restricted profile.
    p.evaluate("""key=>{
      localStorage.setItem(key,JSON.stringify({enabled:true,volume:0,minutes:45}));
      window.dispatchEvent(new StorageEvent('storage',{key}));
    }""",KEY)
    active(44);check()
    p.mouse.click(770,170);tick(59000)
    p.evaluate("window.dispatchEvent(new Event('blur'))")
    tick(3000);check()
    p.mouse.click(770,170);tick(1150);check(True)
    click('trigger');check()
    click('whisper-options')
    assert ui('whisper-45').get_attribute('aria-pressed')=='true'
    p.evaluate("""()=>{Storage.prototype.setItem=()=>{throw new Error('full')}}""")
    click('whispers')
    assert '仅本次生效' in p.locator('#lv-settings .saved').inner_text()
    p.evaluate("window.__CODEX_DREAM_SKIN_STATE__.cleanup()")
    assert p.evaluate('liveClips.size===0')
    assert not errors and not p.evaluate('bad') and not p.evaluate('renderErrors'),errors
    print('PASS real MP3 preview, replace, stop, scheduled voice, menu, interval, mute, typing, idle, focus, split, navigation, deck, saved preferences, playback denied, storage failure, cleanup')

    # Start the normal 50-minute preset with no previous window time.
    p.reload()
    p.evaluate("""key=>localStorage.setItem(key,JSON.stringify(
        {enabled:true,volume:35,minutes:50,timer:true}))""",KEY)
    p.evaluate(payload)
    p.clock.run_for(250)
    def clock_text():
        return clock.inner_text().split()
    def hide(value):
        p.evaluate("""hidden=>{
          Object.defineProperty(document,'hidden',{value:hidden,configurable:true});
          document.dispatchEvent(new Event('visibilitychange'));
        }""",value)
    tick(4000)
    assert clock_text()==['前台累计','00:04','下次提醒','49:56'],clock_text()
    hide(True)
    tick(87000)
    check()
    assert clock_text()==['前台累计','00:04','后台暂停','49:56'],clock_text()
    hide(False)
    tick(2000)
    assert clock_text()==['前台累计','00:06','下次提醒','49:54'],clock_text()
    p.evaluate(payload)
    p.clock.run_for(250)
    assert clock.count()==1 and '00:06' in clock_text()
    p.mouse.click(770,170)
    tick(180000)
    assert clock_text()==['前台累计','03:06','空闲暂停','46:54'],clock_text()
    tick(420000)
    assert clock_text()==['前台累计','03:06','空闲暂停','50:00'],clock_text()
    p.mouse.click(770,170)
    active(49)
    p.mouse.click(770,170)
    tick(59990)
    check()
    assert '00:01' in clock_text(),clock_text()
    hide(True)
    tick(5000)
    check()
    assert not p.evaluate('startEvents.length')
    hide(False)
    tick(9)
    check()
    tick(1)
    check(True)
    assert '50:00' in clock_text(),clock_text()
    p.wait_for_timeout(500)
    assert p.evaluate('startEvents.length===1 && startEvents[0][0]===.35')
    hide(True)
    check()
    assert not p.evaluate('liveClips.size')
    hide(False)
    tick(1600)
    check()
    # A due reminder waits for settings to close. The clock keeps running.
    active(49)
    click('trigger')
    tick(60000)
    check()
    assert '稍后提醒' in clock_text() and p.evaluate('startEvents.length===1')
    click('done')
    p.clock.run_for(1000)
    check(True)
    p.wait_for_timeout(500)
    assert p.evaluate('startEvents.length===2')
    click('trigger')
    check()
    click('whisper-options')
    # A device which never becomes ready must not swallow either caption.
    p.evaluate("""() => {
      window.playClip=HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play=()=>new Promise(()=>{});
    }""")
    click('whisper-print')
    tick(3250)
    check(True)
    assert '散步' in note.inner_text() and ui('whisper-retry').is_visible()
    assert '音频未就绪' in p.locator('.whisper-result').text_content()
    p.evaluate("() => {HTMLMediaElement.prototype.play=window.playClip}")
    click('whisper-retry')
    p.wait_for_timeout(450)
    assert p.evaluate('startEvents.length===3 && liveClips.size===1')
    assert ui('whisper-retry').is_hidden()
    p.evaluate('window.__CODEX_DREAM_SKIN_STATE__.cleanup()')
    assert not clock.count() and not p.evaluate('liveClips.size')
    assert not errors and not p.evaluate('bad') and not p.evaluate('renderErrors'),errors
    print('PASS foreground clock, idle reset, reapply, visibility at 50 minutes, settings deferral, stalled device and retry')

if __name__=='__main__':
    base=Path(sys.argv[1]).resolve()
    shots=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
    with TemporaryDirectory() as path, sync_playwright() as pw:
        tmp=Path(path)
        fixture=tmp/'desktop.html'
        fixture.write_text(PAGE,encoding='utf8')
        browser=pw.chromium.launch()
        try:
            p=browser.new_page(viewport=dict(width=2195,height=1187),device_scale_factor=1.5,reduced_motion='reduce')
            exercise(p,fixture,nav.load(base,tmp),shots)
        finally:
            browser.close()
