"""Exercise the gap before a native loader, then its inert list and first paint."""
from pathlib import Path
import json
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

from motion import ROWS
from navigation import install, load
from thread_arrival import PAGE

SCENE = PAGE.replace('</aside>', ROWS + """
<div data-app-action-sidebar-thread-row data-app-action-sidebar-thread-active="false">
  <a data-interactive-row-link href="#local"><span id="thread-title">Linked title</span></a>
  <button data-interactive-row-button id="thread-open">Open</button>
  <a href="#details" id="details">Details</a>
  <button data-interactive-row-button aria-expanded="false" id="expand">Expand</button>
</div></aside>""") + """
<script>
document.querySelector('aside').addEventListener('click',e=>e.preventDefault());
const wait=t=>new Promise(r=>setTimeout(r,t));
const sampleWait=()=>{
  const label=waiting();
  if(!label)return null;
  const rect=label.getBoundingClientRect(),css=getComputedStyle(label);
  return {left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,
          opacity:Number(css.opacity),inert:css.pointerEvents==='none'&&label.getAttribute('aria-hidden')==='true'};
};
const events=[];
document.querySelector('#other').addEventListener('click',()=>{
  events.push(!!waiting());
  // A real selection can update the list before the route is committed.
  document.querySelector('aside').append(document.createElement('div'));
});
const emptyShell=()=>{
  const page=view(1);
  page.querySelector('.thread-scroll-container')?.remove();
  page.parentElement.style.setProperty('--preview','380px');
  page.querySelector('.composer-surface-chrome').innerHTML='<textarea>Draft</textarea>';
  select(1);
};
const markShell=()=>view(1).insertAdjacentHTML('afterbegin','<span hidden data-thread-opening-pending></span>');
const thread=()=>view(1).querySelector('.thread-scroll-container');
const loader=()=>view(1).querySelector('[data-thread-opening-pending]');
const statusInside=()=>{
  const label=sampleWait(), box=view(1).getBoundingClientRect();
  return !!label && label.inert && label.opacity>0 && label.left>=box.left && label.right<=box.right &&
    label.top>=box.top && label.bottom<box.bottom;
};
</script>"""


def departures(page):
    # Old content can disappear without any active-page or loader mutation.
    # Keep a hidden history ahead of the live row to catch stale anchors.
    for target, change in [('#other', 'detach'), ('#thread-title', 'empty'), ('#thread-open', 'hidden'),
                           ('#thread-title', 'virtual'), ('#other', 'wrappers')]:
        page.locator(target).click()
        result = page.evaluate("""async change=>{
          const lane=view(0), host=lane.querySelector('.thread-scroll-container');
          const row=host.querySelector('article:not([hidden])');
          if(change==='detach')host.remove();
          if(change==='empty')host.replaceChildren();
          if(change==='hidden')row.hidden=true;
          if(change==='virtual'){
            row.dataset.virtualizedTurn='';row.className='absolute';row.style.top='-4000px';
          }
          if(change==='wrappers')host.innerHTML='<div data-turn-key="pending"><div><div></div></div></div>';
          await frame();
          const label=sampleWait(),box=lane.getBoundingClientRect();
          const body=label&&label.inert&&label.opacity>0&&label.top>box.top+70&&
            label.left>=box.left&&label.right<=box.right;
          host.innerHTML='<article hidden data-message-author-role="assistant">Old</article>'+
            '<article data-message-author-role="assistant"><p>New</p></article>';
          if(!host.isConnected)lane.prepend(host);
          await frame();
          return {body,cleared:!waiting()};
        }""", change)
        assert result == {'body': True, 'cleared': True}, (target, change, result)


def exercise(page, file, payload):
    install(page, file, payload)
    page.locator('#active').click()
    page.locator('#menu').click()
    page.locator('#pin').click()
    page.locator('#details').click()
    page.locator('#expand').click()
    page.locator('#thread-title').click(modifiers=['Shift'])
    page.locator('#other').click(modifiers=['Control'])
    page.evaluate("document.getElementById('other').click()")
    assert not page.evaluate("waiting() || events.some(Boolean)")
    page.wait_for_timeout(160)
    page.evaluate("events.length=0; window.initialPasses=state().metrics.partPasses")
    page.locator('#other').click()
    result = page.evaluate("""async()=>{
      // A slow route can leave the previous messages visible past the
      // normal sidebar scan. A second shell reconciliation can come first.
      await wait(155);
      const outgoing=sampleWait()?.opacity>0;
      view(2).dataset.appShellActivePage='true';
      await frame();await frame();
      const heldBeforeSwitch=sampleWait()?.opacity>0;
      emptyShell();
      await frame();await wait(110);
      const early=statusInside(), beforeMarker=state().metrics.partPasses-initialPasses;
      markShell();await frame();await frame();
      const confirmed=statusInside();
      const editor=view(1).querySelector('textarea');
      editor.focus();editor.setSelectionRange(1,4);
      // A pending placeholder can be removed while the list remains inert.
      measure(1);await frame();await frame();
      const batch=thread().querySelector('[inert]');
      batch.prepend(Object.assign(document.createElement('div'),{className:'spacer'}));
      batch.firstChild.setAttribute('data-turn-key','x');
      loader().remove();await frame();await frame();
      const handoff=statusInside();
      for(let j=0;j<5;j++){
        const node=document.createElement('article');
        node.setAttribute('data-turn-key',String(j));node.setAttribute('data-virtualized-turn','');
        batch.append(node);await wait(22);
      }
      const during=state().metrics.partPasses-initialPasses;
      const before=getComputedStyle(thread().querySelector('p')).visibility;
      batch.className='contents';batch.removeAttribute('aria-busy');batch.removeAttribute('inert');
      await frame();
      const ready=!waiting()&&getComputedStyle(thread().querySelector('p')).visibility==='visible';
      return {request:events[0],outgoing,heldBeforeSwitch,early,beforeMarker,confirmed,handoff,during,before,ready,
              draft:document.activeElement===editor&&editor.value==='Draft'&&editor.selectionStart===1&&editor.selectionEnd===4};
    }""")
    print(json.dumps(result), flush=True)
    assert result['outgoing'] and result['heldBeforeSwitch'], result
    assert result['request'] and result['early'] and result['confirmed'] and result['handoff'], result
    assert result['beforeMarker'] == result['during'] == 0, result
    assert result['before'] == 'hidden' and result['ready'] and result['draft']
    page.wait_for_function("thread().querySelector('article').dataset.dsPart==='message'",timeout=500)
    # Same-frame arrivals do not retain a label. A cancelled request must
    # not attach to a later page or remain on top of a dialog.
    page.locator('#other').click()
    page.evaluate("select(0)")
    assert page.evaluate("async()=>{await frame();return !waiting()}")
    page.locator('#other').click()
    page.keyboard.press('Escape')
    assert page.evaluate("!waiting()")
    page.locator('#other').click()
    page.wait_for_function("!waiting()",timeout=1500)
    departures(page)
    # The common local frame exposes its active inner page before the
    # native fallback registers. Keep the indicator inside its split.
    page.evaluate("""()=>{
      const main=current(),first=main.querySelector('.lane');
      pages[0].setAttribute('data-app-shell-shared-local-frame','');
      first.dataset.appShellActivePage='true';
      const empty=window.empty=document.createElement('div');
      empty.className='lane';empty.dataset.appShellActivePage='false';
      empty.style.right='820px';main.append(empty);
      document.querySelector('#other').parentElement.tabIndex=0;
    }""")
    page.locator('[role=button][data-app-action-sidebar-thread-active=false]').focus()
    page.keyboard.press('Enter')
    result = page.evaluate("""async()=>{
      current().querySelector('.lane').dataset.appShellActivePage='false';
      empty.dataset.appShellActivePage='true';
      await frame();await frame();
      const label=sampleWait(),rect=empty.getBoundingClientRect();
      const centered=label && Math.abs(label.left+label.right-rect.left-rect.right)<2 &&
        label.left>=rect.left && label.right<=rect.right && label.bottom>rect.top+80;
      const scroller=route().querySelector('.thread-scroll-container');
      const message=scroller.firstElementChild;
      message.remove();empty.append(scroller);
      await frame();await frame();
      const held=!!waiting();
      scroller.append(message);
      await frame();
      return centered&&held&&!waiting();
    }""")
    assert result
    # A previous marker must not consume the intent for a second click.
    # The shared frame can have a contents portal ahead of its real panel.
    page.evaluate("""()=>{
      select(0);
      const main=current();
      const portal=document.createElement('div');
      portal.style.display='contents';portal.dataset.appShellActivePage='true';
      main.prepend(portal);
      empty.setAttribute('data-app-shell-focus-area','main');
    }""")
    page.locator('#other').click()
    assert page.evaluate("""async()=>{
      empty.replaceChildren();
      empty.insertAdjacentHTML('afterbegin','<div style="height:0"><span hidden data-thread-opening-pending></span></div>');
      await frame();await frame();
      const box=empty.getBoundingClientRect(),w=sampleWait();
      return w&&w.opacity>0&&Math.abs(w.left+w.right-box.left-box.right)<2&&w.bottom<box.bottom;
    }""")
    page.locator('#other').click()
    assert page.evaluate("""async()=>{
      await frame();
      const held=sampleWait()?.opacity>0;
      empty.replaceChildren();
      const lane=window.activeLane=document.createElement('div');
      lane.className='thread-scroll-container';
      lane.innerHTML='<div data-thread-user-message-navigation-content>'+
        '<div hidden><div data-turn-key="held"><p>Cached</p></div></div>'+
        '<div data-virtualized-turn class="absolute" style="top:4000px"><div data-turn-key="stored"><p>Away</p></div></div>'+
        '<div data-virtualized-turn></div></div>';
      empty.append(lane);
      await frame();await frame();
      return held&&sampleWait()?.opacity>0;
    }""")
    assert page.evaluate("""async()=>{
      const slot=activeLane.querySelector('[data-virtualized-turn].absolute');
      slot.style.top='';slot.classList.remove('absolute');
      await frame();
      return !waiting()&&slot.querySelector('p').getBoundingClientRect().height>0;
    }""")
    # A press without a click is reversible. It must never create a label.
    page.locator('#other').hover()
    page.mouse.down()
    assert page.evaluate("dom().querySelector('.thread-track[data-pressed]')&&!waiting()")
    page.mouse.move(1100,500)
    page.mouse.up()
    assert page.evaluate("!dom().querySelector('.thread-track[data-pressed]')&&!waiting()")
    page.emulate_media(reduced_motion='reduce')
    page.locator('#other').click()
    assert page.evaluate("!waiting()")
    page.evaluate("state().cleanup()")
    assert page.evaluate("!document.getElementById('leafvein-layout') && !renderErrors.length"), page.evaluate("renderErrors")


if __name__ == '__main__':
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        fixture = Path(temp) / 'first.html'
        fixture.write_text(SCENE, encoding='utf8')
        browser = pw.chromium.launch()
        page = browser.new_page(viewport=dict(width=1680, height=920), reduced_motion='no-preference')
        page.context.set_offline(True)
        page.set_default_timeout(3200)
        exercise(page, fixture, load(Path(sys.argv[1]).resolve(), Path(temp)))
        browser.close()
        print('PASS first-open feedback, scheduler, measurement, visible content, focus, cancellation and cleanup')
