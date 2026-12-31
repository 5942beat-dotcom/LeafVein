"""Offline simulation of desktop history fetch and inert virtual list measurement."""
from pathlib import Path
from tempfile import TemporaryDirectory
import sys

from playwright.sync_api import sync_playwright

from navigation import SHELL, install, load

PAGE = SHELL + """
<style>.invisible { visibility:hidden } .contents { display:contents }</style>
<script>
const dom = () => document.getElementById('leafvein-layout').shadowRoot;
const waiting = () => dom().querySelector('.thread-opening');
const state = () => window.__CODEX_DREAM_SKIN_STATE__;
const view = i => pages[i].querySelector('.lane');
const frame = () => new Promise(r=>requestAnimationFrame(()=>r(performance.now())));
const start = (i,silent) => {
  const pane=view(i);
  pane.parentElement.style.setProperty('--preview','380px');
  pane.querySelector('.thread-scroll-container')?.remove();
  pane.insertAdjacentHTML('afterbegin',silent?'<span data-thread-opening-pending hidden></span>':
    '<div role="status" class="sr-only" data-thread-opening-pending></div>');
  const editor=pane.querySelector('.composer-surface-chrome');
  editor.innerHTML='<textarea>Draft</textarea>';
  select(i);
};
const measure = i => {
  view(i).insertAdjacentHTML('afterbegin','<div class="thread-scroll-container">'+
    '<div data-thread-user-message-navigation-content><div class="invisible contents" aria-busy="true" inert>'+
    '<article data-turn-key="1" data-local-conversation-final-assistant><p>First batch</p></article></div></div></div>');
};
const ready = i => {
  const box=view(i).querySelector('[inert]');
  box.className='contents';
  box.removeAttribute('aria-busy');
  box.removeAttribute('inert');
  view(i).querySelector('[data-thread-opening-pending]').remove();
};
</script>"""


def exercise(page, fixture, script):
    install(page, fixture, script)
    page.evaluate("""() => {
        pages[0].querySelector('.preview').insertAdjacentHTML('beforeend',
          '<div data-viewer-placement><span hidden data-thread-opening-pending></span></div>');
        start(1,true);select(0)
    }""")
    page.wait_for_timeout(175)
    assert page.evaluate("!waiting()")
    for i,delay in [(1,717),(2,467)]:
        page.evaluate("i=>i===1?select(i):start(i,false)",i)
        page.wait_for_function("waiting()?.getClientRects().length")
        assert page.evaluate("""i=>{
          const box=view(i).getBoundingClientRect(), note=waiting().getBoundingClientRect();
          const label=view(i).querySelector('[data-thread-opening-pending]');
          return waiting().getAttribute('aria-hidden')==='true' && (label.hidden||label.getAttribute('role')==='status')
            && getComputedStyle(waiting()).pointerEvents==='none' && note.width>0
            && note.left>=box.left && note.right<=box.right;
        }""",i)
        page.wait_for_timeout(delay-180)
        page.evaluate("i=>measure(i)",i)
        page.wait_for_function("waiting() && getComputedStyle(current().querySelector('article')).visibility==='hidden'")
        page.wait_for_timeout(30)
        count=page.evaluate("state().metrics.partPasses")
        page.evaluate("""async i=>{
          const wrapper=view(i).querySelector('[inert]');
          for(let n=0;n<6;n++){
            wrapper.insertAdjacentHTML('beforeend','<article data-turn-key data-virtualized-turn></article>');
            await new Promise(r=>setTimeout(r,22));
          }
        }""",i)
        assert page.evaluate("!!waiting() && state().metrics.partPasses") == count
        assert page.evaluate("""async i=>{
          const draft=view(i).querySelector('textarea');
          draft.focus();draft.setSelectionRange(1,3);
          ready(i);
          await frame();
          const text=view(i).querySelector('article p');
          return !waiting() && getComputedStyle(text).visibility==='visible' &&
            text.getBoundingClientRect().height>0 && document.activeElement===draft &&
            draft.value==='Draft' && draft.selectionStart===1 && draft.selectionEnd===3
        }""",i)
        page.wait_for_function("current().querySelector('article').dataset.dsPart==='message'",timeout=550)
    # Reuse the same set of roles across a pure page flip, then change it.
    page.evaluate("()=>view(1).insertAdjacentHTML('beforeend','<div role=dialog></div>')")
    page.wait_for_timeout(150)
    assert page.evaluate("!state().scope.overlay")
    page.evaluate("select(1)")
    page.wait_for_function("state().scope.overlay")
    page.evaluate("view(1).querySelector('[role=dialog]').removeAttribute('role')")
    page.wait_for_function("!state().scope.overlay")
    # An inserted subtree can introduce new shell controls and overlay roles
    # long after the cached pages have settled. Removing its ancestor must
    # also drop the old landmarks without another navigation.
    page.evaluate("""()=>{
      const box=document.createElement('section');
      box.id='controls';
      box.innerHTML='<header class="app-header-tint"></header><input name="appearance-theme"><div role="menu"></div>';
      document.documentElement.append(box);
    }""")
    page.wait_for_function("""() => state().scope.overlay && state().scope.baseState==='settings' &&
      document.querySelector('#controls header').dataset.dsPart==='header'""")
    page.evaluate("document.getElementById('controls').remove()")
    page.wait_for_function("!state().scope.overlay && state().scope.baseState==='thread'")
    page.evaluate("start(2,true)")
    page.wait_for_function("!!waiting()")
    page.evaluate("select(1)")
    page.wait_for_function("!waiting()")
    page.evaluate("select(2)")
    page.wait_for_function("!!waiting()")
    page.evaluate("state().cleanup()")
    assert page.evaluate("!document.getElementById('leafvein-layout') && !renderErrors.length")
    print('PASS native pending status, first-frame removal, inert measurement, active roles, preview, focus and cleanup')


if __name__ == '__main__':
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        fixture = Path(temp) / 'opening.html'
        fixture.write_text(PAGE, encoding='utf8')
        browser = pw.chromium.launch()
        page = browser.new_page(viewport=dict(width=1680,height=920),reduced_motion='no-preference')
        page.context.set_offline(True)
        page.set_default_timeout(3500)
        exercise(page, fixture, load(Path(sys.argv[1]).resolve(),Path(temp)))
        browser.close()
