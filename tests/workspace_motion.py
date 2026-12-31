"""Offline switch, reactivation and settings regression for either desktop edition.

python -B tests/workspace_motion.py <package directory>
"""
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

from motion import ROWS
from navigation import SHELL, install, load


FIXTURE = SHELL.replace("</aside>", ROWS + "</aside>") + """<script>
for (const [i, page] of pages.entries()) {
  const lane = page.querySelector('.thread-scroll-container');
  lane.innerHTML = ('<article data-message-author-role="assistant">' +
    '<p>Read this <strong style="color:rgb(25, 94, 115)">paragraph</strong> in conversation ' + i + '</p>' +
    '<div data-viewer-placement><p>Preview</p></div><div class="monaco-editor"><p>Code editor</p></div>' +
    '<p><button>Copy</button></p><p><a href="#untouched">Link</a></p>' +
    '<pre class="syntax"><code><span style="color:teal">const</span> answer = 42</code></pre>' +
    '<pre class="syntax"><span>direct tokens</span></pre>' +
    '<pre><code>const stable = true</code></pre></article>' +
    '<article data-local-conversation-user-anchor style="display:flex;justify-content:flex-end">' +
    '<div class="max-w-lg rounded-2xl text-start">OK</div></article>').repeat(12);
  page.querySelector('.composer-surface-chrome').innerHTML = '<textarea>draft</textarea>';
}
const lane = i => pages[i].querySelector('.thread-scroll-container');
const layout = () => document.getElementById('leafvein-layout').shadowRoot;
const ui = id => layout().getElementById('lv-'+id);
const settle = async () => { await tick(); await tick(); };
const enters = [], lights = [];
const nativeAnimate = Element.prototype.animate;
Element.prototype.animate = function(...args){
  const animation = nativeAnimate.apply(this, args);
  if (this.classList.contains('thread-ray')) lights.push(animation);
  if (animation.id === 'lv-thread-enter') enters.push(animation);
  return animation;
};
const running = a => a.playState === 'running' || a.pending;
const state = () => window.__CODEX_DREAM_SKIN_STATE__;
function visibility(hidden) {
  Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
  Object.defineProperty(document,'visibilityState',{configurable:true,value:hidden?'hidden':'visible'});
  document.dispatchEvent(new Event('visibilitychange'));
}
</script>"""


def exercise(page, file, payload):
    install(page, file, payload)
    # Confirm the visible message changed before feedback, keep text readable,
    # and exercise real selection, scrolling and input during the fade.
    first = page.evaluate("""async () => {
      select(1); await settle();
      const active = enters.filter(running);
      const lane1 = lane(1);
      const ok = active.every(a => {
        const node = a.effect.target, rect = node.getBoundingClientRect();
        return lane1.contains(node) && node !== lane1 && rect.bottom > 0 && rect.top < innerHeight &&
          !node.closest('[data-viewer-placement],.monaco-editor,.composer-surface-chrome') &&
          !node.querySelector('button,a') && a.effect.getKeyframes().every(f => !f.transform && !f.opacity);
      });
      if(!active.some(a=>a.effect.target.textContent==='OK'))throw Error('Missing short user bubble');
      const syntax=lane1.querySelectorAll('pre.syntax');
      if(![...syntax].some(node=>node.getBoundingClientRect().bottom<innerHeight))
        throw Error('No visible highlighted code in the fixture');
      if(active.some(a=>[...syntax].some(pre=>pre.contains(a.effect.target)||a.effect.target.contains(pre))))
        throw Error('Highlighted code must keep its native colors during the fade');
      if(!active.some(a=>a.effect.target.textContent==='const stable = true'))
        throw Error('Missing readable plain code');
      const entry=active.find(a=>a.effect.target.querySelector('strong'));
      if(!entry)throw Error('No readable paragraph');
      const body=entry.effect.target,emphasis=body.querySelector('strong');
      const pixel=new OffscreenCanvas(1,1).getContext('2d',{willReadFrequently:true});
      const sampleAlpha=t=>{
        entry.currentTime=t;
        pixel.clearRect(0,0,1,1);
        pixel.fillStyle=getComputedStyle(body).color;pixel.fillRect(0,0,1,1);
        if(getComputedStyle(emphasis).color!=='rgb(25, 94, 115)'||getComputedStyle(body).opacity!=='1')
          throw Error('The fade also changed the highlighted text or surface');
        return pixel.getImageData(0,0,1,1).data[3]/255;
      };
      const duration=entry.effect.getComputedTiming().endTime;
      const start=sampleAlpha(0),early=sampleAlpha(50),middle=sampleAlpha(duration*.5),end=sampleAlpha(duration-1);
      // Leave more than a single faint frame while keeping the text readable.
      if(!(start>=.7&&start<early&&early<.9&&early<middle&&middle<end&&end>.99&&duration<=220))
        throw Error([start,early,middle,end,duration]);
      entry.currentTime=0;
      const p = lane1.querySelector('p'), sel = getSelection();
      sel.selectAllChildren(p);
      lane1.scrollTop = 75;
      const selected = String(sel) === p.textContent;
      const edit = current().querySelector('textarea');
      edit.focus({preventScroll:true});edit.setSelectionRange(5,5);
      const typed = document.execCommand('insertText',false,'字');
      const before = enters.length, scrolled = lane1.scrollTop;
      select(2); await settle();
      return [ok,active.length>0,selected,typed,edit.value,scrolled,active.some(running),
         enters.length===before,lights.length];
    }""")
    assert first == [True, True, True, True, "draft字", 75, False, True, 1], first
    page.wait_for_timeout(680)
    assert page.evaluate("!enters.some(running) && !lights.some(running)")
    # Inactive content arriving late cannot trigger a replay.
    count = page.evaluate("enters.length")
    page.evaluate("""async () => {
      lane(1).querySelector('p').append(document.createElement('span'));
      const old = lane(2); old.replaceWith(old.cloneNode(true));
      await settle();
    }""")
    assert page.evaluate("[enters.length,lights.length]") == [count, 1]
    page.keyboard.press("Control+Tab")
    page.evaluate("async () => {select(0); await settle()}")
    assert page.evaluate("n => enters.length>n && lights.length===2", count)
    page.emulate_media(reduced_motion="reduce")
    page.wait_for_function("!enters.some(running) && !lights.some(running)")
    frozen = page.evaluate("[enters.length,lights.length]")
    page.evaluate("async () => {select(2); await settle()}")
    assert page.evaluate("[enters.length,lights.length]") == frozen
    page.emulate_media(reduced_motion="no-preference")
    page.wait_for_timeout(650)
    # Two row gestures before the delayed route has settled must not replay it.
    page.locator("#other").click()
    page.locator("#other").click()
    page.evaluate("async () => { select(1); await settle() }")
    assert page.evaluate("[enters.length,lights.length]") == [frozen[0], frozen[1] + 1]
    page.wait_for_timeout(600)
    print("PASS isolated body fade, typing, selection, rapid gestures, inactive and replacement panes")

    before = page.evaluate("[enters.length,lights.length]")
    page.evaluate("""() => {
      const input = current().querySelector('textarea');
      input.focus({preventScroll:true});input.setSelectionRange(1,4);
      lane(1).scrollTop=109;
      window.dispatchEvent(new Event('blur'));visibility(true);
      window.passes = state().metrics.partPasses;
      for(let i=0;i<15;i++){
        const token=document.createElement('span');token.className='tok-keyword';
        lane(1).querySelector('p').append(token);
      }
    }""")
    page.wait_for_timeout(160)
    assert page.evaluate("passes === state().metrics.partPasses")
    restored = page.evaluate("""async () => {
      visibility(false);window.dispatchEvent(new Event('focus'));await settle();
      const input=current().querySelector('textarea');
      return [input.value, input.selectionStart, input.selectionEnd, input===document.activeElement,
        lane(1).scrollTop,state().metrics.partPasses-passes,!!sample().entry];
    }""")
    assert restored == ["draft字", 1, 4, True, 109, 1, False], restored
    page.evaluate("() => {visibility(true);select(2)}")
    page.wait_for_timeout(140)
    page.evaluate("async () => {visibility(false);await settle()}")
    assert page.evaluate("lane(2).dataset.dsPart==='thread' && !lane(1).hasAttribute('data-ds-part')")
    assert page.evaluate("[enters.length,lights.length]") == before
    print("PASS hidden updates, silent restore, preserved focus, selection, draft and scroll position")

    # A refresh queued before minimization must also respect visibility.
    # Keep changing pages while the window is hidden, then restore once.
    queued = page.evaluate("""async () => {
      const count=state().metrics.partPasses;
      select(0);await Promise.resolve();
      if(lane(0).dataset.dsPart!=='thread')throw Error('late page');
      visibility(true);select(1);
      return count;
    }""")
    page.wait_for_timeout(240)
    assert page.evaluate("state().metrics.partPasses") == queued
    before = page.evaluate("[enters.length,lights.length]")
    page.evaluate("async()=>{select(2);await Promise.resolve();visibility(false);await settle()}")
    page.wait_for_timeout(195)
    assert page.evaluate("state().metrics.partPasses") == queued + 1
    assert page.evaluate("lane(2).dataset.dsPart==='thread' && !lane(0).hasAttribute('data-ds-part')")
    assert page.evaluate("[enters.length,lights.length]") == before
    print("PASS pending work at minimization waits for one visible reconciliation")

    # Occupy only the activation frame. The same pane is still eligible on a
    # subsequent fast visit. No stored thread ID or transcript-size rule.
    page.evaluate("""async () => {
      await new Promise(requestAnimationFrame);
      select(0);await Promise.resolve();
      const start=performance.now();
      while(performance.now()-start<20){} // simulate a synchronous host layout
      await settle();
    }""")
    assert page.evaluate("[enters.length,lights.length]") == [before[0], before[1]+1]
    page.wait_for_timeout(620)
    page.evaluate("async () => {select(1);await settle()}")
    assert page.evaluate("n=>enters.length>n && enters.some(running)", before[0])
    page.wait_for_timeout(620)
    page.evaluate("async () => {select(0);await settle()}")
    assert page.evaluate("""() => {
      const playing=enters.filter(a=>running(a)&&lane(0).contains(a.effect.target));
      // Hold the visual phase while sending trusted input across Playwright.
      for(const a of playing)a.pause();
      current().querySelector('textarea').focus({preventScroll:true});
      return playing.length>0;
    }""")
    page.keyboard.type("X")
    assert page.evaluate("""() => document.activeElement.value.includes('X')&&
        enters.every(a=>!lane(0).contains(a.effect.target)||a.playState==='idle'||a.playState==='finished')""")
    print("PASS isolated slow frame, immediate recovery on normal and previously slow pages")

    # Sample the in-progress CSS transitions synchronously at direction changes.
    menu = page.evaluate("""async () => {
      const trigger=ui('trigger'),dialog=ui('settings'),dock=dialog.querySelector('.dock');
      const alpha=()=>+getComputedStyle(dock).opacity;
      const middle=()=>{
        const a=dock.getAnimations().find(a=>a.transitionProperty==='opacity');
        a.currentTime=a.effect.getTiming().duration*.52;
        return alpha();
      };
      trigger.focus();trigger.click();
      const opening=middle();
      ui('done').click();
      const closing=alpha(),box=trigger.getBoundingClientRect();
      const free=!dialog.open && layout().activeElement===trigger &&
        !!layout().elementFromPoint(box.x+box.width/2,box.y+box.height/2)?.closest('#lv-trigger');
      const half=middle();
      trigger.click();const reopening=alpha();
      return [free, Math.abs(opening-closing)<.05, opening>half && half>0,
        Math.abs(half-reopening)<.05,dialog.open];
    }""")
    assert all(menu), menu
    if page.locator("#lv-tab-workspace").count():
        for tab in ("appearance", "opening", "alerts", "tools", "workspace"):
            page.keyboard.press("ArrowRight")
            assert page.evaluate("""id => ui('tab-'+id)===layout().activeElement &&
                ui('tab-'+id).getAttribute('aria-selected')==='true' &&
                layout().querySelectorAll('[role=tabpanel]:not([hidden])').length===1 &&
                !ui('panel-'+id).hidden""", tab)
    else:
        assert page.evaluate("""() => {
          const body=ui('settings').querySelector('.content');
          body.scrollTop=body.scrollHeight;
          return body.scrollTop>0 && !layout().querySelector('[role=tablist]') && !ui('portrait-voice');
        }""")
    page.keyboard.press("Escape")
    assert page.evaluate("!ui('settings').open && layout().activeElement===ui('trigger')")
    # When reopening a native modal the initial focus must already be on its
    # intended control, not a stop at the dismiss button followed by a jump.
    page.wait_for_timeout(250)
    focused = page.evaluate("""() => {
      const log=[],dialog=ui('settings');
      const watch=e=>log.push(e.target.id);
      dialog.addEventListener('focusin',watch);
      ui('trigger').click();
      dialog.removeEventListener('focusin',watch);
      const first=ui('tab-workspace')||dialog.querySelector('.tones [aria-pressed=true]')||ui('edit');
      return [log.length,layout().activeElement===first,dialog.matches(':modal'),
          dialog.querySelector('.content').scrollTop];
    }""")
    assert focused == [1, True, True, 0], focused
    page.wait_for_timeout(230)
    page.locator("#lv-switch-preview").click()
    assert page.evaluate("""() => enters.at(-1).effect.target===ui('motion-hint') &&
        lights.at(-1).effect.target.classList.contains('thread-ray')""")
    page.keyboard.press("Escape")
    page.emulate_media(reduced_motion="reduce")
    page.evaluate("() => ui('trigger').click()")
    assert page.evaluate("ui('settings').open && !ui('settings').querySelector('.dock').getAnimations().length")
    page.evaluate("() => ui('done').click()")
    assert page.evaluate("getComputedStyle(ui('settings')).display==='none'")
    page.emulate_media(reduced_motion="no-preference")
    page.wait_for_timeout(250)
    # A trusted navigation may evict its source at the same time as mounting
    # its destination. It must not make the next normal visit look like a burst.
    for index in (1, 2):
        page.wait_for_timeout(580)
        page.locator("#other").click()
        switched = page.evaluate("""async i=>{
          const count=enters.length;
          select(i);
          if(i===1)pages[0].remove();
          await settle();
          return enters.slice(count).some(a=>lane(i).contains(a.effect.target));
        }""", index)
        assert switched, index
    # A blank viewport can precede the first batch by hundreds of milliseconds.
    # Content should appear immediately. Neither a later stream edit nor a
    # late first batch after interaction or expiry may restart the transition.
    for index, action in ((1, "arrive"), (2, "input"), (1, "expiry")):
        page.wait_for_timeout(580)
        before = page.evaluate("""async i=>{
          const initial=[enters.length,lights.length];
          lane(i).innerHTML='<div class="placeholder"></div>';
          select(i); await settle();
          return initial;
        }""", index)
        if action == "input":
            page.keyboard.press("ArrowLeft")
        page.wait_for_timeout(1100 if action == "expiry" else 480)
        assert page.evaluate("[enters.length,lights.length]") == [before[0], before[1]+1]
        result = page.evaluate("""async i=>{
          const n=enters.length, target=lane(i);
          target.innerHTML='<article data-message-author-role="assistant"><p>First batch</p></article>';
          await settle();
          const first=enters.slice(n).filter(a=>a.effect.target===target.querySelector('p')).length;
          target.querySelector('article').insertAdjacentHTML('beforeend','<p>Streaming</p>');
          await settle();
          return [first,enters.length-n,lights.length];
        }""", index)
        expected = int(action == "arrive")
        assert result == [expected, expected, before[1]+1], (action, result)
    print("PASS delayed first batch, no replay during streaming, input cancellation and expiry")
    page.evaluate("state().cleanup()")
    assert page.evaluate("!enters.some(running) && !lights.some(running) && !renderErrors.length")
    print("PASS reversible settings, immediate focus and hit testing, edition controls, reduced motion, disposal")


if __name__ == "__main__":
    package = Path(sys.argv[1]).resolve()
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        fixture = Path(folder) / "workspace-motion.html"
        fixture.write_text(FIXTURE, encoding="utf8")
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width":1440, "height":800}, reduced_motion="no-preference")
        page.context.set_offline(True)
        page.set_default_timeout(5000)
        exercise(page, fixture, load(package, Path(folder)))
        browser.close()
