"""Cold-start races in an offline package. Run python tests/parallel.py <JP package>."""
from pathlib import Path
from tempfile import TemporaryDirectory
import base64
import subprocess
import sys

from playwright.sync_api import sync_playwright
from navigation import SHELL, load


def early_script(base):
    node = base / "runtime/node.exe"
    return subprocess.check_output(
        [str(node) if node.exists() else "node", "--input-type=module", "-e",
         "import {loadArrival} from './engine/scripts/print.mjs';"
         "process.stdout.write(await loadArrival('./engine'))"],
        cwd=base, encoding="utf8")


def account_setup(page, base, fixture, scripts):
    """A first-run form can replace the blank page while a cut is loading."""
    node = base / "runtime/node.exe"
    guard = subprocess.check_output(
        [str(node) if node.exists() else "node", "--input-type=module", "-e",
         "import {earlyPayloadFor} from './engine/scripts/injector.mjs';"
         "process.stdout.write(earlyPayloadFor('window.applied=true', 'test'))"],
        cwd=base, encoding="utf8")
    origin = dict(protocol="app:", host="-", pathname="/index.html",
                  search="", href="app://-/index.html")
    early, payload = scripts
    for mode in ["trace", "short", "full"]:
        page.goto(fixture.as_uri())
        page.evaluate("""mode=>{
          localStorage.setItem('leafvein.startup.v1',JSON.stringify({mode,sound:false}));
          window.sidebar=document.querySelector('aside');
          sidebar.remove();
          for(const p of pages)p.remove();
          document.body.insertAdjacentHTML('beforeend','<div id="root"></div><button class="text-onboarding-body"></button>');
          window.plate=()=>document[Symbol.for('leafvein.arrival.v1')];
        }""", mode)
        assert page.evaluate("(location)=>" + early, origin)
        page.evaluate("(location)=>" + guard, origin)
        assert page.evaluate("!!plate() && !window.applied")
        page.evaluate("""()=>{
          window.player=plate().host.shadowRoot.querySelector('video');
          document.getElementById('root').append(document.querySelector('button.text-onboarding-body'));
        }""")
        page.wait_for_function("!plate()", timeout=2000)
        assert page.evaluate("""!window.applied && !window.__leafVeinOpeningReady &&
          !document.querySelector('#leafvein-arrival,#leafvein-layout') &&
          (!player || (!player.isConnected && player.paused && !player.hasAttribute('src')))""")
        page.locator('#root button').click(timeout=1200)
        page.evaluate("""()=>{
          document.getElementById('root').remove();
          document.body.append(sidebar,...pages);
        }""")
        page.wait_for_timeout(350)
        assert not page.evaluate("!!window.applied"), "retired timer applied without a new probe"
        page.evaluate("(location)=>" + guard, origin)
        assert page.evaluate("window.applied")
        page.evaluate(payload)
        page.wait_for_function("!!carrier() && sample().logo && sample().portrait>0")
        assert page.evaluate("""!plate() && !document.querySelector('#leafvein-layout')
          .shadowRoot.querySelector('#lv-cinema[open]') && !renderErrors.length""")
    print('PASS  account setup: plate retired, no bindings, late workspace restored', flush=True)


def collect(page, base, fixture, scripts, mode, late=False, output=None):
    early, payload = scripts
    page.goto(fixture.as_uri())
    page.evaluate("""mode=>{
      localStorage.setItem('leafvein.startup.v1',JSON.stringify({mode,sound:false,volume:45}));
      document.body.style.visibility='hidden';
      for(const p of pages)p.remove();
      window.start=performance.now();
      window.time=()=>Math.round(performance.now()-start);
      window.root=()=>document.querySelector('#leafvein-layout,#leafvein-arrival')?.shadowRoot;
      window.film=()=>root()?.querySelector('#lv-cinema');
      window.actor=()=>document.getElementById('leafvein-print');
      window.stats={};
      window.mark=(key,v)=>{if(v&&!(key in stats))stats[key]=time()};
      const tick=()=>{
        const p=actor(), dialog=film(), veil=root()?.querySelector('.arrival');
        const ready=p?.checkVisibility({opacityProperty:true,visibilityProperty:true});
        const waiting=veil?.checkVisibility({opacityProperty:true,visibilityProperty:true});
        mark('plate',waiting);
        mark('frame',dialog?.hasAttribute('data-playing')&&dialog.open);
        mark('workspace',ready);
        mark('portrait',ready&&Number(getComputedStyle(p,'::after').opacity)>.01);
        const active=!!(p&&getComputedStyle(p,'::before').maskImage.includes('blob:'));
        if(active){
          mark('trace',true);
          if(!ready||dialog?.open||waiting||!stats.portrait)stats.premature=true;
        }
        if(stats.trace&&!active)mark('settled',true);
        if(!stats.settled)requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }""", mode)
    # The offline fixture supplies only the app URL. Do not weaken the gate in production.
    run = "(location)=>" + early
    origin = dict(protocol="app:", host="-", pathname="/index.html", search="")
    for wrong in [dict(host="other"), dict(pathname="/detached-window.html"),
                  dict(search="?initialRoute=%2Favatar-overlay"), dict(protocol="file:")]:
        assert not page.evaluate(run, {**origin, **wrong})
    assert page.evaluate(run, origin)
    assert not page.evaluate(run, origin)
    assert page.evaluate("!window.__leafVeinOpeningReady && !window.__CODEX_DREAM_SKIN_STATE__")
    page.wait_for_function("stats.plate!==undefined")
    if mode != "trace":
        clip = base / "cinema" / (mode + ".mp4")
        assert page.evaluate("""([mode,size])=>{
            window.early=document[Symbol.for('leafvein.arrival.v1')].movie.bridge;
            const job=early.take();
            window.input=early.receiver(job.id);
            window.original=film().querySelector('video');
            return !early.take() && job.mode===mode && input.beginMedia({size,mime:'video/mp4'});
        }""", [mode, clip.stat().st_size])
        with clip.open("rb") as source:
            while part := source.read(480 * 1024):
                assert page.evaluate("s=>input.appendMedia(s)", base64.b64encode(part).decode('ascii'))
        assert page.evaluate("input.commitMedia()")
        page.wait_for_function("stats.frame!==undefined&&original.currentTime>.3")
        assert page.evaluate("!actor()&&!document.querySelector('main')&&film().open")
        if late:
            page.wait_for_function("!film().open && original.src===''", timeout=10000)
            assert page.evaluate("root().querySelector('.arrival.tail').checkVisibility()")
    else:
        page.wait_for_timeout(370)
        assert page.evaluate("""!film() && root().querySelector('.arrival .film-dial')
            .getAnimations({subtree:true}).some(a=>a.playState==='running')""")
    if output:
        page.screenshot(path=output / (mode + '-early.png'))
    page.evaluate("""()=>{
      stats.mount=time();
      document.body.append(...pages);
      window.calls=0;window.__leafVeinOpeningReady=()=>calls++;
    }""")
    page.evaluate(payload)
    page.evaluate("""()=>{
      window.opening=window.__CODEX_DREAM_SKIN_STATE__.opening;
      opening.ready(true);opening.ready(true);
    }""")
    # Stay hidden longer than the old decoding timeout. DOM presence alone
    # must not spend the stroke animation or dismiss the loading surface.
    page.wait_for_timeout(1650)
    assert page.evaluate("""!!actor()&&!stats.trace&&calls===0&&!opening.take()&&
        !!root().querySelector('.arrival')"""), page.evaluate("stats")
    if mode == "full":
        assert page.evaluate("original===film().querySelector('video')&&original.currentTime>1")
    page.evaluate("document.body.style.visibility='visible'")
    page.wait_for_function("!!stats.trace", timeout=17000)
    if output:
        page.wait_for_timeout(590)
        page.screenshot(path=output / (mode + '-stroke.png'))
    assert page.evaluate("!film().open&&!root().querySelector('.arrival')&&calls===0")
    page.wait_for_function("!!stats.settled", timeout=5000)
    page.evaluate("opening.ready(true);select(1)")
    page.wait_for_timeout(160)
    assert page.evaluate("""!actor().hasAttribute('data-rl09-entry')&&!root().querySelector('video')&&
        !document[Symbol.for('leafvein.arrival.v1')]&&!opening.take()&&calls===0""")
    result = page.evaluate("stats")
    assert result['workspace'] <= result['portrait'] < result['trace'], result
    assert not result.get('premature') and result['settled']-result['trace'] >= 2700, result
    if mode != 'trace':
        assert result['frame'] < result['mount'], result
    print(mode, result, flush=True)
    return result


def main():
    base = Path(sys.argv[1]).resolve(strict=True)
    output = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        path = Path(temp)
        fixture = path / 'boot.html'
        fixture.write_text(SHELL, encoding='utf8')
        scripts = early_script(base), load(base, path)
        browser = pw.chromium.launch(args=['--mute-audio'])
        page = browser.new_page(viewport={'width': 1920, 'height': 1032}, reduced_motion='no-preference')
        page.context.set_offline(True)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        account_setup(page, base, fixture, scripts)
        assert not errors, errors
        for mode in ['trace', 'short', 'full']:
            collect(page, base, fixture, scripts, mode, mode == 'short', output)
            assert not errors, errors
        browser.close()


if __name__ == "__main__":
    main()
