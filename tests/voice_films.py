"""Offline Chromium test of the six packaged openings.

python -B tests/voice_films.py <extracted Voice directory> <report directory>
Only the Windows file sender and the native audio device are simulated.
"""
import hashlib
import json
import sys
from datetime import datetime
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def fixture(base):
    studio = base / 'studio'
    scripts = ['leaf-usage.js', 'layout-model.js', 'layout-ui.js', 'framing.js', 'leaf-intro.js', 'appearance-mode.js', 'movie.js', 'settings.js']
    css = '\n'.join((studio / n).read_text('utf8') for n in ('layout.css', 'settings.css'))
    return ('<!doctype html><meta charset="utf-8"><body><input type="file" id="file" hidden>'
            + ''.join(f'<script src="{(studio / n).as_uri()}"></script>' for n in scripts)
            + '<script>const css=' + json.dumps(css) + r""";
    const modes=['short','full'];
    let bridge,root;
    if(location.search==='?cold'){
        if(!leafArrival(css,modes)) throw Error('No early film');
        const arrival=document[Symbol.for('leafvein.arrival.v1')];
        bridge=arrival.movie.bridge;
        root=arrival.host.shadowRoot;
    }else{
        const section=document.createElement('section');
        document.body.append(section);
        const ui=leafLayoutUI(section,css);
        const watch=(target,name,fn,options)=>target.addEventListener(name,fn,options);
        const settings=leafSettings(ui,{modes},{watch,enable(){},queue(){}});
        settings.position({left:0,top:0,w:innerWidth,h:innerHeight});
        bridge=settings.opening;
        root=section.shadowRoot;
    }
    const film=()=>root.querySelector('#lv-cinema video');
    const ticket=()=>{window.job=bridge.take();return job};
    const audio=action=>bridge.audio(job.id,action);
    async function transfer(){
        const file=document.getElementById('file').files[0];
        const port=bridge.receiver(job.id);
        if(!port.beginMedia({mime:'video/mp4',size:file.size})) throw Error('beginMedia');
        const bytes=new Uint8Array(await file.arrayBuffer());
        for(let i=0;i<bytes.length;i+=480*1024){
            const part=bytes.subarray(i,i+480*1024);
            if(!port.appendMedia(part.toBase64(),i)) throw Error('appendMedia');
        }
        return port.commitMedia(job.sound);
    }
    async function movieHash(){
        const data=await (await fetch(film().currentSrc)).arrayBuffer();
        const digest=await crypto.subtle.digest('SHA-256',data);
        return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    }
    </script>""")


def receiver(page, path, digest, cold):
    """Feed the renderer-selected file and check the decoded player's actual blob."""
    conn = page.context.new_cdp_session(page)

    def read(expr):
        result = conn.send('Runtime.evaluate', dict(expression=expr, userGesture=False,
                                                     awaitPromise=True, returnByValue=True))
        assert 'exceptionDetails' not in result, result.get('exceptionDetails')
        return result['result'].get('value')

    job = read('ticket()')
    assert job and job['mode'] == path.stem and job['sound'] is cold, (path, job)
    assert read('bridge.take()') is None
    # Emulate the sender without a browser gesture, Node or the native helper.
    doc = conn.send('DOM.getDocument')['root']['nodeId']
    node = conn.send('DOM.querySelector', dict(nodeId=doc, selector='#file'))['nodeId']
    conn.send('DOM.setFileInputFiles', dict(nodeId=node, files=[str(path)]))
    if cold:
        assert read('!navigator.userActivation.hasBeenActive')
    result = read('transfer()')
    clock = None
    if cold:
        assert result == 'audio', result
        assert read("film().muted && !bridge.audio('stale','start') && audio('start')")
    else:
        assert result is True and read("audio('start')") is None
    for attempt in range(80):
        if read('film()?.readyState>=2 && !film().paused && film().currentTime>0.04'):
            break
        page.wait_for_timeout(40)
    else:
        raise AssertionError(f'No decoded frame for {path}')
    expected = 6 if path.stem.startswith('short') else 14
    assert read('[film().videoWidth,film().videoHeight,film().duration,film().muted]') == [
        3840, 2160, expected, cold]
    if cold:
        assert read("root.querySelector('#lv-cinema').dataset.audio==='windows'")
        clock = read("audio('clock')")
        assert clock and clock['gain'] == 45 and 0 < clock['ms'] < 2000, clock
    assert read('movieHash()') == digest, path
    page.keyboard.press('Escape')
    expect(page.locator('#lv-cinema video')).to_have_count(0)
    assert read("audio('clock')") is None
    conn.detach()
    return {'mode': job['mode'], 'blob_sha256': digest, 'duration': expected, 'audio_clock': clock}


def run(base, out):
    out.mkdir(parents=True, exist_ok=True)
    site = out / 'films.html'
    site.write_text(fixture(base), encoding='utf8')
    errors, rows = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=['--mute-audio', '--autoplay-policy=document-user-activation-required'])
        try:
            page = browser.new_page(offline=True, viewport={'width': 1440, 'height': 920},
                                    reduced_motion='no-preference')
            page.set_default_timeout(6000)
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('request', lambda req: errors.append(req.url) if req.url.startswith(('http:', 'https:')) else None)
            for lang, suffix in [('zh', '-zh'), ('en', '-en'), ('ja', '')]:
                for cut in ('short', 'full'):
                    path = base / 'cinema' / f'{cut}{suffix}.mp4'
                    with path.open('rb') as fp:
                        digest = hashlib.file_digest(fp, 'sha256').hexdigest()
                    page.goto(site.as_uri())
                    page.evaluate("localStorage.clear()")
                    page.reload()
                    page.locator('#lv-trigger').click()
                    page.locator('#lv-tab-alerts').click()
                    daily = {'zh': 'en', 'ja': 'zh', 'en': 'ja'}[lang]
                    page.locator('#lv-opening-voice-' + lang).click()
                    page.locator('#lv-voice-' + daily).click()
                    page.locator('#lv-tab-opening').click()
                    page.locator('#lv-mode-' + cut).click()
                    expect(page.locator('#lv-film-voice-' + lang)).to_have_attribute('aria-pressed', 'true')
                    expect(page.locator('#lv-sound')).not_to_be_checked()
                    page.locator('#lv-sound').check()
                    page.wait_for_function("JSON.parse(localStorage.getItem('leafvein.startup.v1'))?.sound")
                    assert page.evaluate("localStorage.getItem('leafvein.voice.v1')") == daily
                    page.locator('#lv-preview').click()
                    manual = receiver(page, path, digest, False)
                    expect(page.locator('#lv-settings')).to_be_visible()
                    # The same isolated context carries the UI choice to a fresh document.
                    page.goto(site.as_uri() + '?cold')
                    cold = receiver(page, path, digest, True)
                    assert not errors, errors
                    rows.append(dict(language=lang, daily=daily, cut=cut, manual=manual, cold=cold))
                    print('PASS settings and cold:', path.name, cold['audio_clock'], flush=True)
            assert len({row['manual']['blob_sha256'] for row in rows}) == 6
            page.goto((base / '开屏预览.html').as_uri())
            for row in rows:
                page.locator('#voice [data-value="' + row['language'] + '"]').click()
                page.locator('.cut[data-cut="' + row['cut'] + '"]').click()
                video = page.locator('#host #lv-cinema video')
                expect(page.locator('#host #lv-cinema')).to_have_attribute('data-playing', '')
                source = video.evaluate('v=>v.currentSrc')
                expected = (base / 'cinema' / (row['manual']['mode'] + '.mp4')).as_uri()
                assert source == expected, (source, expected)
                assert video.evaluate('v=>[v.videoWidth,v.videoHeight,v.duration]') == [
                    3840, 2160, row['manual']['duration']]
                row['standalone'] = source.split('/')[-1]
                page.keyboard.press('Escape')
                page.locator('#again').click()
                expect(page.locator('#error')).to_be_empty()
                print('PASS standalone:', row['standalone'], flush=True)
            assert not errors, errors
            result = dict(package=base.name, completed=datetime.now().astimezone().isoformat(),
                          chromium=browser.version, offline=True, muted_browser=True,
                          native_helper_started=False, cases=rows)
            (out / 'report.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), 'utf8')
        finally:
            browser.close()


if __name__ == '__main__':
    run(Path(sys.argv[1]).resolve(strict=True), Path(sys.argv[2]).resolve())
