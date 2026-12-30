"""Click the original desktop art with real browser input and offline voice assets.
python -B tests/portrait_voice.py VOICE_DIR RECORDINGS_DIR EFFECTS_DIR [PORTRAIT_JA_DIR]
"""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256
from time import monotonic

from playwright.sync_api import sync_playwright
import navigation as nav
from appearance import PAGE, theme
from shutil import copyfile
from home_gauges import HOME
from voice_switch import JA, PROBE


def exercise(page, directory, voice, packs, effects, portrait_ja=None):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.on("request", lambda r: errors.append("network") if r.url.startswith(("https:", "http:", "ws:", "wss:")) else None)
    page.set_default_timeout(4200)
    page.add_init_script(PROBE)
    fixture = directory / "portrait.html"
    fixture.write_text(PAGE+HOME, encoding="utf8")
    page.add_init_script("localStorage.setItem('leafvein.appearance.v1',JSON.stringify({mode:'follow'}))")
    payload = nav.load(voice, directory, False)
    nav.install(page, fixture, payload)
    captions = {"ja": JA, **{k:json.loads((packs/k/"cues.json").read_text("utf8")) for k in ("zh","en")}}
    clips = {sha256((packs/lang/(k+".mp3")).read_bytes()).hexdigest():(lang,cue)
             for lang, lines in captions.items() for k, cue in lines.items()}
    note = page.locator(".rl09-whisper")
    has_speaking = '"speaking":{"body":' in (voice/"engine/assets/renderer-inject.js").read_text("utf8")

    def speaker(audible):
        state=page.evaluate("""()=>{
            const layers=document.querySelectorAll('#leafvein-print > .lv-speaking');
            if(!layers.length)return [];
            const el=layers[0],live=getComputedStyle(el),base=getComputedStyle(el.parentElement,'::after');
            return [layers.length,live.opacity,live.pointerEvents,live.backgroundImage.startsWith('url("data:image/png;'),
              ...['width','height','right','top','transform','maskImage'].map(k=>live[k]===base[k])];
        }""")
        expected=[1,'1','none']+[True]*7 if has_speaking and audible else []
        assert state==expected,(state,expected)

    def ui(key):
        return page.locator("#lv-"+key)

    def click(*ids):
        for name in ids:
            ui(name).click()

    def alerts():
        click("trigger", "tab-alerts")

    def level(volume):
        ui("whisper-volume").evaluate("""(el,v)=>{
          el.value=v; el.dispatchEvent(new Event("input")); el.dispatchEvent(new Event("change"));
        }""", volume)

    def count():
        return page.evaluate("audit.sounds.length")

    def wait_media(condition,timeout=8):
        # The media engine runs on wall time even when the page clock is paused.
        deadline=monotonic()+timeout
        while not page.evaluate(condition):
            assert monotonic()<deadline,(condition,errors)
            page.wait_for_timeout(35)

    def inactive():
        assert page.evaluate("!audit.active()") and note.is_hidden(), errors
        speaker(False)

    def play(x, y, language, volume=.27):
        n = count()
        page.mouse.click(x,y)
        page.wait_for_function("i=>audit.sounds[i]?.played && !!audit.sounds[i].hash", arg=n)
        last = page.evaluate("()=>{const s=audit.sounds.at(-1); return [s.hash,s.volume,s.duration,audit.active()]}")
        code, actual, seconds, active = last
        assert count()==n+1 and actual==volume and seconds>0 and active==1, last
        lang, cue = clips[code]
        assert lang == language and note.is_visible() and note.locator("span").first.text_content()==cue["first"]
        speaker(True)
        return code

    def rejected(x, y):
        n=count()
        page.mouse.click(x, y)
        assert count()==n and note.is_hidden(), (x,y,errors)

    def check_reply(tap,idx):
        if not portrait_ja:
            assert not page.evaluate("audit.active()")
            speaker(False)
            return
        wait_media(f"audit.sounds[{idx}]?.played && !!audit.sounds[{idx}].hash")
        data=page.evaluate("""i=>{
          const s=audit.sounds[i];
          return [s.hash,s.volume,s.duration,audit.active(),audit.sounds.filter(e=>!e.element.paused).length]
        }""",idx)
        audio=portrait_ja/f"{tap:02}.mp3"
        assert data[0]==sha256(audio.read_bytes()).hexdigest() and data[1]==.27, (tap,data)
        assert 0<data[2]<10 and data[3:]==[1,1] and count()==idx+1,(tap,data)
        speaker(True)

    # An ordinary tap must work even with both the reminder and the timer off.
    alerts()
    assert ui("portrait-voice").is_checked() and not ui("whispers").is_checked()
    click("whisper-options")
    level(27)
    click("done")
    baseline=page.evaluate("JSON.stringify(localStorage)")
    left, top=1700,395
    for x,y in [(1690,194),(1680,890),(1550,755),(1030,566)]:
        rejected(x,y)
    page.keyboard.down("Control")
    rejected(left,top)
    page.keyboard.up("Control")
    page.mouse.click(left,top,button="right")
    page.mouse.move(left,top)
    page.mouse.down()
    page.mouse.move(left+14,top)
    page.mouse.move(left,top)
    page.mouse.up()
    page.evaluate("document.elementFromPoint(1700,395).click()")
    assert not count()
    page.evaluate("""()=>{
        const b=document.createElement('button');b.id='native-control';b.textContent='control';
        b.style='position:fixed;inset:370px auto auto 1660px;width:110px;height:52px';
        b.onclick=()=>b.dataset.clicked='yes';current().append(b);
    }""")
    rejected(left,top)
    assert page.locator("#native-control").get_attribute("data-clicked")=="yes"
    page.locator("#native-control").evaluate("b=>b.remove()")
    first=play(left,top,"ja")
    page.mouse.click(left,top)
    assert count()==1 and page.evaluate("audit.active()") == 1
    assert page.evaluate("JSON.stringify(localStorage)") == baseline
    page.wait_for_function("audit.sounds[0].element.ended", timeout=9500)
    speaker(False)
    click("trigger","done")
    assert play(1709,560,"ja") != first
    click("trigger","done")
    n=count()
    # The browser raises a single word/paragraph selection on a double or
    # triple click. Test native multi-clicks as well as separate taps.
    page.mouse.click(left,top,click_count=3)
    with_faces=page.evaluate("carrier().hasAttribute('data-lv-expression')")
    first_reply=note.inner_text()
    assert first_reply and "叫我" in first_reply
    for i,face in enumerate([7,3,11,10,9,6,5,6,4,9,7]):
        check_reply(3+2*(i%10),n+1+i)
        if with_faces:
            assert page.evaluate("carrier().dataset.lvExpression")==str(face)
            assert page.evaluate("getComputedStyle(carrier(),'::after').backgroundImage.startsWith('url(\\\"data:image/png')")
        assert note.is_visible()
        text=note.inner_text()
        before=count()
        page.mouse.click(left,top)
        assert note.inner_text()==text and count()==before
        if portrait_ja:
            assert page.evaluate("!audit.sounds.at(-1).element.paused")
            if i==0:
                page.wait_for_function("audit.active()===0",timeout=9000)
                speaker(False)
                page.wait_for_timeout(2700)
                assert note.is_visible() and note.inner_text()==first_reply and count()==before
                if with_faces:
                    assert page.evaluate("carrier().dataset.lvExpression")=="7"
        page.mouse.click(left,top)
        assert note.inner_text()!=text
    check_reply(5,n+12)
    assert count()==n+(13 if portrait_ja else 1) and page.evaluate("getSelection().isCollapsed")
    assert page.evaluate("JSON.stringify(localStorage)")==baseline
    print("PASS triple click, even/odd, no overlap, loop and no storage writes. Expression layers:",with_faces)
    if with_faces:
        sheet="getComputedStyle(carrier(),'::after').backgroundImage"
        day=page.evaluate(sheet)
        theme(page, "dark")
        assert page.evaluate(sheet)!=day
        assert page.evaluate("getComputedStyle(carrier(),'::after').getPropertyValue('--lv-expression')"
                             "===carrier().style.getPropertyValue('--lv-expression-night')")
        theme(page, "light")
    click("trigger","done")
    page.evaluate("select(1)")
    page.wait_for_function("current().matches('[data-ds-part=main]')")
    play(left,top,"ja")
    click("trigger","done")
    page.evaluate("select(0)")
    page.wait_for_function("current().matches('[data-ds-part=main]')")
    print("PASS thread and home, theme switch")
    for lang in ("zh","en"):
        alerts()
        inactive()
        click("voice-"+lang,"done")
        play(left,top,lang)
        n=count()
        page.mouse.dblclick(left,top)
        assert note.inner_text()==first_reply
        for _ in range(9):
            prev=note.inner_text()
            page.mouse.dblclick(left,top)
            assert note.is_visible() and note.inner_text()!=prev
        assert count()==n and not page.evaluate("audit.active()")
        speaker(False)
    print("PASS three languages, actual MP3 and caption, no overlap, drag and native controls")

    alerts()
    click("portrait-voice","done")
    rejected(left,top)
    page.reload()
    page.evaluate(payload)
    ui("trigger").wait_for()
    rejected(left,top)
    alerts()
    assert not ui("portrait-voice").is_checked()
    click("portrait-voice","voice-ja","whisper-options")
    level(0)
    click("done")
    n=count()
    page.mouse.click(left,top)
    assert note.is_visible() and count()==n and page.evaluate("!audit.active()")
    page.mouse.dblclick(left,top)
    assert note.inner_text()==first_reply and count()==n and page.evaluate("!audit.active()")
    speaker(False)
    alerts()
    click("voice-en","whisper-options")
    level(27)
    click("done")
    click("trigger","tab-workspace","focus","done")
    rejected(left,top)
    click("trigger","focus","done")
    page.keyboard.press("Control+Alt+l")
    ui("size").wait_for()
    rejected(left,top)
    ui("size").fill("55")
    ui("size").press("Enter")
    ui("y").fill("100")
    ui("y").press("Enter")
    ui("opacity").fill("27")
    ui("opacity").press("Enter")
    click("save")
    rejected(left,top)
    opacity="getComputedStyle(carrier(),'::after').opacity"
    assert page.evaluate(opacity)=="0.27"
    saved=page.evaluate("JSON.stringify(localStorage)")
    play(1700,583,"en")
    wait_media("audit.sounds.at(-1).element.ended",timeout=10)
    speaker(False)
    assert page.evaluate(opacity)=="0.27" and page.evaluate("JSON.stringify(localStorage)")==saved
    page.keyboard.press("Control+Alt+l")
    click("visible","save")
    inactive()
    rejected(1700,583)
    page.keyboard.press("Control+Alt+l")
    click("reset","save")
    page.set_viewport_size({"width":1390,"height":900})
    page.wait_for_function("carrier().hasAttribute('data-lv-compact')")
    play(1307,424,"en")
    print("PASS persistent off switch, captions only, focus, layout edit, scale, offset, hidden, compact")

    alerts()
    click("completion-alert","completion-background","voice-ja","done")
    page.set_viewport_size({"width":1920,"height":1040})
    page.wait_for_function("!carrier().hasAttribute('data-lv-compact')")
    play(left,top,"ja")
    page.mouse.dblclick(left,top)
    check_reply(3,count()-1)
    assert note.inner_text()==first_reply
    n=count()
    page.evaluate("""()=>window.dispatchEvent(new MessageEvent("message", {
        origin:location.origin,source:window,data:{type:"mcp-request",hostId:"local",request:{
        method:"item/commandExecution/requestApproval",id:"local-1",params:{threadId:"thread-0",turnId:"t0"}}}
    }))""")
    page.wait_for_function("i=>!!audit.sounds[i]?.played",arg=n)
    assert note.is_hidden() and page.evaluate("audit.active()===1&&audit.sounds.at(-2).element.paused")
    speaker(True)
    rejected(left,top)
    page.wait_for_function("audit.active()===0",timeout=10000)
    speaker(False)
    alerts()
    click("quiet-snooze","done")
    rejected(left,top)
    alerts()
    click("quiet-snooze","done")
    play(left,top,"ja")
    page.evaluate("skin().cleanup()")
    imported=directory/"import"
    imported.mkdir()
    copyfile(voice/"themes/theme.json", imported/"theme.json")
    copyfile(voice/"themes/dark/background.png", imported/"background.png")
    page.evaluate(nav.load(voice,directory,False,imported))
    ui("trigger").wait_for()
    rejected(left,top)
    assert not ui("portrait-voice").count()
    page.evaluate("skin().cleanup()")
    print("PASS imported wallpaper does not offer or trigger portrait playback")
    page.evaluate(nav.load(effects,directory,False))
    ui("trigger").wait_for()
    inactive()
    rejected(left,top)
    click("trigger")
    assert not ui("portrait-voice").count()
    page.evaluate("skin().cleanup()")
    assert not errors,errors
    print("PASS approval priority, snooze, cleanup and no voice control or audio in Effects")

    if portrait_ja:
        # A denied start must leave the held line readable and retry only that line.
        nav.install(page, fixture, payload)
        page.evaluate("""()=>{
            const play=HTMLMediaElement.prototype.play;
            HTMLMediaElement.prototype.play=function(){
                return Promise.reject(new DOMException('Blocked for test','NotAllowedError'));
            };
            window.enableMedia=()=>{HTMLMediaElement.prototype.play=play};
        }""")
        page.mouse.click(left,top,click_count=3)
        ui("whisper-retry").wait_for()
        speaker(False)
        assert not page.evaluate("audit.active()") and "叫我" in note.inner_text()
        page.evaluate("enableMedia()")
        n=count()
        click("whisper-retry")
        check_reply(3,n)
        assert note.inner_text()==first_reply and ui("whisper-retry").is_hidden()
        page.evaluate("skin().cleanup()")
        inactive()
        print("PASS denied playback retains the reply, manual retry plays the matching Japanese line")

    # The initial three taps must fit in ten seconds. No timer after entry.
    page.clock.install(time="2026-12-29T12:00:00+08:00")
    page.add_init_script("""localStorage.setItem('leafvein.whispers.v1',
        JSON.stringify({volume:0,enabled:true,minutes:30}))""")
    nav.install(page, fixture, payload)
    page.clock.pause_at("2026-12-29T12:01:00+08:00")
    page.mouse.click(left,top)
    page.clock.fast_forward(3000)
    page.mouse.click(1690,194)  # The printed name must not count.
    page.clock.fast_forward(2000)
    page.mouse.click(left,top)
    assert note.inner_text()!=first_reply
    page.clock.fast_forward(5000)
    page.mouse.click(left,top)
    assert note.inner_text()!=first_reply  # First to third is exactly 10000 ms.
    page.clock.fast_forward(4999)
    page.mouse.click(left,top)
    assert note.inner_text()==first_reply  # Most recent three fit in 9999 ms.
    page.clock.fast_forward(3600000)
    assert note.is_visible() and note.inner_text()==first_reply
    page.mouse.click(left,top)
    page.clock.fast_forward(3600000)
    assert note.is_visible() and note.inner_text()==first_reply
    page.mouse.click(left,top)
    second_reply=note.inner_text()
    assert second_reply!=first_reply and "水分身" in second_reply
    print("PASS ten-second entry boundary and two hour-long reading pauses")

    # Long-lived captions must not suppress scheduled rest reminders.
    for _ in range(31):
        page.mouse.click(770,170)
        page.clock.fast_forward(60000)
        if note.inner_text()!=second_reply:
            break
    assert note.is_visible() and note.inner_text()!=second_reply
    page.clock.fast_forward(12000)
    assert note.is_visible() and note.inner_text()==second_reply
    page.mouse.dblclick(left,top)
    assert "怕痒" in note.inner_text()
    click("trigger","done")
    inactive()
    page.mouse.click(left,top)
    assert note.is_visible() and note.inner_text()!=first_reply
    page.mouse.dblclick(left,top)
    assert note.inner_text()==first_reply and not errors,errors
    print("PASS timed reminder restores the same line, next reply, manual exit and re-entry")
    if portrait_ja:
        alerts()
        click("voice-ja","whisper-options")
        level(27)
        click("done")
        # Real media time runs independently of the simulated reminder clock.
        page.clock.fast_forward(3600000)
        for _ in range(29):
            page.mouse.click(770,170)
            page.clock.fast_forward(60000)
        page.mouse.click(770,170)
        page.clock.fast_forward(59000)
        n=count()
        page.mouse.click(left,top,click_count=3)
        check_reply(3,n+1)
        page.clock.fast_forward(1100)
        assert count()==n+2 and note.inner_text()==first_reply
        wait_media("audit.active()===0")
        page.clock.fast_forward(1050)
        assert count()==n+3 and note.inner_text()!=first_reply
        wait_media("audit.sounds.at(-1)?.played && !!audit.sounds.at(-1).hash")
        assert clips[page.evaluate("audit.sounds.at(-1).hash")][0]=="ja"
        speaker(True)
        page.clock.fast_forward(12000)
        assert count()==n+3 and note.inner_text()==first_reply and not page.evaluate("audit.active()")
        speaker(False)
        page.mouse.dblclick(left,top)
        check_reply(5,n+3)
        print("PASS audible reminder waits for the Japanese reply, restores text without replaying it")
    page.evaluate("skin().cleanup()")
    assert not errors and not page.evaluate("audit.active()"),errors


if __name__=="__main__":
    with TemporaryDirectory() as td, sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,args=["--mute-audio","--disable-background-networking"])
        try:
            page=browser.new_page(viewport={"width":1920,"height":1040},offline=True,reduced_motion="reduce")
            exercise(page,Path(td),*[Path(arg).resolve() for arg in sys.argv[1:]])
        finally:
            browser.close()
