"""Offline renderer regression for cached conversations and the preview splitter.

Run python tests/navigation.py [package-directory]. No desktop connection.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


SHELL = """<!doctype html><meta charset=utf-8>
<style>
body {margin:0;font:14px/1.6 system-ui}
aside {position:fixed;inset:36px auto 0 0;width:320px}
[data-app-shell-active-page=false] {display:none}
[data-app-shell-page-surface] {isolation:isolate}
[data-app-shell-surface-backing] {position:fixed;inset:36px 0 0 320px}
[data-app-shell-surface-backing]::before {content:"";position:absolute;inset:0;z-index:-1;background:white}
main {position:fixed;inset:36px 0 0 320px;isolation:isolate;overflow:hidden}
header {height:46px;border-bottom:1px solid #ddd}
.lane {position:absolute;inset:46px var(--preview,0px) 0 0}
.thread-scroll-container {position:absolute;inset:0;overflow:auto}
article,.composer-surface-chrome {width:min(736px,100% - 32px);margin:auto}
article {margin-top:44px}
.composer-surface-chrome {position:absolute;inset:auto 0 16px;height:96px;background:white;
 border:1px solid #ddd;border-radius:18px;box-sizing:border-box}
.preview {position:absolute;inset:0 0 0 auto;width:var(--preview,0px);background:#edf2ef}
</style>
<aside class=app-shell-left-panel></aside>
<template><section data-app-shell-active-page=false>
<div data-app-shell-page-surface=true><div data-app-shell-surface-backing=true></div>
<main data-app-shell-main-surface><header class=app-header-tint></header><div class=lane>
<div class=thread-scroll-container><article data-message-author-role=assistant>Conversation</article></div>
<div class=composer-surface-chrome></div></div><div class=preview></div></main>
</div></section></template>
<script>
window.renderErrors=[];
window.addEventListener('error',e=>renderErrors.push(e.message));
const route=()=>document.querySelector('template').content.firstElementChild.cloneNode(true);
const pages=[route(),route(),route()];
document.body.append(...pages);
pages[0].dataset.appShellActivePage='true';
const current=()=>document.querySelector('[data-app-shell-active-page=true] main');
function select(i){
  current().closest('[data-app-shell-active-page]').dataset.appShellActivePage='false';
  pages[i].dataset.appShellActivePage='true';
}
const carrier=()=>document.getElementById('leafvein-print');
function sample(){
  const main=current(), art=carrier(), logo=getComputedStyle(art,'::before'), print=getComputedStyle(art,'::after');
  const paper=art.querySelector('.lv-paper');
  const meter=art.querySelector('.rl09-stats');
  const rect=node=>{const b=node?.getBoundingClientRect();return b?[b.left,b.right,b.width]:null};
  const root=document.getElementById('leafvein-layout').shadowRoot;
  const ink=s=>s.content!=='none'&&s.backgroundImage!=='none'&&+s.opacity>0;
  return {
    logo:ink(logo),width:parseFloat(logo.width)||0,position:logo.transform,alpha:logo.opacity,
    entry:art.hasAttribute('data-rl09-entry')||logo.animationName!=='none',
    paper:paper&&getComputedStyle(paper).backgroundColor,
    meter:rect(meter),count:document.querySelectorAll('.rl09-usage').length,
    trigger:rect(root.getElementById('lv-trigger')),lane:rect(main.querySelector('.lane')),
    text:rect(main.querySelector('.composer-surface-chrome')),
    edge:art.getBoundingClientRect().right-parseFloat(print.right),portrait:ink(print)?parseFloat(print.width):0,
    left:art.getBoundingClientRect().left+parseFloat(logo.left)
  };
}
const tick=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(sample())));
async function switches(){
  const frames=[];
  for(const i of [1,0,2,1,2,0]){
    select(i);
    for(let j=0;j<3;j++)frames.push(await tick());
  }
  return frames;
}
async function swap(){
  const frames=[],main=current(),lane=main.querySelector('.lane');
  const old=lane.querySelector('.thread-scroll-container');
  old.remove();
  for(let i=0;i<8;i++)frames.push(await tick());
  lane.prepend(old.cloneNode(true));
  frames.push(await tick());
  const fresh=route().querySelector('main');
  fresh.style.setProperty('--preview',main.style.getPropertyValue('--preview'));
  const thread=fresh.querySelector('.thread-scroll-container');
  thread.remove();
  main.replaceWith(fresh);
  frames.push(await tick());
  fresh.querySelector('.lane').prepend(thread);
  frames.push(await tick());
  return frames;
}
</script>"""


def load(base, temp, meter=True, theme_dir=None):
    node = base / "runtime/node.exe"
    result = subprocess.run(
        [str(node) if node.exists() else "node", "--input-type=module", "-e",
         "import {loadPayload} from './engine/scripts/injector.mjs';"
         "process.stdout.write((await loadPayload(process.argv[1])).payload)", str(theme_dir or "./themes")],
        cwd=base, check=True, capture_output=True, encoding="utf8",
        env={**os.environ, "NODE_OPTIONS": "", "LOCALAPPDATA": str(temp / "profile"),
             "DREAMSKIN_COMPAT_PROFILE": "0", "LEAFVEIN_USAGE_CLI": "test" if meter else ""})
    return result.stdout


def install(page, fixture, payload, mode="off"):
    page.goto(fixture.resolve().as_uri())
    page.evaluate("""mode => localStorage.setItem('leafvein.startup.v1',
        JSON.stringify({mode,sound:false,volume:45}))""", mode)
    page.evaluate(payload)
    if mode == "trace":
        page.wait_for_function("carrier().dataset.rl09Entry==='play'")
        page.wait_for_function("!carrier().hasAttribute('data-rl09-entry')")
    page.wait_for_function("!!document.getElementById('leafvein-layout') && sample().logo")
    page.evaluate("""() => window.__CODEX_DREAM_SKIN_STATE__.rl09Usage?.paint({
        status:'ready',at:Date.now(),week:{remaining:7}})""")
    page.wait_for_timeout(200)


def verify_collapsed_sidebar(page, base, fixture, payload):
    """Verify a restored read-only thread and a new chat without navigation."""
    node = base / "runtime/node.exe"
    scripts = subprocess.run(
        [str(node) if node.exists() else "node", "--input-type=module", "-e", """
        import {earlyPayloadFor,verifySession} from './engine/scripts/injector.mjs';
        const client={
          send:async()=>({windowId:1,bounds:{width:567,height:673,windowState:'normal'}}),
          evaluate:async value=>value,
        };
        console.log(JSON.stringify([earlyPayloadFor("window.readyForTheme=true","test"),
          await verifySession(client,'a'.repeat(32))]));
        """], cwd=base, check=True, capture_output=True, encoding="utf8",
        env={**os.environ, "NODE_OPTIONS": ""})
    # Only the app URL is simulated. Chromium measures the actual fixture DOM.
    early, verify = json.loads(scripts.stdout)
    page.set_viewport_size({"width": 567, "height": 673})
    page.goto(fixture.resolve().as_uri())
    page.evaluate("""() => {
        document.querySelector('aside').remove();
        document.querySelectorAll('.composer-surface-chrome').forEach(e=>e.remove());
        current().style.left='0';
        localStorage.setItem('leafvein.startup.v1',JSON.stringify({mode:'off'}));
    }""")

    def check(script, route=""):
        url = json.dumps("app://-/index.html" + route)
        return page.evaluate(f"() => {{const location=new URL({url});return {script}}}")

    check(early)
    assert not page.evaluate("!!window.readyForTheme")
    page.evaluate("current().querySelector('header').dataset.testid='app-shell-header-context-menu-surface'")
    check(early, "?initialRoute=%2Favatar-overlay")
    assert not page.evaluate("!!window.readyForTheme")
    # A new-document registration runs for embedded frames too. A DOM that
    # resembles a workspace is insufficient, even on an app:// URL.
    for url in ('app://-/viewer.html','app://tools/index.html','https://example.test/'):
        page.evaluate(f"() => {{const location=new URL({json.dumps(url)});return {early}}}")
        assert not page.evaluate("!!window.readyForTheme"), url
    page.evaluate("""()=>{
        const frame=document.createElement('iframe');
        document.body.append(frame);
        frame.contentDocument.body.innerHTML='<aside class="app-shell-left-panel"></aside><main data-app-shell-main-surface></main>';
    }""")
    frame = page.frames[-1]
    assert frame.parent_frame == page.main_frame
    frame.evaluate(f"() => {{const location=new URL('app://-/index.html');return {early}}}")
    assert frame.evaluate("""() => !window.readyForTheme &&
        !Object.hasOwn(window,'__CODEX_DREAM_SKIN_EARLY_GENERATION__')""")
    page.evaluate("document.querySelector('iframe').remove()")
    check(early)
    assert page.evaluate("!!window.readyForTheme")
    page.evaluate(payload)
    page.wait_for_function("!!document.getElementById('leafvein-layout')")
    assert check(verify)["pass"]
    page.evaluate("current().querySelector('header').hidden=true")
    assert not check(verify)["readiness"]["structurePass"]
    page.evaluate("""() => {
        current().querySelector('header').hidden=false;
        current().querySelector('.thread-scroll-container').remove();
    }""")
    assert not check(verify)["readiness"]["structurePass"]

    page.evaluate("""() => {
        current().querySelector('.lane').innerHTML=
          '<div style="position:absolute;inset:0" role="main"><i data-testid="home-icon"></i></div>' +
          '<div class="composer-surface-chrome"></div>';
    }""")
    page.wait_for_function("window.__CODEX_DREAM_SKIN_STATE__.scope.baseState === 'home'")
    assert check(verify)["pass"]
    page.evaluate("current().querySelector('.composer-surface-chrome').style.bottom='-80px'")
    assert not check(verify)["pass"]


def verify_updates(page):
    # The native top fade is transparent only while it contains no elements.
    # It must follow the DOM immediately without tagging every message ancestor.
    fade = page.evaluate("""() => {
        const el=document.createElement('div');
        el.setAttribute('data-app-shell-main-content-top-fade','');
        el.style.backgroundColor='rgb(1, 2, 3)';
        current().append(el);
        const color=()=>getComputedStyle(el).backgroundColor;
        const before=color();
        el.append(document.createElement('span'));
        const during=color();
        el.replaceChildren();
        const after=color();
        el.remove();
        return [before,during,after];
    }""")
    assert fade == ["rgba(0, 0, 0, 0)", "rgb(1, 2, 3)", "rgba(0, 0, 0, 0)"], fade
    page.evaluate("""() => {
        const span=document.createElement('span');
        span.textContent='Ready';
        current().querySelector('article').append(span);
    }""")
    page.wait_for_timeout(220)
    passes = page.evaluate("""async () => {
        const metrics=window.__CODEX_DREAM_SKIN_STATE__.metrics;
        const start=metrics.partPasses;
        const text=current().querySelector('article span');
        for(let i=0;i<8;i++){
            text.textContent='Streaming '+i;
            await new Promise(r=>setTimeout(r,16));
        }
        await new Promise(r=>setTimeout(r,180));
        return metrics.partPasses-start;
    }""")
    assert passes == 0, passes
    # A real replacement, including a composer hosted outside main, is still
    # recognized. Ignore the identical controls on the cached background pages.
    page.evaluate("""() => {
        const editor=current().querySelector('.composer-surface-chrome');
        editor.remove();
        const next=document.createElement('div');
        next.className=editor.className;
        next.innerHTML='<div class="_footer_sample"></div>';
        current().parentElement.append(next);
    }""")
    page.wait_for_function("""() =>
        document.querySelector('[data-app-shell-active-page=true] > [data-app-shell-page-surface] > [data-ds-part=composer] > [data-ds-part=composer-toolbar]') &&
        !document.querySelector('[data-app-shell-active-page=false] [data-ds-part=composer]')""")
    page.evaluate("""() => current().querySelector('.lane').append(
        current().parentElement.querySelector(':scope > .composer-surface-chrome'))""")
    page.wait_for_function("""() =>
        current().querySelector('.lane > [data-ds-part=composer] > [data-ds-part=composer-toolbar]')""")
    assert page.locator('[data-app-shell-active-page=false] [data-ds-part=message]').count() == 0


def verify_paint(page, meter):
    # A native backing can cover the entire print even when opacity and geometry
    # look right. Each piece must actually change the pixels in its own gutter.
    pieces = [("::before", 340, 95, 420, 120), ("::after", 1745, 300, 410, 540)]
    if meter:
        pieces.append((" > .rl09-usage", 340, 225, 400, 235))
    for selector, x, y, width, height in pieces:
        clip = dict(x=x, y=y, width=width, height=height)
        painted = page.screenshot(clip=clip, scale="css")
        hidden = page.screenshot(clip=clip, scale="css",
                                 style="#leafvein-print" + selector + " {visibility:hidden!important}")
        assert painted != hidden, f"No visible pixels for {selector}"


def verify_shared_frame(page, meter):
    """New local threads share a frame. Its active lane lives inside main."""
    page.evaluate("""() => {
        const frame=route(), main=frame.querySelector('main'), lane=main.querySelector('.lane');
        frame.dataset.appShellSharedLocalFrame='true';
        const wrapper=document.createElement('div');
        main.replaceWith(wrapper); wrapper.append(main);
        lane.dataset.appShellActivePage='true';
        lane.querySelector('.thread-scroll-container').outerHTML=
            '<div role="main" style="position:absolute;inset:0"><i data-testid="home-icon"></i></div>';
        document.body.append(frame);
        pages[0].dataset.appShellActivePage='false';
        frame.removeAttribute('data-app-shell-active-page');
    }""")
    frame = page.locator('[data-app-shell-shared-local-frame]')
    page.wait_for_function("""() => !!document.querySelector(
        '[data-app-shell-shared-local-frame] main[data-ds-part=main] [data-ds-part=home]')""")
    verify_paint(page, meter)
    # Sending the first message replaces only the inner page. No new print,
    # repeated entrance or independent background should be needed.
    frame.evaluate("""f => {
        const old=f.querySelector('.lane'), thread=route().querySelector('.lane');
        old.dataset.appShellActivePage='false';
        thread.dataset.appShellActivePage='true';
        old.after(thread);
    }""")
    page.wait_for_function("""() => !!document.querySelector(
        '[data-app-shell-shared-local-frame] main[data-ds-part=main] [data-ds-part=thread]')""")
    assert page.evaluate("carrier()===firstPrint && !carrier().hasAttribute('data-rl09-entry')")
    verify_paint(page, meter)
    frame.evaluate("""f => {
        f.dataset.appShellActivePage='false';
        pages[0].dataset.appShellActivePage='true';
    }""")
    page.wait_for_function("current()?.dataset.dsPart==='main'")
    assert frame.locator('[data-app-shell-surface-backing]').evaluate(
        "el=>getComputedStyle(el,'::before').backgroundColor") == "rgb(255, 255, 255)"
    frame.evaluate("f=>f.remove()")


def verify_image_preview(page):
    # A native top-layer dialog would hide the stacking bug by itself.
    def trigger():
        return page.evaluate("""async () => {
            await tick();
            const root=document.getElementById('leafvein-layout').shadowRoot;
            const tab=root.getElementById('lv-trigger');
            if(!tab.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return null;
            const {left,top,width,height}=tab.getBoundingClientRect();
            const x=left+width/2,y=top+height/2;
            return [x,y,width,height,tab.contains(root.elementFromPoint(x,y))];
        }""")

    original = trigger()
    assert original and original[2] >= 23 and original[3] > 0 and original[4], original
    x, y = original[:2]
    # Some hosts use a labelled navigation element as the sidebar. Its
    # retained image viewer must not hide the live thread's settings.
    page.evaluate("""() => {
        window.savedSidebar=document.querySelector('aside.app-shell-left-panel');
        savedSidebar.remove();
        const nav=document.createElement('nav');
        nav.ariaLabel='Threads';
        nav.id='fallback-sidebar';
        nav.innerHTML='<div class="codex-dialog" role="dialog" data-state="open"><div data-image-viewer-canvas></div></div>';
        current().before(nav);
    }""")
    page.wait_for_selector('#fallback-sidebar[data-ds-part="sidebar"]', state="attached")
    assert trigger() == original
    page.evaluate("""() => {
        document.querySelector('#fallback-sidebar').remove();
        document.body.prepend(savedSidebar);
        delete window.savedSidebar;
    }""")
    page.wait_for_selector('aside[data-ds-part="sidebar"]', state="attached")
    page.evaluate("""() => {
        const panel=current().querySelector('.preview');
        panel.dataset.viewerPlacement='panel';
        panel.innerHTML='<div class="codex-dialog" role="dialog" data-state="open"><div data-image-viewer-canvas></div></div>';
    }""")
    assert trigger() == original
    page.evaluate("""() => {
        document.body.insertAdjacentHTML('beforeend',`<div class="codex-dialog" role="dialog"
            data-state="open" aria-modal="true" style="position:fixed;inset:0;z-index:50">
            <img alt="Account avatar"></div>`);
    }""")
    dialog = page.locator('body > div.codex-dialog')
    assert trigger() == original

    def covered():
        assert trigger() is None
        dialog.evaluate("el=>{el.hit=false;el.firstElementChild.onclick=()=>el.hit=true}")
        page.mouse.click(x, y)
        assert dialog.evaluate("el=>el.hit")

    def restored():
        assert trigger() == original
        page.mouse.click(x, y)
        assert page.locator('#lv-settings[open] .dock').is_visible()
        page.keyboard.press('Escape')

    dialog.evaluate("""el=>{
        el.removeAttribute('aria-modal');
        el.innerHTML='<div data-testid="image-preview-dismiss-area" style="position:absolute;inset:0"><img alt="First"></div>';
    }""")
    covered()
    dialog.evaluate("""el=>{
        el.innerHTML='<div data-image-viewer-canvas style="position:absolute;inset:0"><img alt="Next"></div>';
    }""")
    covered()
    # A full-window portal need not trap focus. A hidden page must not suppress the tab.
    dialog.evaluate("""el=>{
        el.setAttribute('aria-modal','false');
        el.classList.add('fixed');
        el.innerHTML='<div data-image-preview-toolbar style="position:absolute;inset:0"></div>';
    }""")
    covered()
    dialog.evaluate("el=>el.hidden=true")
    assert trigger() == original
    dialog.evaluate("el=>el.hidden=false")
    covered()
    # The closing surface can remain mounted with its image still inside.
    dialog.evaluate("el=>el.dataset.state='closed'")
    restored()
    dialog.evaluate("el=>el.dataset.state='open'")
    covered()
    # Retained image previews may be hidden by their route alone. Reuse
    # the same dialog across a parent page flip and an inner page flip.
    dialog.evaluate("""el=>{
        const container=document.createElement('div');
        container.id='viewer-route';
        container.dataset.appShellActivePage='false';
        document.body.append(container);
        container.append(el);
    }""")
    dialog = page.locator('#viewer-route > div.codex-dialog')
    assert trigger() == original
    dialog.evaluate("el=>el.parentElement.dataset.appShellActivePage='true'")
    covered()
    dialog.evaluate("""el=>{
        const page=document.createElement('div');
        page.dataset.appShellActivePage='false';
        page.append(el.firstElementChild);
        el.append(page);
    }""")
    assert trigger() == original
    dialog.evaluate("el=>el.firstElementChild.dataset.appShellActivePage='true'")
    covered()
    dialog.evaluate("el=>el.remove()")
    page.evaluate("document.getElementById('viewer-route').remove()")
    restored()
    page.evaluate("""() => {
        const panel=current().querySelector('.preview');
        panel.replaceChildren();
        delete panel.dataset.viewerPlacement;
    }""")


def validate(page, meter=True):
    verify_updates(page)
    first = page.evaluate("sample()")
    assert first["logo"] and first["width"] > 400 and not first["entry"], first
    assert first["paper"] and first["paper"] != "rgba(0, 0, 0, 0)", first
    # The Japanese edition can show a local clock without any quota permission.
    show_clock = page.locator("#lv-show-timer")
    clock = bool(show_clock.count() and show_clock.is_checked())
    assert page.locator(".rl09-clock:visible").count() == int(clock)
    assert page.locator(".rl09-quota:visible").count() == int(meter)
    assert first["count"] == int(meter or clock), first
    if meter:
        assert first["meter"][2] > 150, first
    page.evaluate("window.firstPrint=carrier()")
    frames = page.evaluate("switches()") + page.evaluate("swap()")
    for frame in frames:
        assert frame == first, frame
    verify_paint(page, meter)
    page.evaluate("current().style.setProperty('--preview','885px')")
    page.wait_for_timeout(180)
    split = page.evaluate("sample()")
    assert split["logo"] and 40 < split["width"] <= 64, split
    assert split["left"] + split["width"] < split["text"][0], split
    if meter:
        assert 40 < split["meter"][2] and split["meter"][1] < split["text"][0], split
    assert split["text"][1] < split["trigger"][0] < split["trigger"][1] <= split["lane"][1], split
    art_right = split["edge"]
    assert split["portrait"] > 0 and split["text"][1] <= art_right - split["portrait"], split
    assert art_right <= split["lane"][1], split
    compact = page.evaluate("swap()")
    for frame in compact:
        assert frame == split, frame
    # A different conversation can have a different preview width. Check
    # the actual first frame in both directions, including the settings dock.
    assert page.evaluate("async()=>{select(1);return await tick()}") == first
    assert page.evaluate("async()=>{select(0);return await tick()}") == split
    assert page.evaluate("""() => carrier()===firstPrint && carrier().parentElement===document.body &&
        getComputedStyle(carrier()).pointerEvents==='none' &&
        !document.querySelector('main .lv-paper, main .rl09-usage, main[data-lv-compact], main[style*="--lv-"]')""")
    # The retained page can change size while hidden. ResizeObserver runs
    # between animation callbacks and paint. Read the completed frame.
    changed = page.evaluate("""async()=>{
        const hidden=pages[1].querySelector('main');
        hidden.style.setProperty('--preview','885px');
        select(1);
        await tick(); const now=await tick();
        select(0); hidden.style.removeProperty('--preview');
        await tick(); return now;
    }""")
    assert changed == split, changed
    page.locator('#lv-trigger').click()
    dock = page.locator('#lv-settings .dock').bounding_box()
    assert dock and dock["x"] + dock["width"] <= split["lane"][1]
    page.keyboard.press("Escape")
    page.evaluate("current().style.setProperty('--preview','1130px')")
    page.wait_for_timeout(150)
    tiny = page.evaluate("sample()")
    assert not tiny["logo"] and not tiny["portrait"], tiny
    assert not tiny["meter"] or tiny["meter"][2] == 0, tiny
    assert tiny["trigger"][1] <= tiny["lane"][1], tiny
    # Multi-line messages can grow without resizing the conversation itself.
    # Keep the tab clear of the input, then return to its usual position.
    assert page.evaluate("""async()=>{
        const editor=current().querySelector('.composer-surface-chrome');
        const tab=document.querySelector('#leafvein-layout').shadowRoot.querySelector('#lv-trigger');
        const rect=()=>tab.getBoundingClientRect(), before=rect().top;
        editor.style.height='272px';
        await tick();await tick();
        const clear=rect().bottom<=editor.getBoundingClientRect().top-4 && rect().width>=23;
        editor.style.removeProperty('height');
        await tick();await tick();
        return clear && rect().top===before;
    }""")
    verify_image_preview(page)
    assert page.evaluate("tick()") == tiny
    # There is room for a few pixels at this width, but not a readable mark.
    partial = page.evaluate("""async()=>{
        current().style.setProperty('--preview','1045px');await tick();return await tick();
    }""")
    assert partial["lane"][2] == 830 and not partial["portrait"] and not partial["logo"], partial
    page.evaluate("current().style.removeProperty('--preview')")
    page.wait_for_timeout(180)
    assert page.evaluate("sample()") == first
    # A retained page last seen at full width can be reactivated in a
    # restored window much too small to fit either strip.
    original = page.viewport_size
    page.set_viewport_size({"width": 820, "height": 568})
    narrow = page.evaluate("async()=>{select(2); await tick(); return await tick()}")
    assert not narrow["logo"] and not narrow["portrait"] and not narrow["entry"], narrow
    assert narrow["trigger"][1] <= narrow["lane"][1], narrow
    assert not narrow["meter"] or narrow["meter"][2] == 0, narrow
    page.set_viewport_size(original)
    assert page.evaluate("async()=>{await tick();return await tick()}") == first
    assert page.evaluate("async()=>{select(0);await tick();return await tick()}") == first
    page.evaluate("""()=>{const m=route().querySelector('main');
      m.querySelector('.thread-scroll-container').outerHTML=
      '<div style="position:absolute;inset:0" role="main"><i data-testid="home-icon"></i></div>';
      current().replaceWith(m)}""")
    assert page.evaluate("tick()")["paper"] is None
    verify_paint(page, meter)
    verify_shared_frame(page, meter)
    assert page.evaluate("renderErrors") == [], page.evaluate("renderErrors")
    page.evaluate("window.__CODEX_DREAM_SKIN_STATE__.cleanup()")
    assert page.evaluate("""() => getComputedStyle(
        current().parentElement.querySelector('[data-app-shell-surface-backing]'),
        '::before').backgroundColor""") == "rgb(255, 255, 255)"
    assert page.locator('.rl09-usage,.lv-paper,#leafvein-print,#leafvein-layout,[data-lv-compact],[data-ds-part],[data-lv-boundary],[data-lv-inactive-viewer],'
                        'main[style*="--lv-"]').count() == 0
    return len(frames) + len(compact) + 2


if __name__ == "__main__":
    base = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[1]
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        fixture = Path(tmp) / "sample.html"
        fixture.write_text(SHELL, encoding="utf8")
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 2195, "height": 1187},
                                device_scale_factor=1.75, reduced_motion="no-preference")
        page.set_default_timeout(6000)
        page.context.set_offline(True)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)[:180]))
        n = 0
        # The release defaults to light even on a dark host. This test
        # exercises navigation under both host schemes, so opt in to follow.
        page.add_init_script("localStorage.setItem('leafvein.appearance.v1', JSON.stringify({mode:'follow'}))")
        for meter, scheme in [(True, "light"), (False, "dark")]:
            page.emulate_media(color_scheme=scheme)
            install(page, fixture, load(base, Path(tmp), meter), "trace" if meter else "off")
            assert page.evaluate("document.documentElement.dataset.dreamShell") == scheme
            n += validate(page, meter)
        verify_collapsed_sidebar(page, base, fixture, load(base, Path(tmp), False))
        assert not errors, errors
        browser.close()
        print(f"Cached and replaced conversations, {n} frames, split, settings and cleanup passed.")
