"""Run against the extracted desktop editions: python tests/editions.py <FX> <JP>."""
from pathlib import Path
from tempfile import TemporaryDirectory
import sys

from playwright.sync_api import sync_playwright
from appearance import PAGE
import navigation as nav

JP = 'leafvein.whispers.v1'
FX = 'leafvein.whispers.captions.v1'
LINES = ['散步', '喝水', '休息', '糖果', '歇脚', '撑伞', '烦恼', '放松']
PROBE = """
window.plays=[]; window.calls=0; window.failures=0;
const NativeAudio=window.Audio, Context=window.AudioContext;
window.Audio=class extends NativeAudio {
  constructor(src) {
    super(src); calls++;
    this.addEventListener('playing',()=>plays.push([this.duration,this.volume]));
    this.addEventListener('error',()=>failures++);
  }
};
window.AudioContext=class extends Context {
  constructor(...args) { super(...args); calls++; }
};
"""

def check(p, fixture, effects, japanese):
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)[:150]))
    p.on('request',lambda req: errors.append('network') if req.url.startswith(('https:','http:','ws:','wss:')) else None)
    p.context.set_offline(True)
    p.add_init_script(PROBE)
    p.set_default_timeout(4800)
    p.clock.install(time=1798099200)
    nav.install(p, fixture, effects)
    p.clock.pause_at(1798099215)
    tick=p.clock.fast_forward
    def ui(name):
        return p.locator('#lv-'+name)
    def click(name):
        ui(name).evaluate('el=>el.click()')
        p.clock.run_for(100)
    def saved(name):
        return p.evaluate('k=>JSON.parse(localStorage.getItem(k))',name)
    def swap(payload):
        p.evaluate('window.__CODEX_DREAM_SKIN_STATE__.cleanup()')
        p.evaluate(payload)
        p.clock.run_for(500)
        p.wait_for_timeout(150)
        click('trigger')
    def silent():
        assert not ui('whisper-volume').count()
        assert '预览' in ui('whisper-try').text_content()
        assert '窗内预览' in ui('whisper-print').text_content()
        assert ui('whisper-retry').is_hidden()
    note=p.locator('.rl09-whisper')
    clock=p.locator('.rl09-clock')
    click('trigger')
    silent()
    assert not ui('whispers').is_checked() and not ui('show-timer').is_checked()
    click('whisper-options')
    click('show-timer')
    tick(2000)
    assert clock.is_visible() and '提醒已关' in clock.inner_text()
    click('whispers')
    click('whisper-30')
    assert saved(FX)==dict(enabled=True,minutes=30,volume=0,timer=True)
    assert saved(JP) is None
    click('whisper-print')
    assert note.is_visible() and '别太拼啦' in note.inner_text()
    assert note.locator('span').nth(1).is_hidden()
    tick(3000)
    assert '一起出去散散步吧' in note.inner_text()
    tick(4000)
    assert not note.is_visible()
    for _ in range(30):
        p.mouse.click(770,170)
        tick(60000)
    assert note.is_visible() and '仅字幕' in p.locator('.whisper-result').text_content()
    tick(8000)
    assert p.evaluate('calls===0 && failures===0')
    assert '前台累计' in clock.inner_text()
    print('PASS captions, separate clock, 30-minute foreground schedule, no audio objects')
    # Opting into captions must not schedule speech after switching to Japanese.
    swap(japanese)
    assert not ui('whispers').is_checked() and not ui('show-timer').is_checked()
    assert ui('whisper-volume').input_value()=='35'
    assert '试听' in ui('whisper-try').text_content()
    for i,name in enumerate(LINES):
        click('whisper-try' if not i else 'whisper-next')
        assert name in ui('whisper-print').text_content()
        # Native media progresses in real time even with the page clock paused.
        for _ in range(40):
            if p.evaluate('n=>plays.length>=n',i+1): break
            p.wait_for_timeout(75)
        assert p.evaluate('plays.length')==i+1, name
        assert p.evaluate('plays.length===calls && failures===0 && plays.every(([d,v])=>d>0 && v===.35)')
    click('whisper-try')
    assert not ui('whispers').is_checked()
    click('whispers')
    click('whisper-90')
    expected=dict(enabled=True,timer=False,minutes=90,volume=35)
    assert saved(JP)==expected
    print('PASS all eight Japanese clips decoded, with independent opt-in and volume')
    # Even stale or edited local preferences cannot add an FX playback path.
    p.evaluate('k=>localStorage.setItem(k, JSON.stringify({...JSON.parse(localStorage.getItem(k)),volume:100}))',FX)
    swap(effects)
    silent()
    assert ui('whispers').is_checked() and ui('show-timer').is_checked()
    assert ui('whisper-30').get_attribute('aria-pressed')=='true'
    click('whisper-options')
    for i,name in enumerate(LINES):
        click('whisper-try' if not i else 'whisper-next')
        assert name in ui('whisper-print').text_content()
        assert '仅字幕' in p.locator('.whisper-result').text_content()
    click('whisper-try')
    click('whisper-45')
    assert saved(FX)['volume']==0 and saved(JP)==expected
    assert p.evaluate('calls===8 && failures===0')
    assert not saved('leafvein.startup.v1')['sound']
    p.evaluate('window.__CODEX_DREAM_SKIN_STATE__.cleanup()')
    assert not note.count() and not clock.count()
    assert not errors and not p.evaluate('renderErrors'),errors
    print('PASS all eight silent previews, isolated preferences and cleanup')

if __name__=='__main__':
    fx,jp=[Path(x).resolve() for x in sys.argv[1:]]
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        tmp=Path(folder)
        fixture=tmp/'desktop.html'
        fixture.write_text(PAGE,encoding='utf8')
        browser=pw.chromium.launch(args=['--mute-audio'])
        try:
            page=browser.new_page(viewport=dict(width=2195,height=1187),reduced_motion='reduce')
            check(page,fixture,nav.load(fx,tmp,False),nav.load(jp,tmp,False))
        finally:
            browser.close()
