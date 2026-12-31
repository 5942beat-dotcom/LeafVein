"""Offline acceptance test for a built Windows edition with the two local cuts.

Usage: python tests/cinema.py <extracted-package-folder>
No connection to a desktop client, account, or shell is made.
"""
import base64
import json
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
        const plate=dialog.querySelector('.film-iris');
        const paper=dialog.querySelector('.film-paper');
        const mark=dialog.querySelector('.film-dial circle');
        const crest=dialog.querySelector('.film-crest');
        window.wave=[];
        const sample=()=>{
            if(!dialog.open)return;
            const circle=getComputedStyle(plate).clipPath;
            if(circle.startsWith('circle(')&&Number(getComputedStyle(crest).opacity)>0){
                const [start,x,y]=circle.match(/[0-9.]+/g).map(Number);
                const radius=start*plate.getBoundingClientRect().width/plate.offsetWidth;
                const still=paper.getBoundingClientRect();
                const box=mark.getBoundingClientRect();
                const rim=crest.getBoundingClientRect();
                wave.push({radius,dx:x-box.x-box.width/2,dy:y-box.y-box.height/2,
                    shift:Math.max(Math.abs(still.x),Math.abs(still.y),Math.abs(still.width-innerWidth),
                        Math.abs(still.height-innerHeight)),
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
    expect(movie.locator(".film-search")).to_have_css("animation-play-state", "running")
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
    expect(movie.locator(".film-search")).to_have_css("opacity", "0")
    expect(movie.locator(".waiting")).to_be_hidden(timeout=1500)
    expect(movie.locator(".film-paper")).to_have_css("opacity", "1")
    expect(movie.locator(".film-iris")).to_have_css("clip-path", "none")
    expect(movie.locator(".film-water")).to_have_css("mask-image", "none")
    expect(movie.locator(".film-crest")).to_have_css("opacity", "0")
    assert movie.evaluate("""() => wave.length>=2 && wave.at(-1).radius>wave[0].radius
        && wave.every(s=>s.ready>=2&&Math.abs(s.dx)<1.1&&Math.abs(s.dy)<1.1&&s.gap<2&&s.shift<1)""")
    assert movie.evaluate("""() => {
        const p=document.getElementById('leafvein-print');
        return getComputedStyle(p,'::before').opacity==='0' && getComputedStyle(p,'::after').opacity==='1';
    }""")


def verify_aperture(movie):
    """Only the aperture grows, never the picture behind it."""
    samples = movie.evaluate("""screen=>new Promise((resolve,reject)=>{
        const water=screen.querySelector('.film-water'),paper=screen.querySelector('.film-paper');
        const glint=screen.querySelector('.wave-light'),samples=[];
        const timeout=setTimeout(()=>reject(Error('Movie did not hand off')),8000);
        const tick=()=>{
            if(!screen.open){clearTimeout(timeout);resolve(samples);return}
            if(getComputedStyle(water).maskImage!=='none'){
                const box=paper.getBoundingClientRect(),rim=glint.getBoundingClientRect();
                samples.push([rim.width,Math.max(Math.abs(box.x),Math.abs(box.y),
                    Math.abs(box.width-innerWidth),Math.abs(box.height-innerHeight))]);
            }
            requestAnimationFrame(tick);
        };
        tick();
    })""")
    assert len(samples) >= 2 and samples[0][0] < samples[-1][0], samples
    assert max(s[1] for s in samples) < 1, samples


def verify_mark(page):
    """The left mark starts once, outside the modal, and outlasts audio cleanup."""
    paper = page.locator("#leafvein-print")
    expect(paper).to_have_attribute("data-rl09-entry", "mark", timeout=1500)
    assert paper.evaluate("""p => getComputedStyle(p,'::before').maskImage.includes('blob:')
        && getComputedStyle(p,'::after').animationName==='none'
        && !document.querySelector('section').shadowRoot.getElementById('lv-cinema').open""")
    page.evaluate("settings.start()")
    expect(paper).not_to_have_attribute("data-rl09-entry", "mark", timeout=4000)
    assert page.evaluate("entries.splice(0)") == ["hold", "mark", None]
    assert paper.evaluate("""p => !getComputedStyle(p,'::before').maskImage.includes('blob:')
        && getComputedStyle(p,'::before').opacity==='1'""")


def appearance_modules(studio):
    # The trilingual early player uses the same theme resolver as the desktop.
    return ["appearance-mode.js"] if (studio / "appearance-mode.js").is_file() else []


def install(page, folder):
    studio = folder / "studio"
    css = "\n".join((studio / name).read_text("utf8") for name in ["layout.css", "settings.css"])
    for name in ["leaf-usage.js", "layout-model.js", "layout-ui.js", "framing.js", "leaf-intro.js", *appearance_modules(studio), "movie.js", "settings.js"]:
        page.add_script_tag(path=studio / name)
    for name in ["leaf-fit.css", "leaf-entry.css"]:
        page.add_style_tag(path=studio / name)
    page.evaluate("""([css,artUrl])=>{
        Object.assign(document.documentElement.dataset,{dreamSkin:'active',dreamUi:'wallpaper-only'})
        const print=document.createElement('div')
        print.id='leafvein-print'
        print.style.inset='0'
        print.style.setProperty('--dream-skin-art','url("'+artUrl+'")')
        document.body.prepend(print)
        window.entries=[]
        new MutationObserver(()=>entries.push(print.getAttribute('data-rl09-entry')))
            .observe(print,{attributeFilter:['data-rl09-entry']})
        localStorage.setItem('leafvein.startup.v1', JSON.stringify({mode:'short',sound:false,volume:45}))
        window.calls=[]
        window.__leafVeinOpeningReady=action=>calls.push(action)
        const ui=leafLayoutUI(document.querySelector('section'),css)
        const watch=(where,name,handler,opt)=>where.addEventListener(name,handler,opt)
        window.settings=leafSettings(ui,{artUrl,modes:['short','full']},{watch,enable(){},queue(){}})
        window.opening=settings.opening
        settings.position({left:0,top:0,w:innerWidth,h:innerHeight})
        settings.start()
    }""", [css, (folder / "themes/background.png").as_uri()])


def cold_launch(page, site, folder):
    """No real app, network, or user profile. Attach the workspace late."""
    studio = folder / "studio"
    css = "\n".join((studio / name).read_text("utf8") for name in ["layout.css", "settings.css"])
    for action in ["skip", "timeout", "continue"]:
        page.goto(site.as_uri() + "?" + action)
        page.evaluate("document.querySelector('main').remove()")
        for name in ["layout-ui.js", "leaf-usage.js", "layout-model.js", "layout.js", "framing.js", *appearance_modules(studio), "movie.js", "settings.js"]:
            page.add_script_tag(path=studio / name)
        page.evaluate("""style=>{
          window.css=style;
          window.arrive=()=>leafArrival(css,['short','full']);
          window.mode=mode=>localStorage.setItem('leafvein.startup.v1',JSON.stringify({mode,sound:false,volume:50}));
          mode('off');
        }""", css)
        assert not page.evaluate("arrive()")
        page.emulate_media(reduced_motion="reduce")
        assert not page.evaluate("mode('full');arrive()")
        page.emulate_media(reduced_motion="no-preference")
        assert page.evaluate("arrive()&&!arrive()")
        screen = page.locator("#lv-cinema")
        expect(screen).to_be_visible()
        expect(screen.locator(".film-percent")).to_have_text("0%")
        expect(screen.locator(".film-search")).to_have_css("animation-play-state", "running")
        assert page.evaluate("""()=>{
          window.plate=document.getElementById('leafvein-arrival').shadowRoot.getElementById('lv-cinema');
          const early=document[Symbol.for('leafvein.arrival.v1')].movie.bridge;
          window.player=plate.querySelector('video');
          window.job=early.take();
          return player && job.mode==='full' && !early.take() && !window.__leafVeinOpeningReady;
        }""")
        if action == "skip":
            page.keyboard.press("Escape")
            expect(screen).to_have_count(0)
        if action == "timeout":
            # Keep real animation frames and the media clock in sync for the
            # subsequent radius checks on this same page.
            expect(screen).to_have_count(0, timeout=12500)
        page.evaluate("""()=>{
          const main=document.createElement('main');
          main.dataset.dsPart='main';main.style.cssText='position:fixed;inset:0';
          document.body.append(main);
          window.view=leafWindowLayout({css,desktop:{modes:['short','full']}});
          view.mount();
          window.calls=0;
          window.__leafVeinOpeningReady=()=>calls++;
          view.opening.ready();
        }""")
        if action == "continue":
            assert page.evaluate("""()=>plate===document.getElementById('leafvein-layout').shadowRoot.getElementById('lv-cinema')
                && plate.open && player===plate.querySelector('video') && calls===0 && !view.opening.take()
                && view.opening.receiver(job.id).beginMedia({size:1000,mime:'video/mp4'})""")
            expect(screen.locator(".film-percent")).to_have_text("0%")
            expect(screen.locator(".film-search")).to_have_css("animation-play-state", "running")
            page.keyboard.press("Escape")
        else:
            assert page.evaluate("calls===0")
        assert page.evaluate("view.opening.ready(); !view.opening.take()")
        expect(screen).to_be_hidden()
        page.evaluate("view.remove()")
        expect(screen).to_have_count(0)


def landing(page, site, folder):
    """Run the new-page choice before any simulated user gesture."""
    studio = folder / "studio"
    target = site.with_name("landing.html")
    scripts = ["layout-ui.js", "leaf-usage.js", "layout-model.js", "layout.js", "framing.js", *appearance_modules(studio), "movie.js", "settings.js"]
    css = "\n".join((studio / name).read_text("utf8") for name in ["layout.css", "settings.css"])
    target.write_text("""<!doctype html><meta charset="utf-8">
        <aside data-ds-part="sidebar"><div data-sidebar-primary-navigation>
        <div data-sidebar-nav-list><button type="button">新聊天</button></div></div></aside>
        <main data-ds-part="main" style="position:fixed;inset:32px 0 0"><div data-ds-part="thread"></div></main>
        """ + "".join(f'<script src="{(studio / name).as_uri()}"></script>' for name in scripts)
        + "<script>const css=" + json.dumps(css) + """;</script>
        <script>
        const which=location.search.slice(1);
        const action=document.querySelector('aside button'), thread=document.querySelector('main div');
        const early=which.startsWith('audio-');
        const interrupted=which==='interrupted';
        const prefs={mode:which==='film'||early||interrupted?'short':'off',sound:early||interrupted,volume:45};
        if(which!=='legacy')prefs.landing=which==='unknown'?'other':'new';
        localStorage.setItem('leafvein.startup.v1', JSON.stringify(prefs));
        const journal='leafvein.preferences.receipts.v2.effects.writing';
        if(interrupted){
            localStorage.setItem(journal,JSON.stringify({id:'7'.repeat(32),at:Date.now(),
                rows:[['leafvein.startup.v1',null,JSON.stringify(prefs)]]}));
            shellCheck();
        }else localStorage.removeItem(journal);
        function shellCheck(){
            const main=document.querySelector('main');
            main.remove();
            window.started=leafArrival(css,['short','full']);
            document.body.append(main);
        }
        window.lands=0;
        document.querySelector('aside').onclick=()=>{
            lands++;
            if(which==='film'||early){
                thread.dataset.dsPart='composer';
                thread.innerHTML='<div id="editor" contenteditable="true"><p><br></p></div>';
            }
        };
        if(which==='ambiguous')action.after(action.cloneNode(true));
        if(which==='draft'||which==='restoring')thread.innerHTML='<div contenteditable="true"><p>Test</p></div>';
        if(which==='file')thread.innerHTML='<div data-testid="remove-attachment"></div>';
        if(which==='dialog')thread.innerHTML='<dialog open></dialog>';
        if(which==='listed')action.parentNode.setAttribute('data-app-action-sidebar-thread-row','');
        if(which==='other')action.textContent='新项目';
        if(which==='late'||which==='manual'||which==='removed')action.hidden=true;
        if(which==='late')action.textContent='New chat';
        const shell=document.querySelector('main');
        if(which.startsWith('compact')){
            const page=document.createElement('section');
            page.dataset.appShellActivePage=String(which!=='compact-hidden');
            page.innerHTML='<div data-app-shell-page-surface="true"><header data-app-shell-titlebar="true" data-ds-part="header">' +
                '<div data-app-shell-header-slot="start"><div data-app-shell-control-edge="left"></div></div></header></div>';
            action.setAttribute('aria-label','新聊天');
            action.textContent='';
            action.onclick=document.querySelector('aside').onclick;
            page.querySelector('[data-app-shell-control-edge]').append(action);
            document.querySelector('aside').remove();
            document.body.append(page);
            page.firstChild.append(shell);
            if(which.startsWith('compact-shared')){
                page.dataset.appShellSharedLocalFrame='true';
                page.removeAttribute('data-app-shell-active-page');
                thread.dataset.appShellActivePage='true';
                if(which==='compact-shared-cached')page.dataset.appShellActivePage='false';
                if(which==='compact-shared-inactive')thread.dataset.appShellActivePage='false';
                if(which==='compact-shared-draft')thread.innerHTML='<div contenteditable="true"><p>Draft</p></div>';
            }
            if(which==='compact-content')thread.append(page.querySelector('header'));
            if(which==='compact-disabled')action.disabled=true;
            if(which==='compact-draft')thread.innerHTML='<div contenteditable="true"><p>Test</p></div>';
        }
        window.attach=()=>{
            if(early)document.body.append(shell);
            window.__leafVeinOpeningReady=()=>{};
            window.view=leafWindowLayout({css,desktop:{modes:['short','full']}});
            view.mount();
            view.opening.ready(which!=='warm');
            view.opening.ready(true);
            if(which==='removed')view.remove();
        };
        if(early){
            shell.remove();
            leafArrival(css,['short','full']);
            // Querying the plate through the browser harness can itself grant
            // activation. Keep this path in the untouched document.
            if(which==='audio-auto')attach();
        }else attach();
        </script>""", "utf8")
    for case in ["legacy", "unknown", "warm", "draft", "file", "dialog", "ambiguous", "listed",
                 "other", "manual", "removed", "new", "late", "restoring", "film", "interrupted",
                 "audio-key", "audio-mouse", "audio-mute", "audio-auto",
                 "compact", "compact-hidden", "compact-content", "compact-disabled", "compact-draft",
                 "compact-shared", "compact-shared-cached", "compact-shared-inactive", "compact-shared-draft"]:
        page.goto(target.as_uri() + "?" + case)
        if case == "interrupted":
            assert page.evaluate("window.started") is False
            page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            page.wait_for_timeout(320)
            expect(page.locator("video")).to_have_count(0)
            assert page.evaluate("localStorage.getItem(journal)") is not None
            page.evaluate("localStorage.removeItem(journal)")
        audio = case.startswith("audio-")
        if audio:
            sound = page.locator("#lv-toggle-sound")
            if case != "audio-auto":
                expect(sound.locator("span.invite")).to_be_hidden()
                expect(page.locator("video")).to_have_count(1)
            if case == "audio-mouse":
                sound.click()
            elif case != "audio-auto":
                page.keyboard.press("m")
                if case == "audio-mute":
                    page.keyboard.press("m")
            if case != "audio-auto":
                page.evaluate("attach()")
            else:
                expect(page.locator("video")).to_have_count(1)
                expect(sound.locator("span.invite")).to_be_hidden()
            # Sound is on already. The first M / click mutes this run, the second restores it.
            muted = case in ("audio-mouse", "audio-key")
            assert page.locator("video").evaluate("v => v.muted") == muted
            assert page.evaluate("JSON.parse(localStorage.getItem('leafvein.startup.v1')).sound")
            if case != "audio-auto":
                expect(sound.locator("span.invite")).to_be_hidden()
                expect(sound).to_have_attribute("aria-pressed", "false" if muted else "true")
        if case in ("manual", "removed", "late"):
            if case == "manual":
                page.keyboard.press("Tab")
            page.evaluate("action.hidden=false")
            page.wait_for_timeout(320)
        if case in ("draft", "restoring"):
            assert page.evaluate("lands") == 0
            if case == "restoring":
                page.evaluate("thread.replaceChildren()")
            page.wait_for_timeout(320)
        assert page.evaluate("lands") == int(audio or case in ("new", "film", "late", "restoring", "compact", "compact-shared")), case
        if case == "film" or audio:
            expect(page.locator("#lv-cinema")).to_be_visible()
            page.keyboard.press("Escape")
            expect(page.locator("#editor")).to_be_focused()
        if case != "removed":
            page.evaluate("view.remove()")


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
    verify_aperture(movie)
    expect(movie).to_be_hidden(timeout=8000)
    page.locator("main button").click(timeout=800)
    assert page.evaluate("document.body.dataset.clicked") == "yes"
    verify_mark(page)
    expect(video).to_have_count(0)
    ui("trigger").click()
    assert ui("frame-auto").get_attribute("aria-pressed") == "true" and ui("live").is_checked()
    if ui("tab-tools").count():
        ui("tab-tools").click()
    ui("shortcuts").evaluate("b=>b.click()")
    assert not page.evaluate("calls.includes('shortcuts')")
    ui("shortcuts").click()
    assert page.evaluate("calls.at(-1)==='shortcuts' && opening.takeShortcut() && !opening.takeShortcut()")
    page.evaluate("opening.shortcutDone(false)")
    # The independent diagnostic action has its own (hidden) status region.
    status = ui("settings").locator(".shortcut-info:visible")
    expect(status).to_have_count(1)
    expect(status).to_contain_text("Shortcut.cmd")
    if ui("tab-opening").count():
        ui("tab-opening").click()
    ui("mode-full").click()
    ui("frame-contain").click()
    ui("sound").check()
    # Emulate an app refusing audible autoplay, then allow a real M gesture.
    page.evaluate("""()=>{
        const original=HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play=function(){
            if(!this.muted){
                HTMLMediaElement.prototype.play=original;
                return Promise.reject(new DOMException('Gesture required','NotAllowedError'));
            }
            return original.call(this);
        }
    }""")
    ui("preview").click()
    feed(page, folder / "cinema/full.mp4")
    verify_handoff(movie, video)
    expect(ui("toggle-sound").locator(".invite").first).to_be_visible()
    assert video.evaluate("v=>v.muted")
    page.keyboard.press("m")
    assert video.evaluate("v=>!v.muted")
    expect(ui("toggle-sound").locator(".invite").first).to_be_hidden()
    expect(ui("settings")).to_be_visible(timeout=16000)
    verify_mark(page)
    expect(video).to_have_count(0)
    assert ui("sound").is_checked()
    ui("live").click()
    ui("frame-cover").click()
    # A fade hands off at the media end. Escape during the film cancels
    # the pending entrance and restores the existing artwork immediately.
    ui("mode-short").click()
    for skip in [True, False]:
        ui("preview").click()
        feed(page, folder / "cinema/short.mp4")
        expect(movie).to_have_attribute("data-playing", "")
        if skip:
            page.keyboard.press("Escape")
            expect(ui("settings")).to_be_visible()
            assert page.evaluate("entries.splice(0)") == ["hold", None]
        else:
            video.evaluate("v=>{v.currentTime=v.duration-1}")
            expect(ui("settings")).to_be_visible(timeout=8000)
            verify_mark(page)
    ui("mode-full").click()
    ui("preview").click()
    assert page.evaluate("""() => {
        window.previous=opening.receiver(opening.take().id)
        return previous.beginMedia({mime:'video/mp4',size:1000}) &&
            !previous.appendMedia(btoa('X'),377) && previous.appendMedia(btoa('a'.repeat(377)),0) &&
            !previous.appendMedia(btoa('X'),0) && !previous.commitMedia()
    }""")
    expect(movie.locator(".film-percent")).to_have_text("37%")
    expect(movie.locator(".film-dial circle").first).to_have_css("stroke-dashoffset", "63px")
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
    assert page.evaluate("entries") == []
    # Reduced motion permits an explicit preview, but not extra moving masks.
    page.emulate_media(reduced_motion="no-preference")
    ui("live").check()
    page.emulate_media(reduced_motion="reduce")
    expect(ui("live")).to_be_disabled()
    for cut in ("short", "full"):
        ui("mode-" + cut).click()
        ui("preview").click()
        feed(page, folder / ("cinema/" + cut + ".mp4"))
        expect(movie).to_have_attribute("data-playing", "")
        assert movie.evaluate("el=>el.getAnimations({subtree:true}).length===0")
        page.keyboard.press("Escape")
        expect(ui("settings")).to_be_visible()
    page.emulate_media(reduced_motion="no-preference")
    expect(ui("live")).to_be_checked()
    page.evaluate("settings.remove()")


if __name__ == "__main__":
    root = Path(sys.argv[1]).resolve(strict=True)
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as playwright:
        site = Path(tmp) / "local.html"
        site.write_text('<main><button onclick="document.body.dataset.clicked=\'yes\'">Input</button></main><section></section>', "utf8")
        browser = playwright.chromium.launch(args=["--mute-audio"])
        page = browser.new_page(viewport=dict(width=1920, height=1032), reduced_motion="no-preference")
        page.context.set_offline(True)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        cold_launch(page, site, root)
        landing(page, site, root)
        page.goto(site.as_uri())
        install(page, root)
        exercise(page, root)
        assert not errors, errors
        browser.close()
        print("PASS opening, landing, resize, audio fallback, both workspace marks, skip, preferences and cleanup")
