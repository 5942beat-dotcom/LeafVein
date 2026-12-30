"""Offline desktop meter test: real injector, synthetic app-server events only."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
import sys
import navigation as nav

BASE=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parents[1]
OUT=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
MARKERS="""<script>
pages.forEach((page,i)=>{
  const m=document.createElement('div');
  m.dataset.aboveComposerConversationId='thread-'+i;
  page.querySelector('.composer-surface-chrome').append(m);
});
const meterState=()=>window.__CODEX_DREAM_SKIN_STATE__.rl09Usage;
const say=(method, params={}, threadId='thread-0', origin=location.origin,hostId='local')=>
  window.dispatchEvent(new MessageEvent('message',{source:window,origin,
    data:{type:'mcp-notification',hostId,method,params:{threadId,turnId:'turn-1',...params}}}));
const usage=(n,t='thread-0')=>say('thread/tokenUsage/updated',
  {tokenUsage:{total:{outputTokens:n,inputTokens:99000},last:{outputTokens:n,reasoningOutputTokens:15}}},t);
const word=(delta,t='thread-0')=>say('item/agentMessage/delta',{itemId:'a-1',delta},t);
</script>"""
def run(p,fixture,payload,allow):
    # Freeze the browser's clock during the stream. Click timings do not set the measured rate.
    p.set_default_timeout(4200)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)[:180]))
    p.on('request',lambda r: errors.append('unexpected request') if r.url.startswith(('https:', 'http:', 'ws:', 'wss:')) else None)
    p.context.set_offline(True)
    p.clock.install(time=1798099200)
    nav.install(p,fixture,payload)
    p.clock.pause_at(1798099215)
    def go(ms=80):
        p.clock.run_for(ms)
    def js(code):
        return p.evaluate('()=>{'+code+'}')
    def toggle(name):
        p.locator('#lv-'+name).evaluate('el=>el.click()')
        go()
    def check(q,s):
        assert p.locator('.rl09-quota:visible').count()==int(q)
        assert p.locator('.rl09-speed:visible').count()==int(s)
        clock_switch=p.locator('#lv-show-timer')
        clock=bool(clock_switch.count() and clock_switch.is_checked())
        assert p.locator('.rl09-clock').count()==int(clock)
        if clock and (q or s):
            prev=p.locator('.rl09-speed' if s else '.rl09-quota').bounding_box()
            row=p.locator('.rl09-clock').bounding_box()
            assert row['y'] >= prev['y']+prev['height'],(row,prev)
        assert p.locator('.rl09-usage').count()==int(q or s or clock)
        assert js('return Number.isFinite(meterState().stamp())')==q
        if q and s:
            assert js("return document.querySelector('.rl09-speed').getBoundingClientRect().top>=document.querySelector('.rl09-time').getBoundingClientRect().bottom")
    def state():
        return js("return [document.querySelector('.rl09-speed').dataset.mode,document.querySelector('.rl09-rate').textContent]")
    def shot(tag,sel):
        if not OUT:return
        OUT.mkdir(exist_ok=True,parents=True)
        box=p.locator(sel).bounding_box()
        assert box
        x,y=max(0,box['x']-19),max(0,box['y']-14)
        if sel=='.rl09-stats':
            y=max(0,box['y']-126)
            box['width']=max(292,box['width'])
            box['height']+=112
        p.screenshot(path=OUT/(tag+'.png'),clip={'x':x,'y':y,'width':box['width']+38,'height':box['height']+28})
    go()
    check(allow,False)
    # A current or inherited CLI grant cannot opt into processing assistant text.
    js("say('turn/started');word('not counted');usage(123)")
    go()
    if allow:
        bounds=js("""const t=Math.floor(Date.now()/1000);
          meterState().paint({status:'ready',at:Date.now(),five:{remaining:100-99.96,reset:t+8000},week:{remaining:0,reset:t+241200}});
          return Array.from(document.querySelectorAll('.rl09-quota .rl09-number'),node=>node.textContent);""")
        assert bounds==['<0.1%','0%'],bounds
        js("""const t=Math.floor(Date.now()/1000);
          meterState().paint({status:'ready',at:Date.now(),five:{remaining:72,reset:t+8000},week:{remaining:36,reset:t+241200}});
          document.querySelector('.rl09-time').textContent='示例数据';""")
        go()
    toggle('trigger')
    assert p.locator('#lv-show-quota').is_disabled()==(not allow)
    assert p.locator('#lv-show-speed').is_enabled()
    assert not p.locator('#lv-show-speed').is_checked()
    assert '不保存正文' in p.locator('#lv-meter-help').inner_text()
    toggle('show-speed');check(allow,True)
    assert state()==['idle','—']
    if allow:
        shot('menu','#lv-settings .dock')
        top=p.locator('.rl09-quota').bounding_box()['y']
        toggle('show-quota');check(False,True)
        assert abs(top-p.locator('.rl09-speed').bounding_box()['y'])<1.1
        toggle('show-speed');check(False,False)
        toggle('show-quota');check(True,False)
        toggle('show-speed');check(True,True)
    toggle('dismiss')
    js("""say('turn/started');
      say('item/agentMessage/delta',{itemId:'a-1',delta:'noise'},'thread-0','https://invalid.example');
      word('other','thread-1');
      say('item/agentMessage/delta',{itemId:'a-1',delta:'foreign'},'thread-0',location.origin,'different');
      say('item/commandExecution/outputDelta',{itemId:'a-1',delta:'tool'});
      say('item/reasoning/textDelta',{itemId:'a-1',delta:'hidden'});
      usage(90000,'thread-1');""")
    go(800)
    assert state()==['waiting','—'],state()
    for i in range(8):
        js("word('abcdefghij'.repeat("+str(2+i%4)+"))")
        go(400)
    assert state()[0]=='live' and state()[1].startswith('≈'),state()
    if allow:shot('speed-live','.rl09-stats')
    else:shot('speed-only','.rl09-stats')
    # 100 output tokens (not input, not reasoning added a second time) over 4000 ms.
    js("usage(100);usage(100);usage(99999,'thread-1')")
    assert state()==['measured','25.0'],state()
    go(1000);js("usage(117)")
    assert state()==['measured','17.0'],state()
    if allow:shot('speed-measured','.rl09-stats')
    js("select(1)");go(420)
    assert state()==['idle','—'],state()
    js("word('old');usage(169)");go(500)
    assert state()==['idle','—'],state()
    js("say('turn/started',{},'thread-1');word('new','thread-1')")
    go(1000);js("usage(41,'thread-1')")
    assert state()==['measured','41.0'],state()
    js("say('turn/completed',{},'thread-1')");go(6800)
    assert state()==['held','41.0'],state()
    assert p.locator('.rl09-speed-foot .rl09-reset').text_content()=='上段均速'
    # The Codex renderer can be marked hidden for long periods even as usage arrives.
    js("""window.occlude=hidden=>{
        Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
        document.dispatchEvent(new Event('visibilitychange'));
      };
      occlude(true);
      say('turn/started',{turnId:'next'},'thread-1');
      window.burst=(n)=>say('thread/tokenUsage/updated',{turnId:'next',tokenUsage:{
        last:{outputTokens:20},total:{outputTokens:n}}},'thread-1');""")
    go(1000);js('burst(1000)')
    assert state()==['measured','20.0'],state()
    js("say('item/agentMessage/delta',{turnId:'next',itemId:'hidden',delta:'hidden'},'thread-1')")
    go(10000);assert state()==['held','20.0'],state()
    js("burst(1250);occlude(false)");go(400)
    assert state()==['measured','25.0'],state()
    js('occlude(true)');go(9000);js('occlude(false)');go(100)
    assert state()==['held','25.0'],state()
    if allow:shot('speed-held','.rl09-stats')
    js("""current().querySelector('[data-above-composer-conversation-id]').dataset.aboveComposerConversationId='third'""")
    go(50)
    assert state()==['idle','—'],state()
    # Active-item fallback for a host that suppresses raw text notifications.
    js("""select(0)""");go(400)
    js("""say('turn/started');say('item/started',{item:{type:'agentMessage',id:'a-item'}});
      const a=document.createElement('span');a.id='out';
      a.dataset.localConversationItemTargetIds='a-item';
      a.textContent='assistant message';
      current().querySelector('article').append(a);""")
    # A static header and the first untimed batch must not count. Ten reference
    # words per 400 ms should read 25 t/s even after the 3 s boundary moves.
    for i in range(12):
        js("document.getElementById('out').append('数据库'.repeat(10))");go(400)
        if i>=2: assert state()==['live','≈25.0'],(i,state())
    js("say('item/completed',{item:{id:'a-item'}})");go(3600)
    assert state()==['idle','—'],state()
    toggle('trigger');toggle('focus')
    js("say('turn/started');word('example')")
    go(1050);js("usage(60)")
    assert state()==['idle','—']
    toggle('focus');toggle('show-speed');toggle('dismiss');check(allow,False)
    saved=js('return localStorage.getItem("leafvein.meters.v1")')
    assert 'thread' not in saved and 'turn' not in saved
    assert js('return Object.keys(JSON.parse(localStorage.getItem("leafvein.meters.v1"))).sort()')==['quota','speed']
    assert js('return window.__CODEX_DREAM_SKIN_STATE__.cleanup()')
    p.evaluate(payload);go(500)
    check(allow,False)
    toggle('trigger');toggle('show-speed');toggle('dismiss')
    check(allow,True)
    js("""current().style.setProperty('--preview','635px')""");go(450)
    expect(p.locator('#leafvein-print[data-lv-compact]')).to_have_count(1)
    assert js("""const s=document.querySelector('.rl09-speed').getBoundingClientRect();
      return s.width>0&&s.right<current().querySelector('.composer-surface-chrome').getBoundingClientRect().left""")
    js("current().style.removeProperty('--preview')");go(200)
    def external(q,s):
        js("""localStorage.setItem('leafvein.meters.v1',JSON.stringify({quota:%s,speed:%s}));
          dispatchEvent(new StorageEvent('storage',{key:'leafvein.meters.v1'}));"""%(str(q).lower(),str(s).lower()))
        go(200)
    external(False,False);check(False,False)
    toggle('trigger');toggle('show-speed');toggle('dismiss')
    assert js("return !JSON.parse(localStorage.getItem('leafvein.meters.v1')).quota")
    check(False,True)
    external(True,True);check(allow,True)
    # The active sidebar ID also covers a thread with no composer.
    js("""current().querySelector('[data-above-composer-conversation-id]').remove();
        const row=document.createElement('div');row.id='rail';
        row.dataset.appActionSidebarThreadActive='true';
        row.dataset.appActionSidebarThreadId='local:read-only';
        document.querySelector('aside').append(row);
        say('turn/started',{},'read-only')""")
    go(2000);js("usage(80,'read-only')")
    assert state()==['measured','40.0'],state()
    js("document.getElementById('rail').dataset.appActionSidebarThreadId='local:another'")
    go(550)
    assert state()==['idle','—'],state()
    js('window.__CODEX_DREAM_SKIN_STATE__.cleanup()')
    assert not errors,errors
    assert not p.locator('.rl09-usage,#leafvein-layout').count()
    print('PASS', 'allowed' if allow else 'no quota authorization', 'switches, local stream, counters, host, thread, hidden updates, last segment, pause, reload, split and dispose')

if __name__=='__main__':
    with TemporaryDirectory() as td, sync_playwright() as pw:
        fixture=Path(td)/'meters.html'
        fixture.write_text(nav.SHELL+MARKERS,encoding='utf-8')
        b=pw.chromium.launch()
        try:
            for allow in (True,False):
                p=b.new_page(viewport={'width':1920,'height':1040},reduced_motion='reduce',
                    color_scheme='light' if allow else 'dark',device_scale_factor=1.5)
                run(p,fixture,nav.load(BASE,Path(td),allow),allow)
                p.context.close()
        finally:b.close()
