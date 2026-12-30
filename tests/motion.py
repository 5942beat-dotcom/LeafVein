"""Exercise LeafVein's motion preferences in generated, offline conversations."""
from pathlib import Path
from tempfile import TemporaryDirectory
import sys

from playwright.sync_api import expect, sync_playwright
from navigation import SHELL, install, load


ROWS = """
<div role="button" data-app-action-sidebar-thread-row data-app-action-sidebar-thread-active="true">
  <span id="active">Current</span>
</div>
<div role="button" data-app-action-sidebar-thread-row data-app-action-sidebar-thread-active="false">
  <span id="other">Other</span>
  <button id="menu">Menu</button>
  <span role="button" id="pin">Pin</span>
</div>
"""


def check(page, fixture, payload):
    def ui(name):
        return page.locator("#lv-" + name)

    def state():
        return page.evaluate("JSON.parse(localStorage.getItem('leafvein.startup.v1'))")

    def edit(name):
        # A page can show the new selection while the profile lock is pending.
        # Read the persisted record only after the UI confirms the save.
        ui(name).click()
        expect(page.locator("#leafvein-layout .saved")).to_have_text("偏好自动保存在本机", timeout=3200)

    def plays():
        return page.evaluate("plays.map(p=>p.where)")

    def observe():
        page.evaluate("""() => {
          window.root=document.querySelector('#leafvein-layout').shadowRoot;
          window.plays=[];
          const animate=Element.prototype.animate;
          Element.prototype.animate=function(...args){
            const result=animate.apply(this,args);
            if(this.classList.contains('thread-ray')){
              plays.push({animation:result,where:this.closest('header')?'menu':'pane'});
            }
            return result;
          };
        }""")

    def settle():
        page.evaluate("async()=>{await tick();await tick()}")

    install(page, fixture, payload)
    observe()
    expect(page.get_by_role("button", name="叶脉设置")).to_be_visible()
    assert ui("trigger").locator("svg.rhine").count() == 1
    # The legacy preference has no switchMotion field. Don't migrate on read.
    orig = state()
    assert "switchMotion" not in orig and orig["mode"] == "off"
    assert ui("switch-motion").is_checked()
    page.locator("#active").click()
    page.locator("#menu").click()
    page.locator("#pin").click()
    page.locator("#other").click(modifiers=["Control"])
    page.evaluate("document.getElementById('other').click()")
    assert plays() == []
    # A trusted click gets feedback before the route changes. No extra sweep
    # for its eventual mount, even if the app is slower than the effect.
    page.locator("#other").click()
    assert plays() == ["pane"]
    page.evaluate("plays[0].animation.finish()")
    page.evaluate("select(1)")
    settle()
    assert plays() == ["pane"]
    page.evaluate("""()=>{current().querySelector('article').append(' ...');
      const node=current().querySelector('.thread-scroll-container');node.replaceWith(node.cloneNode(true))}""")
    settle()
    assert plays() == ["pane"]
    page.keyboard.press("Control+Tab")
    page.evaluate("select(2)")
    settle()
    assert plays() == ["pane", "pane"]
    page.evaluate("""async()=>{for(const i of [1,2,0,1]){select(i);await tick()}}""")
    assert len(plays()) == 2 and not page.evaluate("sample().entry")
    page.evaluate("current().style.setProperty('--preview','710px')")
    page.wait_for_function("sample().lane[2]===890")
    settle()
    assert page.evaluate("""()=>{
        const line=root.getElementById('lv-switch-track'),r=line.getBoundingClientRect();
        const lane=current().querySelector('.lane').getBoundingClientRect();
        return r.left===lane.left && r.right===lane.right && Math.abs(r.top+3-lane.top)<1 &&
          getComputedStyle(line).pointerEvents==='none' && !line.contains(document.elementFromPoint(r.left+5,r.top+3))
    }""")
    ui("trigger").click()
    expect(page.get_by_role("dialog", name="叶脉设置")).to_be_visible()
    expect(page.get_by_role("switch", name="切换对话动效")).to_be_checked()
    edit("switch-motion")
    # A local edit must not materialize defaults in unrelated fields.
    assert state() == {**orig, "switchMotion": False}, state()
    assert ui("frame-auto").get_attribute("aria-pressed") == "true"
    assert ui("live").is_checked()
    assert not ui("switch-motion").is_checked()
    assert ui("landing-resume").get_attribute("aria-pressed") == "true"
    if ui("tab-opening").count():
        ui("tab-opening").click()
    edit("landing-new")
    assert state()["landing"] == "new"
    off = state()
    if ui("tab-workspace").count():
        ui("tab-workspace").click()
    ui("switch-preview").click()
    # The taller voice menu can cover the seam even at this resolution.
    # Check the visible location, then test both extremes explicitly.
    covered = page.evaluate("""()=>{
        const dock=root.querySelector('.menu .dock').getBoundingClientRect();
        const line=root.getElementById('lv-switch-track').getBoundingClientRect();
        return dock.left<line.right && dock.right>line.left && dock.top<line.bottom && dock.bottom>line.top;
    }""")
    assert plays() == ["pane", "pane", "menu" if covered else "pane"] and state() == off
    ui("done").click()
    page.reload()
    page.evaluate(payload)
    page.wait_for_function("!!document.getElementById('leafvein-layout') && sample().logo")
    observe()
    assert not ui("switch-motion").is_checked()
    assert ui("landing-new").get_attribute("aria-pressed") == "true"
    page.locator("#other").click()
    page.evaluate("select(2)")
    settle()
    assert not plays()
    # Leave the conversation seam clear even with the unpaged effects menu.
    page.set_viewport_size({"width": 1920, "height": 1620})
    settle()
    ui("trigger").click()
    if ui("tab-opening").count():
        ui("tab-opening").click()
    edit("mode-trace")
    if ui("tab-workspace").count():
        ui("tab-workspace").click()
    assert not ui("switch-motion").is_checked()
    edit("switch-motion")
    assert state() == {**off, "switchMotion": True, "mode": "trace"}
    assert page.evaluate("""() => root.querySelector('.menu .dock').getBoundingClientRect().top >=
        root.getElementById('lv-switch-track').getBoundingClientRect().bottom""")
    ui("switch-preview").click()
    assert plays() == ["pane"]
    ui("focus").click()
    assert page.evaluate("plays[0].animation.playState==='idle'")
    assert ui("switch-motion").is_disabled() and ui("switch-preview").is_disabled()
    page.keyboard.press("Escape")
    page.locator("#other").click()
    page.evaluate("select(1)")
    settle()
    assert plays() == ["pane"]
    ui("trigger").click()
    ui("focus").click()
    page.emulate_media(reduced_motion="reduce")
    expect(ui("switch-preview")).to_be_disabled()
    assert ui("switch-motion").is_checked() and state()["switchMotion"]
    page.keyboard.press("Escape")
    page.locator("#other").click()
    page.evaluate("select(0)")
    settle()
    assert plays() == ["pane"]
    page.emulate_media(reduced_motion="no-preference")
    page.set_viewport_size({"width": 735, "height": 455})
    settle()
    ui("trigger").click()
    expect(ui("switch-preview")).to_be_enabled()
    ui("switch-preview").click()
    assert plays() == ["pane", "menu"]
    assert page.locator(".dock .content").evaluate("n=>n.scrollWidth<=n.clientWidth")
    page.keyboard.press("Escape")
    page.locator("#other").click()
    page.evaluate("window.__CODEX_DREAM_SKIN_STATE__.cleanup()")
    assert not page.locator("#leafvein-layout").count()
    assert page.evaluate("plays.every(p=>p.animation.playState!=='running')")
    assert page.evaluate("renderErrors") == []


def check_shared(page, fixture, payload):
    """Local threads may keep one main and swap just their active inner lane."""
    install(page, fixture, payload)
    page.evaluate("""()=>{
        const wrapper=pages[0], lane=current().querySelector('.lane'), next=lane.cloneNode(true);
        wrapper.dataset.appShellSharedLocalFrame='true';
        lane.dataset.appShellActivePage='true';
        next.dataset.appShellActivePage='false';
        lane.after(next);wrapper.removeAttribute('data-app-shell-active-page');
        window.jump=()=>{
            for(const el of [lane,next])
                el.dataset.appShellActivePage=el.dataset.appShellActivePage==='true'?'false':'true';
        };
        window.printAtStart=carrier();
    }""")
    page.wait_for_function("document.querySelector('.lane[data-app-shell-active-page=true] [data-ds-part=thread]')")
    page.evaluate("""()=>{
        const animate=Element.prototype.animate;
        window.sweeps=[];
        Element.prototype.animate=function(...args){
            const a=animate.apply(this,args);
            if(this.classList.contains('thread-ray'))sweeps.push(a);
            return a;
        };
    }""")
    for i, gesture in enumerate(("keyboard", "mouse", "keyboard"), 1):
        if gesture == "mouse":
            page.locator("#other").click()
        else:
            page.keyboard.press("Control+Tab")
        page.evaluate("jump()")
        page.wait_for_function("n=>sweeps.length===n", arg=i)
        assert page.evaluate("carrier()===printAtStart && !carrier().hasAttribute('data-rl09-entry')")
        page.evaluate("sweeps.at(-1).finish()")
        page.evaluate("""async()=>{
            const el=document.querySelector('.lane[data-app-shell-active-page=true] .thread-scroll-container');
            el.replaceWith(el.cloneNode(true));
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
        }""")
        assert page.evaluate("sweeps.length") == i
    page.evaluate("window.__CODEX_DREAM_SKIN_STATE__.cleanup()")
    assert not page.evaluate("renderErrors")


if __name__ == "__main__":
    base = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[1]
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        fixture = Path(tmp) / "motion.html"
        fixture.write_text(SHELL.replace("</aside>", ROWS + "</aside>"), encoding="utf8")
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 1920, "height": 1040}, reduced_motion="no-preference")
        page.set_default_timeout(5000)
        page.context.set_offline(True)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)[:180]))
        payload = load(base, Path(tmp))
        check(page, fixture, payload)
        page.set_viewport_size({"width": 1920, "height": 1040})
        check_shared(page, fixture, payload)
        assert not errors, errors
        browser.close()
        print("PASS conversation feedback, keyboard, split, preference, preview, focus, reduced motion and cleanup")
