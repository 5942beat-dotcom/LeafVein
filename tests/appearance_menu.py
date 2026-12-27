"""Exercise the packaged LeafVein menu offline, including unattended solar switches.

python tests/appearance_menu.py [package-directory]
"""
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

from appearance import PAGE
import navigation as nav


PREF = 'leafvein.appearance.v1'
PREFS = "JSON.parse(localStorage.getItem('leafvein.appearance.v1'))"
CLEAN = 'window.__CODEX_DREAM_SKIN_STATE__.cleanup()'


def open_appearance(ui):
    ui('trigger').click()
    # Trilingual groups appearance controls on a separate tab.
    tab = ui('tab-appearance')
    if tab.count():
        tab.click()


def assert_tone(page, tone):
    page.wait_for_function("""tone=>{
        const root=document.documentElement;
        const host=document.querySelector('#leafvein-layout');
        return root.dataset.dreamShell===tone && host.hasAttribute('data-dark')===(tone==='dark')
          && host.shadowRoot.querySelector('.tone-status').textContent===(tone==='dark'?'当前深色':'当前浅色')
    }""", arg=tone)
    assert page.evaluate("getComputedStyle(document.body).backgroundColor") == (
        'rgb(24, 24, 24)' if tone == 'dark' else 'rgb(255, 255, 255)')


def manual_and_location(p, fixture, payload):
    p.clock.set_fixed_time('2026-12-24T12:00:00+08:00')
    nav.install(p, fixture, payload)
    ui = lambda name: p.locator('#lv-' + name)
    native = lambda: p.locator('html').get_attribute('data-theme')
    p.evaluate("window.firstPrint=carrier();window.originalStartup=localStorage['leafvein.startup.v1']")
    open_appearance(ui)
    assert ui('tone-light').get_attribute('aria-pressed') == 'true'
    assert native() == 'light' and p.evaluate(PREFS) is None
    ui('tone-dark').click()
    assert_tone(p, 'dark')
    assert native() == 'dark' and p.evaluate("getComputedStyle(document.documentElement).colorScheme") == 'dark'
    p.evaluate("document.documentElement.dataset.theme='light'")
    assert native() == 'dark'
    ui('tone-follow').click()
    assert_tone(p, 'light')
    assert native() == 'light'
    # Even a new native preference identical to the pinned value must be remembered.
    ui('tone-dark').click()
    p.evaluate("document.documentElement.dataset.theme='dark'")
    ui('tone-light').click()
    assert_tone(p, 'light')
    ui('tone-follow').click()
    assert_tone(p, 'dark')
    p.evaluate("delete document.documentElement.dataset.theme")
    assert_tone(p, 'light')
    ui('tone-dark').click()
    ui('tone-solar').click()
    original_box = ui('city').bounding_box()
    ui('city').fill('上海市')
    assert p.locator('.city-list button').count() == 1
    assert ui('city').bounding_box() == original_box
    ui('city').fill('福建省福州市')
    assert '福州' in p.locator('.city-list button').inner_text()
    ui('city').fill('无此城市')
    assert p.locator('.place-error:visible').count() == 1
    assert ui('city').bounding_box() == original_box
    p.keyboard.press('Escape')
    assert ui('settings').is_visible() and not ui('location').is_visible()
    assert p.evaluate(PREFS) == {'mode':'dark', 'place':None}
    ui('tone-solar').click()
    ui('city').fill('Fu Zhou')
    hits = p.locator('.city-list button')
    assert hits.count() == 2 and '福建' in hits.first.inner_text()
    ui('city').press('Enter')
    assert ui('location').is_visible() and p.evaluate(PREFS)['place'] is None
    hits.filter(has_text='福州').click()
    assert_tone(p, 'light')
    assert p.evaluate(PREFS) == {'mode':'solar', 'place':'福州'}
    assert '转为深色' in p.locator('.solar-note').inner_text()
    assert '日出' in p.locator('.skyline').inner_text()
    ui('tone-dark').click()
    ui('tone-solar').click()
    assert not ui('location').is_visible()
    assert_tone(p, 'light')
    assert p.evaluate("carrier()===firstPrint && localStorage['leafvein.startup.v1']===originalStartup")
    ui('location-change').click()
    ui('location-method').click()
    for lat, lon in [('', '0'), ('91', '0'), ('0', '-181')]:
        ui('latitude').fill(lat)
        ui('longitude').fill(lon)
        ui('location-apply').click()
        assert p.locator('.place-error:visible').count() == 1 and p.evaluate(PREFS)['place'] == '福州'
    ui('latitude').fill('69.649')
    ui('longitude').fill('18.96')
    ui('longitude').press('Enter')
    assert_tone(p, 'dark')
    assert p.evaluate(PREFS)['place'] == [69.65, 18.96]
    assert '全天无日出' in p.locator('.skyline').inner_text()
    p.keyboard.press('Escape')
    p.evaluate(CLEAN)
    assert native() is None
    nav.install(p, fixture, payload)
    assert_tone(p, 'dark')
    open_appearance(ui)
    ui('location-change').click()
    assert ui('latitude').input_value() == '69.65'
    ui('location-forget').click()
    assert_tone(p, 'light')
    assert p.evaluate(PREFS) == {'mode':'follow','place':None}
    assert native() is None
    # Width and keyboard behavior matter when a split viewer leaves a narrow lane.
    p.evaluate("""() => {
        document.querySelector('aside').style.display='none';
        current().style.left='0px';
    }""")
    for width in (360, 320, 290):
        p.set_viewport_size({'width':width,'height':520})
        ui('tone-solar').click()
        for method in ('picker', 'manual'):
            if method == 'manual':
                ui('location-method').click()
            assert p.locator('#lv-settings .content').evaluate('e=>e.scrollWidth<=e.clientWidth'), (width, method)
        p.keyboard.press('Escape')
        assert ui('settings').is_visible()
    p.keyboard.press('Escape')
    assert not ui('settings').is_visible()
    p.evaluate(CLEAN)


def clock_switches(p, fixture, payload):
    p.clock.install(time='2026-12-24T06:44:00+08:00')
    nav.install(p, fixture, payload)
    ui = lambda name: p.locator('#lv-' + name)
    open_appearance(ui)
    ui('tone-solar').click()
    ui('city').fill('福州市')
    ui('city').press('Enter')
    p.keyboard.press('Escape')
    assert not ui('settings').is_visible()
    assert_tone(p, 'dark')
    p.clock.pause_at('2026-12-24T06:45:00+08:00')
    def check(tone):
        actual=p.evaluate("""()=>[document.documentElement.dataset.dreamShell,
            document.documentElement.dataset.theme,document.querySelector('#leafvein-layout').hasAttribute('data-dark')]""")
        assert actual == [tone,tone,tone=='dark'], actual
    p.clock.fast_forward(100000)
    check('dark')
    p.clock.run_for(30000)
    check('light')
    p.clock.fast_forward((10*3600+29*60)*1000)
    check('light')
    p.clock.run_for(120000)
    check('dark')
    # OS resume or a clock correction may skip the scheduled instant.
    p.clock.set_system_time('2026-12-25T12:00:00+08:00')
    p.evaluate("window.dispatchEvent(new Event('pageshow'))")
    check('light')
    p.clock.set_system_time('2026-12-25T20:00:00+08:00')
    p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    check('dark')
    p.evaluate(CLEAN)
    p.clock.fast_forward(12*3600000)
    assert p.evaluate("!document.documentElement.hasAttribute('data-theme') && !document.querySelector('#leafvein-layout')")


def device_location(p, fixture, payload):
    # Only mock the final native dialog. The preferences, button gesture,
    # one-use ticket, result handling and schedule run in the real renderer.
    p.clock.set_fixed_time('2026-12-24T20:00:00+08:00')
    nav.install(p, fixture, payload)
    ui = lambda name: p.locator('#lv-' + name)
    p.evaluate("""() => {
        window.tickets=[];window.aborts=0;
        const b=window.__CODEX_DREAM_SKIN_STATE__.opening.location;
        window.__leafVeinOpeningReady=signal=>{
            if(signal==='location-cancel'){aborts++;return}
            if(signal!=='location')return;
            const ticket=b.take();
            if(!ticket||b.take()!==undefined)throw Error('one-use ticket expected');
            tickets.push(ticket);
            if(!b.finish(ticket.id,{status:'waiting'}))throw Error('picker closed');
        };
        window.answer=(result,index=tickets.length-1)=>b.finish(tickets[index].id,result);
    }""")
    open_appearance(ui)
    ui('tone-light').click()
    ui('tone-solar').click()
    assert p.evaluate('tickets.length') == 0
    device = ui('location-device')
    device.evaluate('button=>button.click()')
    assert p.evaluate('tickets.length') == 0
    for status in ('cancelled', 'denied', 'timeout', 'unavailable'):
        device.click()
        assert device.is_disabled()
        assert not p.evaluate("status=>answer({status})",status)
        assert device.is_enabled() and ui('location-feedback').inner_text()
        assert p.evaluate(PREFS)=={'mode':'light','place':None}
        assert_tone(p,'light')
    device.click()
    assert not p.evaluate("answer({status:'ok',lat10:901,lon10:1193})")
    assert p.evaluate(PREFS)['place'] is None
    device.click()
    p.keyboard.press('Escape')
    assert p.evaluate('aborts') == 1
    ui('tone-solar').click()
    device.click()
    assert not p.evaluate("answer({status:'ok',lat10:0,lon10:0},tickets.length-2)")
    assert p.evaluate("answer({status:'ok',lat10:261,lon10:1193,latitude:26.075302})")
    assert not p.evaluate("answer({status:'ok',lat10:0,lon10:0})")
    assert_tone(p,'dark')
    assert p.evaluate(PREFS) == {'mode':'solar','place':{'source':'device','lat10':261,'lon10':1193}}
    assert '福州附近' in p.locator('.skyline').inner_text()
    assert '日出' in p.locator('.skyline').inner_text() and '日落' in p.locator('.skyline').inner_text()
    assert '明天' in p.locator('.solar-note').inner_text()
    assert not ui('location').is_visible()
    ui('location-change').click()
    assert '重新定位' in device.inner_text()
    device.click()
    assert p.evaluate('tickets.at(-1).dark')
    ui('city').fill('重庆')
    ui('city').press('Enter')
    assert p.evaluate('aborts') == 2
    assert not p.evaluate("answer({status:'ok',lat10:260,lon10:1193})")
    assert p.evaluate(PREFS)['place']=='重庆'
    ui('location-change').click()
    device.click()
    assert p.evaluate("answer({status:'ok',lat10:0,lon10:-1221})")
    assert '定位地点' in p.locator('.skyline').inner_text()
    p.evaluate(CLEAN)
    nav.install(p,fixture,payload)
    open_appearance(ui)
    assert '定位地点' in p.locator('.skyline').inner_text()
    ui('location-change').click()
    ui('location-forget').click()
    assert p.evaluate(PREFS)=={'mode':'follow','place':None}
    ui('tone-solar').click()
    device.click()
    assert '位置' in ui('location-feedback').inner_text()
    assert p.evaluate(PREFS)['place'] is None
    p.evaluate(CLEAN)


def storage(p, fixture, payload):
    nav.install(p, fixture, payload)
    ui = lambda name: p.locator('#lv-' + name)
    open_appearance(ui)
    def external(value):
        p.evaluate("""([key,value])=>{
            if(value) localStorage.setItem(key,value);else localStorage.clear();
            window.dispatchEvent(new StorageEvent('storage',{key:value?key:null,newValue:value}));
        }""",[PREF, value])
    external('{"mode":"dark"}')
    assert_tone(p, 'dark')
    for invalid in ('{','{"mode":"solar","place":[999,1]}','{"mode":"solar","place":"unknown"}','{"mode":"__proto__"}',None):
        external(invalid)
        assert_tone(p, 'light')
        assert ui('tone-light').get_attribute('aria-pressed') == 'true'
    p.evaluate("()=>{Storage.prototype.setItem=function(){throw new Error('read only')}}")
    ui('tone-dark').click()
    assert_tone(p, 'dark')
    assert '无法保存' in p.locator('#lv-settings .saved').inner_text()
    # Cleanup in the same JS task as a native write, before any observers run.
    p.evaluate("document.documentElement.dataset.theme='light';"+CLEAN)
    assert p.locator('html').get_attribute('data-theme') == 'light'
    assert not p.locator('html').get_attribute('data-dream-appearance')


if __name__ == '__main__':
    base=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parents[1]
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        fixture=Path(temp)/'appearance-menu.html'
        fixture.write_text(PAGE, encoding='utf8')
        payload=nav.load(base,Path(temp))
        browser=pw.chromium.launch()
        for scenario in (manual_and_location, clock_switches, device_location, storage):
            page=browser.new_page(viewport={'width':1920,'height':1032}, color_scheme='light',
                                  timezone_id='Asia/Shanghai',reduced_motion='reduce')
            page.context.set_offline(True)
            page.set_default_timeout(4500)
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)[:200]))
            page.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
            scenario(page, fixture, payload)
            assert not errors, errors
            page.context.close()
            print('PASS',scenario.__name__)
        browser.close()
