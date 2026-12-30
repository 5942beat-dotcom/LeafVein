"""Offline integration of a built package with WPF output from first-run.test.ps1.
python -B tests/first_run.py <package directory> <WPF proof directory> [other edition directory]
"""
import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from appearance import PAGE
from navigation import load
from parallel import early_script

origin = dict(protocol="app:", host="-", pathname="/index.html", search="")
starting = "leafvein.startup.v1"


def expression(package, data):
    code = """
        import {createFirstRun} from './engine/scripts/first-run.mjs';
        let raw='';
        for await (const bytes of process.stdin) raw+=bytes;
        const first=await createFirstRun('./engine',raw);
        await first.prepare({async evaluate(js){process.stdout.write(js);return 'saved'}});
        if(first.pending)process.exitCode=1;
    """
    return subprocess.check_output([str(package / "runtime/node.exe"), "--input-type=module", "-e", code],
                                    cwd=package, input=data, encoding="utf8")


def run(package, proof, temp, browser, other):
    tri = package.name.endswith("-Voice-win-x64")
    file = temp/'workspace.html'
    file.write_text(PAGE, encoding='utf8')
    payload = load(package, temp, meter=False)
    arrival = early_script(package)
    selected = (proof/'Customize.json').read_text('utf-8-sig')
    assert selected == (proof/'Limited.json').read_text('utf-8-sig')
    opening = expression(package, selected)
    off = expression(package, (proof/'Settings.json').read_text('utf-8-sig'))
    messages = []
    page = browser.new_page(viewport={'width': 1740, 'height': 1070}, color_scheme="light")
    page.context.set_offline(True)
    page.set_default_timeout(5000)
    page.on('pageerror', lambda exc: messages.append(str(exc)))
    page.on('request',lambda req: messages.append('network') if req.url.startswith(('https:','http:','ws:','wss:')) else None)
    page.goto(file.as_uri())
    page.evaluate("for (const p of pages) p.remove()")
    # Simulate opening the other edition with the same, partially configured profile.
    landing = expression(other or package, '{"landing":"new"}')
    assert page.evaluate("(location)=>"+landing, origin) == "saved"
    assert page.evaluate('k=>JSON.parse(localStorage.getItem(k))', starting) == {"landing": "new"}
    assert page.evaluate("(location)=>"+arrival, origin)
    cut = page.evaluate("""()=>document[Symbol.for('leafvein.arrival.v1')].movie?.bridge.take()?.mode??'trace'""")
    assert cut == ('short' if tri else 'trace'), cut
    print("PASS landing choice preserves the active edition's opening", cut)
    def apply_proof(name):
        data = (proof / (name + '.json')).read_text('utf-8-sig')
        assert page.evaluate('(location)=>'+expression(package, data), origin) == 'saved', name

    def stored(key):
        return page.evaluate('k=>JSON.parse(localStorage.getItem(k))', key)

    def movie_request():
        assert page.evaluate('(location)=>'+arrival, origin)
        return page.evaluate("""() => {
          const {movie,host}=document[Symbol.for('leafvein.arrival.v1')];
          const job=movie.bridge.take();
          return [job.mode,job.sound,host.shadowRoot.querySelector('video').volume];
        }""")

    page.reload()
    page.evaluate("for (const p of pages) p.remove()")
    apply_proof('SettingsSound')
    if tri:
        # Enabling sound alone must not pin the trilingual default on the
        # effects edition. Verify the actual movie in addition to the record.
        assert stored(starting) == dict(landing='new', sound=True, soundAtDefault=True)
        assert movie_request() == ['short', True, .45]
        page.reload()
        page.evaluate("for (const p of pages) p.remove()")
    else:
        assert stored(starting) == dict(landing='new')
    reminders = 'leafvein.whispers.v1' if tri else 'leafvein.whispers.captions.v1'
    completion = 'leafvein.completion-alert.jp.v1'
    prior = dict(mode='full', sound=False, volume=17, frame='contain', live=False, landing='new', switchMotion=False)
    rest = dict(enabled=False, minutes=90, timer=True)
    fixtures = {starting: prior, reminders: rest}
    if tri:
        rest['volume'] = 0
        fixtures[completion] = dict(enabled=False, sound=False, volume=0, backgroundOnly=False, threshold=30)
    page.evaluate('records=>{for(const [k,v] of Object.entries(records))localStorage.setItem(k,JSON.stringify(v))}', fixtures)
    apply_proof('SettingsSound')
    assert stored(starting) == dict(prior, sound=True)
    assert movie_request() == ['full', True, .17]
    apply_proof('SettingsMute')
    assert stored(starting) == prior
    apply_proof('SettingsVolume')
    assert stored(starting) == dict(prior, volume=26)
    apply_proof('LimitedBack')
    assert stored(reminders) == dict(rest, enabled=True)
    apply_proof('SettingsInterval')
    assert stored(reminders) == dict(rest, enabled=True, minutes=50)
    if tri:
        apply_proof('SettingsTask')
        assert stored(completion) == dict(fixtures[completion], enabled=True)
    print('PASS reopened wizard preserves the saved film, mute, volume and reminder choices')
    page.evaluate('keys=>keys.forEach(k=>localStorage.removeItem(k))', list(fixtures))
    page.reload()
    page.evaluate("for (const p of pages) p.remove()")
    assert page.evaluate("(location)=>"+opening, origin) == "saved"
    cut, audio, volume = movie_request()
    assert (cut, audio, volume) == ("full-zh" if tri else "full", True, .32)
    print("PASS initial movie request", cut, audio, volume)
    page.reload()
    page.evaluate("document[Symbol.for('leafvein.intro.v1')]=true")
    page.evaluate(payload)
    page.wait_for_function("!!carrier() && sample().logo && document.documentElement.dataset.dreamShell==='dark'")
    def ui(name):
        return page.locator('#lv-'+name)
    def selected_button(name):
        assert ui(name).get_attribute('aria-pressed')=='true', name
    ui('trigger').click()
    selected_button('landing-new')
    assert not ui('switch-motion').is_checked()
    if tri:
        ui('tab-alerts').click()
        selected_button('voice-zh')
        selected_button('opening-voice-zh')
        assert ui('completion-alert').is_checked() and ui('completion-sound').is_checked()
        assert ui('completion-background').is_checked()
    else:
        assert not ui('voice-zh').count() and not ui('completion-alert').count()
    selected_button('mode-full')
    assert ui('volume').input_value()=='32' and ui('sound').is_checked()
    assert ui('whispers').is_checked() and not ui('show-timer').is_checked()
    selected_button('whisper-30')
    print("PASS rendered controls agree with the confirmed wizard")
    if tri:
        ui('tab-opening').click()
        selected_button('film-voice-zh')
    # Deliberately reload immediately, before any asynchronous UI confirmation.
    ui('mode-trace').click()
    page.reload()
    page.evaluate("for (const p of pages) p.remove()")
    assert page.evaluate("(location)=>"+arrival, origin)
    assert page.evaluate("!document[Symbol.for('leafvein.arrival.v1')].movie")
    assert page.evaluate('k=>JSON.parse(localStorage.getItem(k)).mode',starting)=='trace'
    print("PASS later edit survives next startup")
    page.reload()
    page.evaluate("for (const p of pages) p.remove()")
    assert page.evaluate("(location)=>"+off, origin)=='saved'
    assert not page.evaluate("(location)=>"+arrival, origin)
    assert not page.locator('#leafvein-arrival').count()
    assert page.evaluate('k=>JSON.parse(localStorage.getItem(k)).volume',starting)==32
    print("PASS off skips first frame without losing the user's volume")
    timer = expression(package, '{"timer":true,"rest":false}')
    assert page.evaluate("(location)=>"+timer, origin) == "saved"
    page.reload()
    page.evaluate("document[Symbol.for('leafvein.intro.v1')]=true")
    page.evaluate(payload)
    page.wait_for_function("!!carrier() && sample().logo")
    ui('trigger').click()
    if tri:
        ui('tab-alerts').click()
    assert ui('show-timer').is_checked() and not ui('whispers').is_checked()
    print("PASS front-window timer works with reminders disabled")
    page.reload()
    before=page.evaluate('()=>({...localStorage})')
    page.evaluate("""() => {
      const original=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v){
        if(k==='leafvein.appearance.v1') throw Error('Storage unavailable');
        return original.call(this,k,v);
      }
    }""")
    page.evaluate("localStorage.removeItem('leafvein.appearance.v1')")
    before.pop('leafvein.appearance.v1',None)
    assert page.evaluate("(location)=>"+opening, origin)=='failed'
    assert page.evaluate("()=>({...localStorage})")==before
    if tri:
        page.evaluate("""() => {
          localStorage.setItem('leafvein.voice.v1','ja');
          localStorage.removeItem('leafvein.voice.scenes.v1');
        }""")
        retry = expression(package, 'a'*32+'-t:{"voice":"zh","appearance":"dark"}')
        assert page.evaluate('(location)=>'+retry, origin) == 'failed'
        assert page.evaluate("localStorage.getItem('leafvein.voice.v1')") == 'ja'
        assert page.evaluate("localStorage.getItem('leafvein.setup.receipt.v1.t')") is None
    assert not page.evaluate("(location)=>"+arrival,origin)
    page.evaluate(payload)
    page.wait_for_function('!!window.__CODEX_DREAM_SKIN_STATE__?.opening')
    page.evaluate("window.__CODEX_DREAM_SKIN_STATE__.opening.ready(true)")
    assert '未能保存' in page.locator('#leafvein-layout .toast').text_content()
    print("PASS storage refusal avoids stale playback and explains recovery")
    if tri:
        ui('trigger').click()
        ui('tab-alerts').click()
        ui('voice-en').click()
        selected_button('voice-en')
        selected_button('opening-voice-ja')
        page.reload()
        assert page.evaluate('(location)=>'+retry, origin) == 'saved'
        assert page.evaluate("localStorage.getItem('leafvein.voice.v1')") == 'en'
        assert stored('leafvein.voice.scenes.v1')['opening'] == 'ja'
        assert stored('leafvein.appearance.v1')['mode'] == 'dark'
        page.evaluate("document[Symbol.for('leafvein.intro.v1')]=true")
        page.evaluate(payload)
        page.wait_for_function('!!carrier() && sample().logo')
        ui('trigger').click()
        ui('tab-alerts').click()
        selected_button('voice-en')
        selected_button('opening-voice-ja')
        print('PASS a daily voice selected after storage failure survives the wizard retry')
        if other:
            page.reload()
            page.evaluate("""() => {
              localStorage.removeItem('leafvein.startup.v1');
              const login=document.createElement('button');
              login.className='text-onboarding-body';
              const shell=document.createElement('div');
              shell.id='root';
              shell.append(login);
              document.body.append(shell);
            }""")
            pending = expression(package, 'b'*32+'-t:{"mode":"full","sound":true,"volume":32,"landing":"new"}')
            mute = expression(other, 'c'*32+'-e:{"mode":"full","sound":false}')
            assert page.evaluate('(location)=>'+pending, origin) == 'defer'
            assert stored(starting) is None
            page.reload()
            assert page.evaluate('(location)=>'+mute, origin) == 'saved'
            page.reload()
            assert page.evaluate('(location)=>'+pending, origin) == 'saved'
            assert stored(starting) == dict(mode='full', sound=False, volume=45, landing='new')
            # Match the empty home used above for a genuine cold opening.
            page.evaluate("for (const p of pages) p.remove()")
            assert movie_request()[1:] == [False, .45]
            assert page.evaluate("document[Symbol.for('leafvein.arrival.v1')].host.shadowRoot.querySelector('video').muted")
            print('PASS a later effects-edition mute survives the trilingual login retry')
    assert not messages,messages
    page.close()


if __name__ == "__main__":
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        browser=pw.chromium.launch(args=['--mute-audio'])
        try:
            other = Path(sys.argv[3]).resolve() if len(sys.argv)>3 else None
            run(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(), Path(tmp), browser, other)
        finally:
            browser.close()
