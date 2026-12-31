"""Check the real speaking layer in the offline stock voice build.
python -B tests/portrait_fade.py VOICE_DIR
"""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

import navigation as nav
from appearance import PAGE, theme
from home_gauges import HOME
from voice_switch import PROBE


def exercise(page, root, package):
    errors=[]
    # Some earlier packages have caption-only replies on a triple tap.
    payload=(package/'engine/assets/renderer-inject.js').read_text('utf-8-sig')
    pack=json.JSONDecoder().raw_decode(payload.split('const pack=',1)[1])[0]
    voiced=bool(pack.get('portraitJa'))
    page.on("pageerror",lambda error:errors.append(str(error)[:160]))
    page.set_default_timeout(6500)
    page.add_init_script(PROBE)
    page.add_init_script("localStorage.setItem('leafvein.appearance.v1',JSON.stringify({mode:'follow'}))")
    fixture=root/"fade.html"
    fixture.write_text(PAGE+HOME,encoding="utf8")
    nav.install(page,fixture,nav.load(package,root,False))
    page.evaluate("""()=>{
      window.layer=()=>carrier().querySelector('.lv-speaking');
      window.alpha=()=>layer()?Number(getComputedStyle(layer()).opacity):0;
      window.sound=()=>audit.sounds.at(-1).element;
    }""")
    note=page.locator(".rl09-whisper")
    for tone in ("light","dark"):
        theme(page,tone)
        before=page.evaluate("JSON.stringify(localStorage)")
        page.mouse.click(1700,395,click_count=3 if voiced else 1)
        page.wait_for_function("alpha()>0 && alpha()<1")
        page.wait_for_function("alpha()===1 && !layer().getAnimations().length")
        caption=note.inner_text()
        assert caption and (not voiced or "叫我" in caption)
        page.evaluate("sound().pause()")
        page.wait_for_function("alpha()<.85 && alpha()>.05")
        # Pause the actual CSS property mid-fade to measure the exact reversal
        # without relying on the host's frame rate or audio device latency.
        previous=page.evaluate("""()=>{
          window.firstLayer=layer();
          const a=layer().getAnimations()[0];
          a.pause();a.currentTime=a.effect.getTiming().duration/2;
          return alpha();
        }""")
        assert .35<previous<.65
        if voiced:
            # A fast change to the next line should replace the complete head
            # directly, without briefly restoring the resting face.
            page.evaluate("""()=>{
              window.faceChanges=[];
              window.faceWatch=new MutationObserver(rows=>faceChanges.push(...rows.map(r=>r.oldValue)));
              faceWatch.observe(carrier(),{attributeFilter:['data-lv-expression'],attributeOldValue:true});
            }""")
            page.mouse.dblclick(1700,395)
        else:
            page.evaluate("sound().play()")
        page.wait_for_function("layer() && layer().getAnimations().some(a=>a.playState==='running')")
        assert page.evaluate("layer()===firstLayer && alpha()>=.34")
        if voiced:
            assert page.evaluate("""()=>{
              faceWatch.disconnect();
              return faceChanges.length===1 && faceChanges[0]==='7' && carrier().dataset.lvExpression==='3';
            }""")
        page.wait_for_function("alpha()===1 && !layer().getAnimations().length")
        assert (note.inner_text()!=caption)==voiced and page.evaluate("audit.active()===1")
        # The player releases the source on end, which resets HTMLMediaElement.ended.
        page.evaluate("()=>{window.lineEnded=false;sound().addEventListener('ended',()=>window.lineEnded=true,{once:true})}")
        # The ordinary caption retains its Blob until the reading timeout.
        # Measure opacity at audio end, not when the URL is released.
        page.wait_for_function("window.lineEnded",timeout=15000)
        page.wait_for_function("alpha()>0 && alpha()<1")
        page.wait_for_function("!layer()")
        page.wait_for_function("!audit.active()")
        if voiced:assert note.is_visible()
        else:
            page.locator("#lv-trigger").click()
            page.locator("#lv-done").click()
            page.mouse.click(1700,395,click_count=3)
            assert "叫我" in note.inner_text()
            page.wait_for_function("!layer() && !audit.active()")
        assert page.evaluate("JSON.stringify(localStorage)")==before
        page.locator("#lv-trigger").click()
        page.locator("#lv-done").click()
        print("PASS",tone,"fade in, retarget in place, natural fade out,", "voiced reply" if voiced else "caption-only reply")

    page.mouse.click(1700,395)
    page.wait_for_function("alpha()>0 && alpha()<1")
    page.emulate_media(reduced_motion="reduce")
    page.wait_for_function("alpha()===1 && !layer().getAnimations().length")
    page.evaluate("sound().pause()")
    page.wait_for_function("!layer()")
    page.emulate_media(reduced_motion="no-preference")
    page.evaluate("sound().play()")
    page.wait_for_function("alpha()>0 && alpha()<1")
    page.evaluate("window.dispatchEvent(new Event('blur'))")
    assert page.evaluate("!layer() && !audit.active()")
    page.evaluate("skin().cleanup()")
    assert not errors,errors
    print("PASS live reduced-motion change and immediate blur cleanup")


if __name__=="__main__":
    with TemporaryDirectory() as td,sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,args=["--mute-audio","--disable-background-networking"])
        try:
            page=browser.new_page(viewport={"width":1920,"height":1040},offline=True,reduced_motion="no-preference")
            exercise(page,Path(td),Path(sys.argv[1]).resolve())
        finally:
            browser.close()
