"""Offline acceptance test for a built Windows edition with the two local cuts.

Usage: python tests/cinema.py <extracted-package-folder>
No connection to a desktop client, account, or shell is made.
"""
import base64
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def feed(page, path):
    """Use the public byte receiver, including one-shot selection."""
    cut = page.evaluate("opening.take()")
    assert cut["mode"] == path.stem and page.evaluate("opening.take()") is None
    size = path.stat().st_size
    assert page.evaluate("""([id,size])=>{
        window.input=opening.receiver(id)
        return input.beginMedia({size,mime:'video/mp4'})
    }""", [cut["id"], size])
    with path.open("rb") as f:
        while chunk := f.read(480 * 1024):
            assert page.evaluate("s=>input.appendMedia(s)", base64.b64encode(chunk).decode("ascii"))
    # Observe what actually gets painted, even if decoding finishes before
    # the next round trip from the test runner.
    assert page.evaluate("""() => {
        const root=document.querySelector('section').shadowRoot;
        const dialog=root.getElementById('lv-cinema');
        const plate=dialog.querySelector('.film-paper');
        const mark=dialog.querySelector('.film-dial circle');
        const crest=dialog.querySelector('.film-crest');
        window.wave=[];
        const sample=()=>{
            if(!dialog.open)return;
            const circle=getComputedStyle(plate).clipPath;
            if(circle.startsWith('circle(')&&Number(getComputedStyle(crest).opacity)>0){
                const [radius,x,y]=circle.match(/[0-9.]+/g).map(Number);
                const box=mark.getBoundingClientRect();
                const rim=crest.getBoundingClientRect();
                wave.push({radius,dx:x-box.x-box.width/2,dy:y-box.y-box.height/2,
                    gap:Math.abs(radius-rim.width*.45),ready:dialog.querySelector('video').readyState});
            }
            if(getComputedStyle(dialog.querySelector('.waiting')).visibility!=='hidden')
                requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
        return input.commitMedia();
    }""")


def verify_loader(page, movie):
    loading = movie.locator(".waiting")
    expect(loading).to_be_visible()
    expect(movie.locator(".film-percent")).to_have_text("0%")
    assert not movie.evaluate("node=>node.hasAttribute('data-playing')")
    assert movie.evaluate("""node => {
        const entry=node.getAnimations().find(a=>a.animationName==='lv-curtain-in');
        if(!entry)return false;
        entry.pause();
        entry.currentTime=entry.effect.getTiming().duration/3;
        const alpha=Number(getComputedStyle(node).opacity);
        entry.play();
        return 0<alpha&&alpha<1;
    }""")


def verify_handoff(movie, video):
    expect(movie).to_have_attribute("data-playing", "")
    assert video.evaluate("el => el.readyState>=2 && el.videoWidth>0")
    expect(movie.locator(".film-percent")).to_have_text("100%")
    expect(movie.locator(".waiting")).to_be_hidden(timeout=1500)
    expect(movie.locator(".film-paper")).to_have_css("opacity", "1")
    expect(movie.locator(".film-paper")).to_have_css("clip-path", "none")
    expect(movie.locator(".film-crest")).to_have_css("opacity", "0")
    assert movie.evaluate("""() => wave.length>=2 && wave.at(-1).radius>wave[0].radius
        && wave.every(s=>s.ready>=2&&Math.abs(s.dx)<1.1&&Math.abs(s.dy)<1.1&&s.gap<2)""")


def install(page, folder):
    studio = folder / "studio"
    css = "\n".join((studio / name).read_text("utf8") for name in ["layout.css", "settings.css"])
    for name in ["layout-ui.js", "framing.js", "movie.js", "settings.js"]:
        page.add_script_tag(path=studio / name)
    page.evaluate("""css=>{
        localStorage.setItem('leafvein.startup.v1', JSON.stringify({mode:'short',sound:false,volume:45}))
        window.calls=[]
        window.__leafVeinOpeningReady=action=>calls.push(action)
        const ui=leafLayoutUI(document.querySelector('section'),css)
        const watch=(where,name,handler,opt)=>where.addEventListener(name,handler,opt)
        window.settings=leafSettings(ui,{modes:['short','full']},{watch,enable(){},queue(){}})
        window.opening=settings.opening
        settings.position({left:0,top:0,w:innerWidth,h:innerHeight})
        settings.start()
    }""", css)


def exercise(page, folder):
    def ui(name):
        return page.locator("#lv-" + name)

    movie = ui("cinema")
    video = movie.locator("video")
    expect(movie).to_be_visible()
    verify_loader(page, movie)
    feed(page, folder / "cinema/short.mp4")
    verify_handoff(movie, video)
    page.evaluate("settings.start()")
    assert page.evaluate("calls.length") == 1
    box = video.bounding_box()
    assert abs(box["width"] - 1920) < 0.1 and box["y"] < 0
    for w, h, wing in [(620, 780, "y"), (1400, 600, "x"), (1260, 680, "")]:
        page.set_viewport_size(dict(width=w, height=h))
        expect(movie.locator(".film-paper")).to_have_attribute("data-wing", wing)
        box = video.bounding_box()
        assert abs(box["width"] / box["height"] - 16 / 9) < 0.001
    expect(movie).to_be_hidden(timeout=8000)
    page.locator("main button").click(timeout=800)
    assert page.evaluate("document.body.dataset.clicked") == "yes"
    expect(video).to_have_count(0)
    ui("trigger").click()
    assert ui("frame-auto").get_attribute("aria-pressed") == "true" and ui("live").is_checked()
    ui("shortcuts").evaluate("b=>b.click()")
    assert not page.evaluate("calls.includes('shortcuts')")
    ui("shortcuts").click()
    assert page.evaluate("calls.at(-1)==='shortcuts' && opening.takeShortcut() && !opening.takeShortcut()")
    page.evaluate("opening.shortcutDone(false)")
    expect(ui("settings").locator(".shortcut-info")).to_contain_text("Shortcut.cmd")
    ui("mode-full").click()
    ui("frame-contain").click()
    ui("preview").click()
    feed(page, folder / "cinema/full.mp4")
    verify_handoff(movie, video)
    page.keyboard.press("m")
    assert video.evaluate("v=>!v.muted")
    expect(ui("settings")).to_be_visible(timeout=16000)
    expect(video).to_have_count(0)
    assert not ui("sound").is_checked()
    ui("live").click()
    ui("frame-cover").click()
    ui("preview").click()
    assert page.evaluate("""() => {
        window.previous=opening.receiver(opening.take().id)
        return previous.beginMedia({mime:'video/mp4',size:1000}) &&
            previous.appendMedia(btoa('a'.repeat(377))) && !previous.commitMedia()
    }""")
    expect(movie.locator(".film-percent")).to_have_text("37%")
    expect(movie.locator(".film-dial circle")).to_have_css("stroke-dashoffset", "63px")
    page.keyboard.press("Escape")
    expect(ui("settings")).to_be_visible()
    expect(video).to_have_count(0)
    page.emulate_media(reduced_motion="reduce")
    ui("preview").click()
    expect(movie.locator(".film-percent")).to_have_text("0%")
    assert movie.evaluate("el=>el.getAnimations({subtree:true}).length===0")
    assert page.evaluate("""() => {
        const id=opening.take().id
        const input=opening.receiver(id)
        if(!input.beginMedia({mime:'video/mp4',size:1000}) || previous.appendMedia(btoa('b'.repeat(100))))return false
        opening.fail(id)
        return !opening.receiver(id)
    }""")
    expect(ui("settings")).to_be_visible()
    expect(video).to_have_count(0)
    saved = page.evaluate("JSON.parse(localStorage.getItem('leafvein.startup.v1'))")
    assert saved["frame"] == "cover" and not saved["live"]
    page.evaluate("settings.remove()")


if __name__ == "__main__":
    root = Path(sys.argv[1]).resolve(strict=True)
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as playwright:
        site = Path(tmp) / "local.html"
        site.write_text('<main><button onclick="document.body.dataset.clicked=\'yes\'">Input</button></main><section></section>', "utf8")
        browser = playwright.chromium.launch()
        page = browser.new_page(viewport=dict(width=1920, height=1032), reduced_motion="no-preference")
        page.context.set_offline(True)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(site.as_uri())
        install(page, root)
        exercise(page, root)
        assert not errors, errors
        browser.close()
        print("PASS opening, resize, handoff, preferences, trusted dialog request and cleanup")
