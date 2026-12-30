"""Real packaged renderer on a local shell. No app, user account or quota API."""
from pathlib import Path
from tempfile import TemporaryDirectory
import sys

from playwright.sync_api import sync_playwright
import navigation as nav

HOME = """<style>
.home-test{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
.home-stack{display:flex;width:min(736px,100% - 24px);flex-direction:column;align-items:center;
  gap:24px;padding-bottom:9vh}
.home-stack [data-feature=game-source]{display:flex;align-items:end;max-width:100%;justify-content:center;font-size:28px}
.home-test .composer-surface-chrome{position:static;width:100%;height:136px;border-radius:26px;
  padding:17px 20px;box-shadow:0 5px 25px #35342409;color:#858580;font-size:17px}
.home-test .composer-surface-chrome [contenteditable]{height:72px;outline:none}
.home-test .composer-surface-chrome [contenteditable]:empty:before{content:'和 Codex 一起工作';opacity:.64}
.home-stack [data-testid=home-icon]{width:52px;height:52px;background:#ccc}
.home-stack .project{border:0;background:transparent;font:inherit;color:inherit;cursor:pointer;text-decoration:underline dotted}
[data-dream-shell=dark] .home-test{color:#f3f3ef}
[data-dream-shell=dark] .home-test .composer-surface-chrome{background:#282828;border-color:#474747}
</style>
<script>
function buildHome(target){
  target.querySelector('.lane').innerHTML=
    '<div role="main" class="home-test"><div class="group/home-composer-layout home-stack">'+
    '<div data-testid="home-icon" aria-hidden="true"></div>'+
    '<div class="heading-xl" data-feature="game-source"><span class="group/title">我们要构建什么？</span></div>'+
    '<div class="composer-surface-chrome"><div contenteditable="true"></div><div>＋</div></div></div></div>';
}
buildHome(pages[0]);
const title=()=>current().querySelector('[data-feature="game-source"]');
const nativeLabel=()=>title().querySelector('[class~="group/title"]');
const draft=()=>current().querySelector('[contenteditable=true]');
const skin=()=>window.__CODEX_DREAM_SKIN_STATE__;
const data=(five,week,offset=6000)=>{
 const at=Date.now(),reset=Math.floor(at/1000)+offset;
 skin().rl09Usage.paint({status:'ready',at,five:{remaining:five,reset},week:{remaining:week,reset:reset+85000}});
};
</script>"""

def exercise(p, fixture, payload, allow, out):
    errors = []
    p.set_default_timeout(3600)
    p.on("pageerror", lambda e: errors.append(str(e)[:250]))
    p.on("request", lambda r: errors.append("unexpected request") if r.url.startswith(("http:", "https:", "ws:", "wss:")) else None)
    p.context.set_offline(True)
    nav.install(p, fixture, payload)
    def js(expr):
        return p.evaluate("()=>{"+expr+"}")
    def get(name):
        return p.locator("#lv-"+name)
    def click(name):
        get(name).click()
    def shot(name, loc=None):
        if not out:
            return
        out.mkdir(exist_ok=True, parents=True)
        (loc or p).screenshot(path=out/(name+".png"))
    def tick():
        p.wait_for_timeout(200)
    def open_home():
        click("trigger")
        if get("tab-appearance").count():
            click("tab-appearance")
        click("greeting")
        assert get("greeting-editor").is_visible()
    def check():
        assert not errors and not js('return renderErrors'), (errors,js('return renderErrors'))
    heading=p.locator('.lv-home-line')
    dial=p.locator('.rl09-dial')
    gauge=p.locator('.rl09-usage')
    rail=p.locator('.lv-gauge-rail')
    rows=p.locator('.rl09-quota .rl09-number')
    assert heading.count()==1 and heading.is_visible()
    initial=heading.inner_text()
    assert initial and not p.locator('[data-testid=home-icon]').is_visible()
    assert js("return !localStorage.getItem('leafvein.greeting.v1')&&!localStorage.getItem('leafvein.gauge.v1')")
    check()
    def choose_menu():
        choices=p.get_by_role('group', name='额度样式', exact=True).and_(p.locator('.lv-gauge-choices'))
        assert choices.count()==1
        assert choices.locator('button svg[aria-hidden=true]').count()==3
        assert choices.locator('button').all_text_contents()==['分格环','连续环','原版条形']
        assert not choices.locator('svg text').count()
        before=js("return localStorage.getItem('leafvein.meters.v1')")
        flags=[get(key).is_checked() for key in ['show-quota','show-speed']]
        for style in ['bar','cells','dial']:
            b=get('gauge-'+style)
            if style=='cells':
                b.focus()
                p.keyboard.press('Space')
            else:
                b.click()
            assert b.get_attribute('aria-pressed')=='true'
            assert choices.locator('[aria-pressed=true]').count()==1
            assert js("return localStorage.getItem('leafvein.gauge.v1')")==style
            assert js("return localStorage.getItem('leafvein.meters.v1')")==before
            assert flags==[get(key).is_checked() for key in ['show-quota','show-speed']]
            if allow:
                assert gauge.get_attribute('data-gauge')==style
                assert rows.all_text_contents()==['70%','5%']
            else:
                assert not gauge.is_visible()
    if allow:
        js('data(72,43.5)');tick()
        assert rows.all_text_contents()==['72%','43.5%']
        assert gauge.get_attribute('data-gauge')=='cells' and dial.is_visible()
        assert not rail.is_visible()
        def hover_reading():
            target=dial if dial.is_visible() else p.locator('.rl09-quota .rl09-row').first
            rect=target.bounding_box()
            p.mouse.move(rect['x']+rect['width']/2,rect['y']+rect['height']/2)
            assert rail.is_visible()
            return rect
        assert dial.locator('.reading').text_content()=='72%'
        assert dial.locator('[mask]').count()==2
        shot('home-cells')
        stats=p.locator('.rl09-stats')
        shot('quota-idle',stats)
        pos=stats.bounding_box()
        px=pos['x']+pos['width']/2
        p.mouse.move(px,pos['y']+9)
        assert not rail.is_visible()
        old=hover_reading()
        assert old==dial.bounding_box()
        shot('quota-hover',stats)
        for value in ['dial','bar','cells']:
            hover_reading()
            target=get('rail-'+value).bounding_box()
            x=target['x']+target['width']/2
            gap=target['y']+target['height']+2
            p.mouse.move(x,gap)
            assert rail.is_visible()
            p.mouse.move(x,target['y']+target['height']/2)
            assert rail.is_visible()
            p.mouse.click(x,target['y']+target['height']/2);tick()
            assert gauge.get_attribute('data-gauge')==value
            assert dial.is_visible()==(value!='bar')
            assert rows.all_text_contents()==['72%','43.5%']
            assert dial.locator('[mask]').count()==(2 if value=='cells' else 0)
            assert js("return localStorage.getItem('leafvein.gauge.v1')")==value
            assert heading.inner_text()==initial
            p.mouse.move(950,520)
            assert not rail.is_visible()
            assert not js("return document.elementFromPoint("+str(x)+","+str(target['y']+9)+")?.id==='leafvein-layout'")
            shot('meter-'+value,stats)
        hover_reading()
        js("window.dispatchEvent(new Event('blur'))")
        assert not rail.is_visible()
        def center(reading,period):
            assert dial.locator('.reading').text_content()==reading
            assert dial.locator('.period').text_content()==period
        for style in ['dial','cells']:
            hover_reading()
            click('rail-'+style);tick()
            p.mouse.move(950,520)
            js('skin().rl09Usage.paint({status:"ready",at:Date.now(),week:{remaining:96}})')
            assert rows.all_text_contents()==['—','96%']
            center('96%','每周剩余')
            js('data(0,96)')
            center('0%','5 小时已用尽')
            js('data(70,5)')
            center('70%','5 小时剩余')
            js('data(99.99,0)')
            assert rows.all_text_contents()==['>99.9%','0%']
            center('>99.9%','5 小时剩余')
            js('data(null,0)')
            center('0%','每周已用尽')
            js('data(null,0.01)')
            center('<0.1%','每周剩余')
            js('data(90,37,-1)')
            assert rows.all_text_contents()==['—','37%']
            assert dial.locator('.five').get_attribute('data-tone')=='none'
            center('37%','每周剩余')
            js('data(90,37,-90000)')
            center('—','等待更新')
            js('data(null,null)')
            center('—','暂未提供')
        js('skin().rl09Usage.paint(null)')
        assert rows.all_text_contents()==['—','—']
        assert dial.locator('.period').text_content()=='正在读取'
        assert dial.locator('[mask]').count()==0
        js('data(70,5)')
        click('trigger')
        assert get('gauge-cells').get_attribute('aria-pressed')=='true'
        choose_menu()
        shot('settings-workspace',p.locator('#lv-settings .dock'))
        click('dismiss');tick()
        assert not rail.is_visible()
        hover_reading()
        assert get('rail-dial').get_attribute('aria-pressed')=='true'
        assert js("return localStorage.getItem('leafvein.meters.v1')===null")
        p.set_viewport_size({'width':1280,'height':780});tick()
        narrow=rows.first.bounding_box()
        p.mouse.move(narrow['x']+3,narrow['y']+4)
        assert not rail.is_visible() and not dial.is_visible()
        assert rows.first.is_visible()
        p.set_viewport_size({'width':1920,'height':1040});tick()
        assert dial.is_visible() and gauge.get_attribute('data-gauge')=='dial'
        def tone(choice):
            click('trigger')
            if get('tab-appearance').count(): click('tab-appearance')
            click('tone-'+choice);click('dismiss')
            p.wait_for_function('t=>document.documentElement.dataset.dreamShell===t',arg=choice)
            tick()
        tone('dark')
        shot('home-dark')
        open_home()
        shot('greetings-dark',p.locator('.lv-greeting-card'))
        click('greet-cancel')
        p.emulate_media(forced_colors='active',color_scheme='dark');tick()
        shot('meter-contrast',p.locator('.rl09-stats'))
        p.emulate_media(forced_colors='none',color_scheme='light')
        tone('light')
    else:
        assert not dial.is_visible() and not rail.is_visible()
        click('trigger')
        assert get('show-quota').is_disabled()
        choose_menu()
        click('dismiss');tick()
        assert not dial.is_visible() and not rail.is_visible()
        assert js("return localStorage.getItem('leafvein.meters.v1')===null")
    check()
    js("""const b=document.createElement('button');b.className='project';b.textContent='叶脉';
        b.onclick=()=>window.projectClicks=(window.projectClicks||0)+1;
        nativeLabel().replaceChildren('要在 ',b,' 中构建什么？')""")
    tick()
    assert heading.inner_text()==initial
    p.locator('.project').click()
    assert js('return window.projectClicks')==1
    if allow:shot('with-project',p.locator('.home-stack'))
    open_home()
    assert get('greet-group').locator('option').count()==52
    get('greet-group').select_option('春节')
    msg=p.locator('.lv-word-sample')
    sample=msg.inner_text()
    click('greet-shuffle')
    assert msg.inner_text()!=sample
    if allow:shot('greetings',p.locator('.lv-greeting-card'))
    p.keyboard.press('Escape')
    assert heading.inner_text()==initial and not js("return localStorage.getItem('leafvein.greeting.v1')")
    open_home()
    click('greet-shuffle')
    random=msg.inner_text()
    assert random!=initial
    click('greet-apply')
    assert heading.inner_text()==random
    open_home()
    get('greet-group').select_option('冬至')
    phrase=msg.inner_text()
    click('greet-pin');click('greet-apply')
    assert heading.inner_text()==phrase
    heading.click()
    assert get("greet-custom").get_attribute('aria-pressed')=='true'
    text=p.locator('#lv-greeting-editor textarea')
    text.fill('叶'*33)
    assert get('greet-apply').is_disabled()
    text.fill('甲\n乙\n丙')
    assert get('greet-apply').is_disabled()
    text.fill('<img src=x>\n博士')
    click('greet-apply')
    assert heading.text_content()=='<img src=x>\n博士' and not heading.locator('img').count()
    js("select(1)");tick()
    assert not heading.count() and js('return current().querySelector("article").textContent')=='Conversation'
    js("select(0)");tick()
    assert heading.count()==1 and heading.text_content()=='<img src=x>\n博士'
    heading.click();click('greet-none');click('greet-apply')
    assert not heading.count() and p.locator('.project').is_visible()
    open_home();click('greet-time');get('greet-nickname-text').fill('博士');click('greet-apply')
    assert heading.inner_text().endswith('，博士。')
    open_home();click('greet-default');click('greet-apply')
    before=heading.inner_text()
    for i in range(3):
        js("select(1)");tick()
        js("select(0)");tick()
        assert heading.count()==1 and heading.inner_text()!=before
        before=heading.inner_text()
    check()
    js("skin().cleanup()")
    assert not heading.count() and not p.locator('#leafvein-layout,[data-lv-home-icon],[data-lv-greeting]').count()
    assert p.locator('[data-testid=home-icon]').is_visible() and '构建什么' in p.locator('[class~="group/title"]').inner_text()
    js("localStorage.setItem('leafvein.greeting.v1','{invalid')")
    p.evaluate(payload);tick()
    assert heading.count()==1 and heading.inner_text() and not errors
    if allow:assert gauge.get_attribute("data-gauge")=='dial'
    check()
    print("PASS", "authorized" if allow else "no permission", "quota previews, hover, keyboard, permission, workspace, project, trial, shuffle, edit, navigation, cleanup, invalid preference")

def clock_cases(p,fixture,payload):
    p.set_default_timeout(3500)
    p.context.set_offline(True)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)[:175]))
    p.clock.install(time='2026-12-29T11:59:45+08:00')
    p.goto(fixture.as_uri())
    p.evaluate("""() => {
        localStorage.setItem('leafvein.startup.v1',JSON.stringify({mode:'off',sound:false,volume:17}));
        localStorage.setItem('leafvein.greeting.v1',JSON.stringify({kind:'random',cycle:15}));
        localStorage.setItem('leafvein.gauge.v1','unknown');
    }""")
    p.evaluate(payload)
    p.clock.pause_at('2026-12-29T12:00:00+08:00')
    js=p.evaluate
    def line():
        return js("document.querySelector('.lv-home-line').textContent")
    def advance(change):
        before=line()
        p.clock.fast_forward(15100)
        assert (before!=line())==change,(before,line(),change)
    def click(s):
        js("s=>document.getElementById('leafvein-layout').shadowRoot.querySelector('#lv-'+s).click()",s)
        p.clock.run_for(75)
    def category():
        click("trigger")
        if p.locator('#lv-tab-appearance').count():click("tab-appearance")
        click("greeting")
        label=p.locator("#lv-greet-group option").first.text_content()
        click("greet-cancel")
        return label.split(" · ")[-1]
    assert p.locator(".rl09-usage").get_attribute("data-gauge")=="cells"
    assert category()=='午间'
    advance(True)
    js('draft().focus()')
    advance(False)
    js("draft().textContent='abc';draft().blur()")
    advance(False)
    js("draft().textContent='';draft().append(document.createElement('img'))")
    advance(False)
    js("draft().replaceChildren()")
    advance(True)
    click("trigger")
    advance(False)
    click("dismiss")
    def motion(reduced):
        p.emulate_media(reduced_motion='reduce' if reduced else 'no-preference')
        # Native matchMedia events use a real paint tick, not the test clock.
        for _ in range(20):
            if p.locator('#lv-switch-motion').is_disabled()==reduced: break
            p.wait_for_timeout(25)
        assert p.locator('#lv-switch-motion').is_disabled()==reduced
        p.clock.run_for(180)
    motion(True)
    advance(False)
    motion(False)
    advance(True)
    previous=line()
    js("title().replaceWith(title().cloneNode(true))")
    p.clock.run_for(200)
    assert p.locator('.lv-home-line').count()==1 and line()==previous
    js("document.querySelector('.lv-home-line').click()")
    assert p.locator('#lv-greeting-editor').is_visible()
    click('greet-cancel')
    for date,expected in [('2026-12-29T14:00','下午'), ('2026-12-31T20:00','跨年夜'),
                          ('2027-01-01T02:12','元旦'), ('2027-02-06T11:30','春节'),
                          ('2027-02-19T10:00','雨水'), ('2027-02-20T22:59','元宵节')]:
        js("select(1)");p.clock.run_for(180)
        p.clock.set_system_time(date+':00+08:00')
        js('select(0)');p.clock.run_for(220)
        assert category()==expected,date
    assert js("JSON.parse(localStorage.getItem('leafvein.startup.v1')).volume")==17
    js('skin().cleanup()')
    p.clock.fast_forward(31000)
    assert not p.locator('.lv-home-line').count() and not errors, errors
    print("PASS automatic rotation, draft, focus, modal, motion, cached title, hour, holidays, solar term and cleanup")

if __name__=="__main__":
    base=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parents[1]
    dest=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
    with TemporaryDirectory() as td, sync_playwright() as pw:
        f=Path(td)/"local.html"
        f.write_text(nav.SHELL+HOME,encoding='utf8')
        browser=pw.chromium.launch()
        try:
            timed=browser.new_page(viewport={'width':1920,'height':1040},timezone_id='Asia/Shanghai',reduced_motion='no-preference')
            clock_cases(timed,f,nav.load(base,Path(td),True))
            timed.context.close()
            for allow in [True,False]:
                page=browser.new_page(viewport={'width':1920,'height':1040},reduced_motion="reduce",
                                      color_scheme="light" if allow else "dark",device_scale_factor=1)
                exercise(page,f,nav.load(base,Path(td),allow),allow,dest if allow else None)
                page.context.close()
        finally: browser.close()
