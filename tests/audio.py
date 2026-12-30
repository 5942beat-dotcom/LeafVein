"""Exercise the installed player's real play() rejection without granting a gesture.

python tests/audio.py <Windows cinema package>. This offline test observes the
renderer-to-output clock. It does not start a Windows output device.
"""
from pathlib import Path
import base64
import json
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


def fixture(base):
    studio = base / "studio"
    css = "\n".join((studio / name).read_text('utf8') for name in ('layout.css', 'settings.css'))
    appearance = ('appearance-mode.js',) if (studio / 'appearance-mode.js').is_file() else ()
    scripts = ''.join('<script src="' + (studio / filename).as_uri() + '"></script>'
                      for filename in ('layout-ui.js', 'leaf-usage.js', 'layout-model.js', 'layout.js',
                                       'framing.js', *appearance, 'movie.js', 'settings.js'))
    return '<!doctype html><meta charset="utf-8"><body>' + scripts + '<script>const css=' + json.dumps(css) + r""";
    const [mode,scenario]=location.search.slice(1).split('-');
    const sound=scenario!=='silent';
    const choice={mode,sound,volume:36,landing:'resume'};
    localStorage.setItem('leafvein.startup.v1',JSON.stringify(choice));
    const early=leafArrival(css,['short','full']);
    const bridge=document[Symbol.for('leafvein.arrival.v1')].movie.bridge;
    const ticket=bridge.take(), input=bridge.receiver(ticket.id);
    const ui=()=>document.querySelector('#leafvein-layout,#leafvein-arrival')?.shadowRoot;
    const video=ui().querySelector('video');
    const control=op=>bridge.audio(ticket.id,op);
    const hint=()=>!!ui()?.querySelector('[data-invite]');
    const output=()=>ui()?.querySelector('#lv-cinema')?.dataset.audio;
    function attach(){
      const main=document.createElement('main');
      main.dataset.dsPart='main';main.style.cssText='position:fixed;inset:0';document.body.append(main);
      window.__leafVeinOpeningReady=()=>{throw Error('duplicate film')};
      window.view=leafWindowLayout({css,desktop:{modes:['short','full']}});view.mount();
      window.__CODEX_DREAM_SKIN_STATE__=view;
      view.opening.ready(true);
      if(view.opening.take()||ui().querySelector('video')!==video)throw Error('replaced player');
    }
    </script>"""


def run(page, file, base, mode, case):
    page.goto(file.as_uri() + '?' + mode + '-' + case)
    conn = page.context.new_cdp_session(page)

    def read(expression):
        response = conn.send('Runtime.evaluate', dict(expression=expression, userGesture=False,
                                                      awaitPromise=True, returnByValue=True))
        assert 'exceptionDetails' not in response, response.get('exceptionDetails', {}).get('text')
        return response['result'].get('value')

    def wait_until(expression, seconds=4):
        for _ in range(seconds * 20):
            if read(expression):
                return
            page.wait_for_timeout(50)
        raise AssertionError((case, expression))

    assert read('early && !hint() && !navigator.userActivation.hasBeenActive')
    assert read('ticket.sound') == (case != 'silent')
    if case == 'inline':
        page.mouse.click(150, 165)
        assert read('navigator.userActivation.hasBeenActive')
    clip = base / 'cinema' / (mode + '.mp4')
    assert read("input.beginMedia({mime:'video/mp4',size:" + str(clip.stat().st_size) + "})")
    with clip.open('rb') as f:
        while chunk := f.read(480 * 1024):
            assert read("input.appendMedia('" + base64.b64encode(chunk).decode('ascii') + "')")
    result = read('input.commitMedia(ticket.sound)')
    if case in ('silent', 'inline'):
        assert result is True
        wait_until("!video.paused && video.currentTime>.1")
        assert read('video.muted') == (case == 'silent')
        assert read("control('start')") is None and not read('hint()')
    else:
        assert result == 'audio', result
        assert read("video.muted && output()==='preparing' && !hint() && !navigator.userActivation.hasBeenActive")
        if case == 'skip':
            page.keyboard.press('Escape')
            assert read("!ui() && control('start')==null")
        elif case in ('failed', 'timeout'):
            if case == 'failed':
                read("control('failed')")
            wait_until('hint() && !video.paused && video.muted')
            assert read("control('start')") is None
            page.keyboard.press('m')
            assert read('!video.muted && !hint()')
        else:
            assert read("!control('wrong') && !bridge.audio('stale','start')")
            assert read("control('start')")
            first = read("control('clock')")
            if not first['gain']:
                first = read("control('clock')")
            assert first['gain'] == 36 and 0 <= first['ms'] < 300, first
            assert read("!navigator.userActivation.hasBeenActive && output()==='windows' && video.muted && !hint()")
            assert read('attach(); view.opening.audio(ticket.id,"clock")')['gain'] == 36
            if case == 'toggle':
                read("window.nextSound=control('clock');true")
                page.keyboard.press('m')
                assert read('nextSound')['gain'] == 0 and read('video.muted')
                page.locator('#lv-toggle-sound').click()
                assert read("control('clock')")['gain'] == 36 and read('video.muted')
                read('video.pause()')
                assert read("control('clock')")['gain'] == 0
                read('video.play()')
                assert read("control('clock')")['gain'] == 36
                read("control('failed')")
                assert read('hint() && video.muted')
                page.keyboard.press('m')
                assert read('!hint() && !video.muted')
            elif case == 'cut':
                read("window.afterSkip=control('clock');true")
                page.keyboard.press('Escape')
                assert read('afterSkip') is None
                assert read("!video.isConnected && control('clock')==null")
            else:
                last = first['ms']
                for _ in range(100):
                    tick = read("control('clock')")
                    if tick is None:
                        break
                    # The browser can dispatch pause at the very end just
                    # before ended. Only that last pause may send zero gain.
                    ending = tick['gain'] == 0 and read("!video.isConnected || video.currentTime >= video.duration-.025")
                    assert (tick['gain'] == 36 or ending) and tick['ms'] >= last, tick
                    if ending:
                        continue
                    assert read('video.muted && !navigator.userActivation.hasBeenActive')
                    last = tick['ms']
                assert last >= (5400 if mode == 'short' else 13400), last
                assert read("!video.isConnected && control('clock')==null")
                print(mode, 'clock range', first['ms'], last, flush=True)
    assert read("JSON.stringify(choice)===localStorage.getItem('leafvein.startup.v1')")
    print(mode, case, 'OK', flush=True)


def main():
    base = Path(sys.argv[1]).resolve(strict=True)
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        file = Path(folder) / 'test.html'
        file.write_text(fixture(base), encoding='utf8')
        browser = pw.chromium.launch(args=['--mute-audio', '--autoplay-policy=document-user-activation-required'])
        for case in ['silent', 'inline', 'skip', 'failed', 'timeout', 'toggle', 'cut', 'short', 'full']:
            page = browser.new_page(viewport={'width': 1220, 'height': 830}, reduced_motion='no-preference')
            page.context.set_offline(True)
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            run(page, file, base, 'full' if case == 'full' else 'short', case)
            assert not errors, errors
            page.close()
        browser.close()


if __name__ == '__main__':
    main()
