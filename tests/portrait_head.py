"""Two printed opacities must never mix different expressions, even while buffering.
    python -B tests/portrait_head.py TRILINGUAL_DIR
"""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright
from appearance import PAGE, theme
from home_gauges import HOME
from voice_switch import PROBE
import navigation as nav


def check_layers(page, pack):
    # PNG transparency must never expose the old expression between the brow and the jaw.
    tiles = {}
    for number in range(2, 12):
        key = str(number)
        for tone in ("day", "night"):
            tiles[f"{tone}-{key}"] = pack["expressions"][key][tone]
        tiles[f"face-{key}"] = pack["speaking"]["faces"][key]
    invalid = page.evaluate("""async tiles => {
        const canvas = document.createElement('canvas');
        canvas.width = 384; canvas.height = 288;
        const ctx = canvas.getContext('2d', {willReadFrequently:true});
        const invalid = [];
        for(const [key,b64] of Object.entries(tiles)) {
            const tile = new Image();
            tile.src = 'data:image/png;base64,' + b64;
            await tile.decode();
            ctx.clearRect(0, 0, 384, 288);
            ctx.drawImage(tile, 0, 0);
            const {data} = ctx.getImageData(146, 102, 127, 121);
            if (tile.naturalWidth!==384 || tile.naturalHeight!==288 ||
                data.some((value, i) => i%4===3 && value!==255)) invalid.push(key);
        }
        return invalid;
    }""", tiles)
    assert not invalid, ("Uncovered or unregistered heads", invalid)
    print("PASS 30 head layers, 384 x 288, no underprint from brow to jaw")


def check(page, package, folder, tone):
    errors = []
    page.set_default_timeout(7500)
    page.on("pageerror", lambda error: errors.append(str(error)[:150]))
    page.add_init_script(PROBE)
    page.add_init_script("localStorage.setItem('leafvein.appearance.v1',JSON.stringify({mode:'follow'}))")
    fixture = folder / "portrait.html"
    fixture.write_text(PAGE + HOME, encoding="utf8")
    nav.install(page, fixture, nav.load(package, folder, False))
    theme(page, tone)
    page.evaluate("""() => {
        window.layer = () => carrier().querySelector('.lv-speaking');
        window.duringFade = () => layer() && Number(getComputedStyle(layer()).opacity) > 0 &&
                                    Number(getComputedStyle(layer()).opacity) < 1;
    }""")
    page.mouse.click(1700, 395, click_count=3)
    page.wait_for_function("layer() && getComputedStyle(layer()).opacity === '1'")
    assert page.evaluate("carrier().dataset.lvExpression") == "7"
    page.evaluate("audit.sounds.at(-1).element.pause()")
    page.wait_for_function("duringFade()")
    # Freeze opacity at a real, visible overlap. Defer only the next play event.
    page.evaluate("""() => {
        const fade=layer().getAnimations()[0];
        fade.pause();fade.currentTime=fade.effect.getTiming().duration/2;
        window.keepPlay=HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play=function(){
            return new Promise((resolve, reject)=>{
                window.nextAudio=()=>keepPlay.call(this).then(resolve,reject)
            });
        };
    }""")
    page.mouse.dblclick(1700, 395)
    page.wait_for_function("carrier().dataset.lvExpression === '3' && typeof window.nextAudio === 'function'")
    assert page.evaluate("duringFade()")
    pack = json.JSONDecoder().raw_decode((package / "engine/assets/renderer-inject.js")
                                         .read_text("utf-8-sig").split('const pack=', 1)[1])[0]
    matches = page.evaluate("""([head,rest])=>{
        const live=getComputedStyle(layer(),'::after');
        const base=getComputedStyle(carrier(),'::after');
        return [live.backgroundImage.includes(head),base.backgroundImage.includes(rest),
                live.backgroundSize===base.backgroundSize.split(',')[0],
                live.backgroundPosition===base.backgroundPosition.split(',')[0]];
    }""", [pack["speaking"]["faces"]["3"], pack["expressions"]["3"]["night" if tone=="dark" else "day"]])
    assert all(matches), (tone, "bright/dim head ID, size, position", matches)
    page.evaluate("""()=>{HTMLMediaElement.prototype.play=keepPlay;nextAudio()}""")
    page.wait_for_function("layer() && getComputedStyle(layer()).opacity==='1' && audit.active()===1")
    page.evaluate("skin().cleanup()")
    if tone == "light":
        check_layers(page, pack)
    assert not errors and page.evaluate("!audit.active()"), errors
    print("PASS", tone, "third to fifth tap during playback delay, matching head and registration")


if __name__ == "__main__":
    with TemporaryDirectory() as td, sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, args=["--mute-audio", "--disable-background-networking"])
        try:
            for scheme in ("light", "dark"):
                page = browser.new_page(viewport={"width": 1920, "height": 1040}, offline=True)
                try:
                    check(page, Path(sys.argv[1]).resolve(), Path(td), scheme)
                finally:
                    page.close()
        finally:
            browser.close()