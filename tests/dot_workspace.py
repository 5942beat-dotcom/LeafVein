"""Offline desktop Dot fixture and editor invalidation regression.

python -B tests/dot_workspace.py <package-directory> [screenshot-directory]
The nested surfaces and optional contents portal follow 26.1218.14179.
"""
import json
import subprocess
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright
import navigation as nav


PAGE = nav.SHELL + """
<style>
:root {--surface:#fff;--fg:#242424;--bubble:#f0f0f0;--self:#add4f3}
[data-theme=dark] {--surface:#181818;--fg:#eee;--bubble:#2c2c2c;--self:#506e91}
body {color:var(--fg)}
aside.app-shell-left-panel {background:var(--bubble);padding:24px;box-sizing:border-box}
.contents {display:contents}
.messaging-root,.workspace,.thread-pane,.conversation-viewport {display:flex;min-width:0;min-height:0;flex:1}
.messaging-root,.thread-pane {background:var(--surface);flex-direction:column}
.conversation-viewport {position:relative}
.messages-scroll {position:absolute;inset:0;overflow:auto;scrollbar-gutter:stable both-edges}
.message-list,.conversation-footer {width:min(820px,100% - 24px);margin:0 auto}
.message-row {display:flex;width:auto;margin:12px}
.message-bubble {padding:10px 16px;border-radius:20px;background:var(--bubble);max-width:85%}
.self {justify-content:end}
.self .message-bubble {background:var(--self)}
.conversation-footer {padding:14px}
[data-dot-composer] {background:var(--bubble);padding:14px;border-radius:24px}
[contenteditable] {outline:none}
[data-dot-sidebar] {width:var(--side,0px);background:var(--bubble)}
[data-dot-sidebar] .thread-pane {height:100%}
main.thread-pane {position:relative;inset:auto;overflow:hidden}
.lane {display:flex}
</style>
<script>
const root=()=>current().querySelector('.messaging-root');
const scrollBox=()=>root().querySelector('.messages-scroll');
const makeDot=()=>'<div class="messaging-root messaging-embedded"><div class="workspace">'+
  '<main class="thread-pane"><div class="messaging-root messaging-embedded"><div class="thread-pane flex-1">'+
  '<div class="conversation-viewport"><div data-role="messages-scroll" class="messages-scroll">'+
  '<div class="message-list">'+
  ('<article class="message-row self"><div class="message-bubble"><div class="message-text">今天的样片可以看了吗？</div></div></article>'+
   '<article class="message-row assistant" data-dot-message="true"><div class="message-bubble assistant-bubble">'+
   '<div class="message-text message-markdown">可以。第一段是温室的清晨，第二段从水面切到叶片。<pre><code>light = morning</code></pre></div></div></article>').repeat(9)+
  '</div></div></div></div></div><div class="conversation-footer">'+
  '<div data-codex-composer-root data-dot-composer="sample"><div role="textbox" contenteditable="true">一段草稿</div></div>'+
  '</div></main><div data-dot-sidebar><div class="thread-pane"></div></div></div></div>';
document.querySelector('aside').textContent='示例工作区';
document.querySelector('header').dataset.testid='app-shell-header-context-menu-surface';
current().querySelector('.lane').innerHTML='<div data-app-shell-focus-area="main" style="display:flex;flex:1;min-width:0">'+
  '<div class="contents" data-right-panel-composer-overlay-content="true">'+makeDot()+'</div></div>';
const layers=()=>[root(),root().querySelector('main.thread-pane'),root().querySelector('.messaging-root'),
  root().querySelector('div.thread-pane')];
const color=el=>getComputedStyle(el).backgroundColor;
const gate=()=>document.getElementById('leafvein-layout').shadowRoot.querySelector('#lv-trigger');
const state=()=>window.__CODEX_DREAM_SKIN_STATE__;
const settle=async()=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)};
</script>"""


def exercise(p, fixture, package, tmp, scheme, shots, voice):
    p.emulate_media(color_scheme=scheme)
    p.goto(fixture.resolve().as_uri())
    initial = p.evaluate("""scheme=>{
      document.documentElement.dataset.theme=scheme;
      localStorage.clear();
      localStorage.setItem('leafvein.startup.v1',JSON.stringify({mode:'off',sound:false}));
      localStorage.setItem('leafvein.appearance.v1',JSON.stringify({mode:'follow'}));
      const native=()=>['.self .message-bubble','.assistant .message-bubble','[data-dot-composer]',
         '[data-dot-sidebar] .thread-pane'].map(s=>color(root().querySelector(s)));
      window.nativeColors=native;
      if(scheme==='light')root().parentElement.removeAttribute('data-right-panel-composer-overlay-content');
      if(scheme==='dark')localStorage.setItem('leafvein.typography.v1',JSON.stringify({
        fontEnabled:true,font:'noto',monoFont:'cascadia',scale:120,code:30}));
      return [native(),layers().map(color)];
    }""", scheme)
    payload = nav.load(package, tmp, True)
    p.evaluate(payload)
    p.wait_for_function("!!document.getElementById('leafvein-layout')")
    p.evaluate("""() => state().rl09Usage?.paint({status:'ready',at:Date.now(),week:{remaining:75}})""")
    p.wait_for_timeout(410)
    actual = p.evaluate("""()=>[layers().map(color),nativeColors(),document.documentElement.dataset.dreamShell,
        scrollBox().dataset.dsPart,root().querySelector('[data-dot-composer]').dataset.dsPart,gate().hidden]""")
    assert actual == [['rgba(0, 0, 0, 0)'] * 4, initial[0], scheme, 'thread', 'composer', False], actual
    if scheme == 'dark' and voice:
        assert p.evaluate("""()=>getComputedStyle(root().querySelector('.message-text')).fontFamily.includes('Noto') &&
            getComputedStyle(root().querySelector('code')).fontFamily.includes('Cascadia') &&
            Math.abs(parseFloat(getComputedStyle(root().querySelector('.message-text')).fontSize)-16.8)<.1""")
    nav.verify_paint(p, True)
    # Desktop readiness still requires a visible, branded shell when the
    # sidebar is collapsed. This check runs after the renderer has mounted.
    node = package / "runtime/node.exe"
    verify = subprocess.check_output([str(node) if node.is_file() else 'node', '--input-type=module', '-e', """
        import {verifySession} from './engine/scripts/injector.mjs';
        const session={send:async()=>({windowId:1,bounds:{width:2195,height:1187}}),evaluate:async x=>x};
        console.log(await verifySession(session,'b'.repeat(32)));
    """],cwd=package,encoding='utf8')
    p.evaluate("document.querySelector('aside').hidden=true")
    status=p.evaluate("()=>{const location=new URL('app://-/index.html');return "+verify+"}")
    assert status['thread']['visible'] and status['readiness']['structurePass'], status['readiness']
    p.evaluate("document.querySelector('aside').hidden=false")
    if shots:
        p.screenshot(path=shots / (scheme + '.png'))
    assert p.evaluate("""async()=>{
        const edit=root().querySelector('[contenteditable]');
        edit.focus();document.execCommand('insertText',false,'新');
        const before=edit.textContent;
        scrollBox().scrollTop=132;
        root().style.setProperty('--side','550px');await settle();
        const bounds=scrollBox().getBoundingClientRect();
        const ok=Math.abs(carrier().getBoundingClientRect().right-bounds.right)<1 &&
          gate().getBoundingClientRect().right<=bounds.right+1 && edit===document.activeElement;
        select(1);await settle();
        if(document.querySelector('[data-lv-dot]'))throw Error('stale Dot layer');
        if(!current().querySelector('.thread-scroll-container[data-ds-part=thread]'))throw Error('Codex');
        select(0);await settle();
        return ok&&edit.textContent===before&&before.includes('新')&&scrollBox().scrollTop===132 &&
          layers().every(el=>color(el)==='rgba(0, 0, 0, 0)');
    }""")
    p.set_viewport_size(dict(width=980,height=700))
    p.evaluate("""async()=>{root().style.removeProperty('--side');await settle()}""")
    assert p.evaluate("""()=>getComputedStyle(carrier(),'::after').opacity==='0' &&
        gate().getBoundingClientRect().bottom<root().querySelector('[data-dot-composer]').getBoundingClientRect().top""")
    p.locator('#lv-trigger').click()
    p.keyboard.press('Escape')
    p.set_viewport_size(dict(width=2195,height=1187))
    # Floating Dot and preview portals must retain their own backing.
    for attr in ("data-floating", "data-viewer-placement", "data-codex-inactive-chat-pane"):
        p.evaluate("attr=>root().setAttribute(attr,'true')", attr)
        p.wait_for_function("!document.querySelector('[data-lv-dot]')")
        assert p.evaluate("layers().map(color)") == initial[1]
        p.evaluate("attr=>root().removeAttribute(attr)", attr)
        p.wait_for_function("scrollBox().dataset.dsPart==='thread'")
    p.evaluate("root().hidden=true")
    p.wait_for_function("!document.querySelector('[data-lv-dot]')")
    p.evaluate("root().hidden=false")
    p.wait_for_function("scrollBox().dataset.dsPart==='thread'")
    p.evaluate("""()=>{
        root().querySelector('[data-dot-composer]').removeAttribute('data-dot-composer');
        root().querySelectorAll('[data-dot-message]').forEach(n=>n.removeAttribute('data-dot-message'));
    }""")
    p.wait_for_function("!document.querySelector('[data-lv-dot]')")
    # Ordinary embedded messaging keeps its prior native integration only.
    assert not p.evaluate("scrollBox().hasAttribute('data-ds-part')")
    p.evaluate("""()=>root().querySelector('.assistant').dataset.dotMessage='true'""")
    p.wait_for_function("scrollBox().dataset.dsPart==='thread'")
    p.evaluate("""()=>{select(1);const view=current().querySelector('.preview');
        view.innerHTML='<div class="monaco-editor"></div>';
        current().querySelector('article').innerHTML='<pre><code></code></pre>'}""")
    p.wait_for_timeout(250)
    skipped = p.evaluate("""async()=>{
       const before=state().metrics.partPasses;
       for(const target of [current().querySelector('.monaco-editor'),current().querySelector('pre code')]){
         const s=document.createElement('span');s.className='mtk2';target.append(s);
         await new Promise(r=>setTimeout(r,130));
       }
       return state().metrics.partPasses-before;
    }""")
    assert skipped == 0, skipped
    p.evaluate("""()=>current().querySelector('.monaco-editor').insertAdjacentHTML('beforeend',
        '<span class="mtk2" role="dialog"></span>')""")
    p.wait_for_function("current().querySelector('[role=dialog]').dataset.dsPart==='dialog'")
    assert p.evaluate("state().scope.overlay")
    p.evaluate("""()=>{select(0)}""")
    p.wait_for_function("!state().scope.overlay")
    p.evaluate("""()=>{
      const portal=document.createElement('div');
      portal.setAttribute('role','dialog');portal.dataset.state='open';
      portal.innerHTML='<div data-image-viewer-canvas></div>';
      document.documentElement.append(portal);portal.className='codex-dialog';
    }""")
    p.wait_for_function("state().scope.overlay&&document.documentElement.hasAttribute('data-dream-dialog')")
    assert not p.locator('#lv-trigger').is_visible()
    p.evaluate("document.querySelector('html > .codex-dialog').remove()")
    p.wait_for_function("!state().scope.overlay&&!document.documentElement.hasAttribute('data-dream-dialog')")
    p.wait_for_function("scrollBox().dataset.dsPart==='thread'")
    assert p.evaluate("""()=>{state().cleanup();return !document.querySelector('[data-lv-dot],[data-ds-part],#leafvein-print')&&
        !document.documentElement.hasAttribute('data-dream-dialog')&&!renderErrors.length}""")
    assert p.evaluate("layers().map(color)") == initial[1]
    print('PASS',scheme,'Dot paint, native bubbles, split, input, retained routes, exclusions, syntax updates and cleanup')


def dot_history(p, fixture, package, tmp):
    """Switch into a populated Dot from a retained local history and edit during delivery."""
    p.emulate_media(reduced_motion='no-preference')
    p.set_viewport_size(dict(width=1690, height=940))
    nav.install(p, fixture, nav.load(package, tmp, True))
    p.add_style_tag(content="""
      [data-sticky]::before {content:"";background-color:rgb(8, 65, 38)}
    """)
    p.evaluate("""async()=>{
        const host=root(), footer=host.querySelector('.conversation-footer');
        // Sticky chrome is intentionally native in right-panel overlays.
        host.parentElement.removeAttribute('data-right-panel-composer-overlay-content');
        footer.setAttribute('data-sticky','');
        const header=document.createElement('div');
        header.setAttribute('data-sticky','');
        footer.before(header);
        const editor=footer.firstElementChild;
        const list=scrollBox().querySelector('.message-list');
        const row=list.querySelector('.assistant').cloneNode(true);
        const colorOf=node=>getComputedStyle(node,'::before').backgroundColor;
        window.sampleSticky=()=>[colorOf(footer),colorOf(header)];
        window.moveComposer=target=>target==='header'?header.append(editor):footer.append(editor);
        window.batch=()=>{for(let i=0;i<8;i++)list.append(row.cloneNode(true))};
        window.lane=scrollBox();
        const local=pages[1].querySelector('.thread-scroll-container');
        local.innerHTML='<article data-message-author-role="assistant"><p>Retained</p></article>'.repeat(320);
        select(1);await settle();
    }""")
    p.wait_for_function("!document.querySelector('[data-lv-dot]')")
    p.evaluate("""async()=>{select(0);await settle();lane.scrollTop=128}""")
    native='rgb(8, 65, 38)'
    clear='rgba(0, 0, 0, 0)'
    check="expected=>sampleSticky().every((c,i)=>c===expected[i])"
    p.wait_for_function(check, arg=[native, clear])
    draft=p.locator('[data-dot-composer] [contenteditable]')
    draft.focus()
    p.keyboard.press('End')
    p.keyboard.insert_text('保留')
    p.evaluate("""async()=>{batch();await settle();batch()}""")
    p.keyboard.insert_text('草稿')
    p.wait_for_timeout(220)
    assert p.evaluate("""()=>document.activeElement===root().querySelector('[contenteditable]') &&
        document.activeElement.textContent.endsWith('保留草稿') && lane.scrollTop===128 &&
        !document.getElementById('leafvein-layout').shadowRoot.querySelector('.thread-opening')""")
    assert p.evaluate('sampleSticky()') == [native, clear]
    # Relocating the composer must release its old ancestors and protect the new ones.
    p.evaluate("moveComposer('header')")
    p.wait_for_function(check, arg=[clear, native])
    p.evaluate("moveComposer('footer')")
    p.wait_for_function(check, arg=[native, clear])
    p.evaluate("root().parentElement.setAttribute('data-right-panel-composer-overlay-content','true')")
    p.wait_for_function(check, arg=[native, native])
    p.evaluate("root().parentElement.removeAttribute('data-right-panel-composer-overlay-content')")
    p.wait_for_function(check, arg=[native, clear])
    p.evaluate("state().cleanup()")
    assert p.evaluate('sampleSticky()') == [native, native]
    print('PASS retained local to Dot, delivery while typing, sticky header and composer restoration')


def dot_opening(p, fixture, package, tmp):
    """A pending main transcript can hide its own native status and rows."""
    p.emulate_media(reduced_motion='no-preference')
    p.set_viewport_size(dict(width=1690, height=940))
    nav.install(p, fixture, nav.load(package, tmp, True))
    p.add_style_tag(content='.invisible {visibility:hidden}')
    p.evaluate("""async()=>{
        const lane=scrollBox(), list=lane.querySelector('.message-list');
        const room=lane.parentElement, rows=[...list.children];
        const native=document.createElement('div');
        native.className='loading-panel';native.role='status';native.textContent='Loading';
        const tip=()=>document.getElementById('leafvein-layout').shadowRoot.querySelector('.thread-opening');
        const pending=on=>{lane.classList.toggle('invisible',on);lane.inert=on};
        const enter=async()=>{select(1);await settle();select(0);await settle()};
        window.dotTest={lane,list,room,rows,native,tip,pending,enter};
        select(1);await settle();
        list.replaceChildren(native);pending(true);select(0);await settle();
    }""")
    first=p.evaluate("""()=>{
        const {lane,tip,native}=dotTest, cue=tip(), box=lane.getBoundingClientRect();
        const rect=cue?.getBoundingClientRect();
        return [lane.dataset.dsPart,getComputedStyle(native).visibility,cue?.textContent,
            cue&&getComputedStyle(cue).pointerEvents,
            !!rect&&rect.width>0&&rect.left>=box.left&&rect.right<=box.right&&
             rect.top>=box.top&&rect.bottom<=box.bottom&&getComputedStyle(cue).opacity==='1'];
    }""")
    assert first==['thread','hidden','正在打开会话','none',True],first
    checks=p.evaluate("""async()=>{
        const {lane,list,room,rows,native,tip,pending,enter}=dotTest;
        const before=tip(), checks={};
        list.replaceChildren(...rows);await settle();
        checks.hiddenRows=tip()===before;
        pending(false);await settle();
        checks.revealed=!tip()&&lane.scrollTop===0;
        await enter();checks.warm=!tip();
        list.replaceChildren();await settle();checks.noMidChatReplay=!tip();
        await enter();checks.empty=!!tip();
        list.append(native);await settle();checks.native=!tip();
        await enter();checks.nativeOnArrival=!tip();
        list.replaceChildren(...rows);lane.inert=true;await enter();checks.inertWithContent=!tip();
        room.dataset.focusedRoom='true';pending(true);
        await enter();checks.reply=!tip();
        delete room.dataset.focusedRoom;await enter();checks.hiddenAgain=!!tip();
        room.dataset.focusedRoom='true';await settle();checks.replyDuringWait=!tip();
        delete room.dataset.focusedRoom;pending(false);
        const wrapper=room.closest('.contents');
        wrapper.classList.add('invisible');wrapper.inert=true;wrapper.setAttribute('aria-busy','true');
        await enter();checks.measuring=!!tip();
        wrapper.classList.remove('invisible');wrapper.inert=false;wrapper.removeAttribute('aria-busy');
        await settle();checks.measureReady=!tip();
        pending(true);await enter();checks.reentered=!!tip();
        select(1);await settle();checks.departed=!tip();
        pending(false);
        const empty=document.createElement('div');empty.textContent='No messages yet';
        list.replaceChildren(empty);select(0);await settle();checks.emptyState=!tip();
        return checks;
    }""")
    assert all(checks.values()),checks
    p.emulate_media(reduced_motion='reduce')
    assert p.evaluate("""async()=>{
        dotTest.pending(true);await dotTest.enter();return !dotTest.tip();
    }""")
    p.emulate_media(reduced_motion='no-preference')
    assert p.evaluate('async()=>{await dotTest.enter();return !!dotTest.tip()}')
    p.wait_for_function('!dotTest.tip()',timeout=4600)
    assert p.evaluate("""async()=>{
        dotTest.pending(false);dotTest.list.replaceChildren();await settle();
        const expired=!dotTest.tip();state().cleanup();return expired;
    }""")
    print('PASS Dot hidden and empty opening, native handoff, replies, reduced motion and expiry')


def dot_motion(p, fixture, package, tmp):
    p.emulate_media(reduced_motion='no-preference')
    p.set_viewport_size(dict(width=1690,height=940))
    nav.install(p,fixture,nav.load(package,tmp,True))
    p.evaluate("""async()=>{
        const enter=Element.prototype.animate;
        window.entries=[];
        Element.prototype.animate=function(...args){
          const a=enter.apply(this,args);
          if(a.id==='lv-thread-enter')entries.push(this);
          return a;
        };
        root().style.setProperty('--side','280px');
        const row=scrollBox().querySelector('.message-row.assistant');
        const outside=root().querySelector('[data-dot-sidebar] .thread-pane');
        outside.append(row.cloneNode(true));
        row.querySelector('code').innerHTML='<span style="color:teal">highlighted</span>';
        row.dataset.test='highlighted';
        const viewer=row.nextElementSibling.cloneNode(true);
        viewer.dataset.viewerPlacement='preview';
        row.after(viewer);
        await settle();
        select(1);await settle();
    }""")
    p.wait_for_timeout(580)
    result=p.evaluate("""async()=>{
        entries.length=0;
        select(0);await settle();
        return [scrollBox().dataset.dsPart,
          entries.some(n=>n.matches('.self .message-text')),
          entries.some(n=>n.matches('.assistant .message-text')),
          entries.every(n=>scrollBox().contains(n)&&n.closest('.message-text') &&
            !n.closest('[data-viewer-placement],[data-dot-sidebar],[data-dot-composer],[data-test=highlighted]'))];
    }""")
    assert result==['thread',True,True,True], result
    print('PASS Dot message text only, with preview, sidebar and highlighted code excluded')
    p.evaluate('state().cleanup()')


if __name__ == '__main__':
    package = Path(sys.argv[1]).resolve()
    shots = Path(sys.argv[2]).resolve() if len(sys.argv)>2 else None
    if shots:
        shots.mkdir(parents=True,exist_ok=True)
    voice = json.loads((package/'LeafVein.build.json').read_text('utf-8-sig'))['edition']=='voice'
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        tmp=Path(folder)
        fixture=tmp/'dot.html'
        fixture.write_text(PAGE, encoding='utf8')
        browser=pw.chromium.launch()
        p=browser.new_page(viewport=dict(width=2195,height=1187),reduced_motion='reduce')
        p.context.set_offline(True)
        p.set_default_timeout(3500)
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        for scheme in ['dark','light']:
            exercise(p,fixture,package,tmp,scheme,shots,voice)
        dot_history(p,fixture,package,tmp)
        dot_opening(p,fixture,package,tmp)
        dot_motion(p,fixture,package,tmp)
        assert not errors,errors
        browser.close()
