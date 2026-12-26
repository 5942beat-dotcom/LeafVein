# SPDX-License-Identifier: MIT
"""Cold-play all openings of the selected local AGY edition in independent offline Edge processes."""
import hashlib
import json
import sys
from base64 import b64encode
from pathlib import Path

from playwright.sync_api import sync_playwright

WORKSPACE = 'http://127.0.0.1:43123/'
AGY = Path(__file__).resolve().parents[1] / 'agy'


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def measure(page, renderer, movie, label, expected, digest):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route(WORKSPACE, lambda route: route.fulfill(
        content_type='text/html', body='<!doctype html><main data-main-content-body>Workspace</main>'))
    page.goto(WORKSPACE)
    page.add_script_tag(path=renderer)
    page.evaluate(r'''([cut, size]) => {
        const film = window.film = globalThis[Symbol.for('rhine.dew.v1')];
        const begin = performance.now(), elapsed = () => performance.now() - begin;
        if (!film.begin(cut, true, size, {automatic:true})) throw Error('Opening begin rejected');
        const root = document.querySelector('rhine-dew-splash').shadowRoot;
        const v = root.querySelector('video');
        const arc = root.querySelector('.ring circle[pathLength]');
        const percent = root.querySelector('.percent');
        const caption = root.querySelector('.readout span');
        const at = p => percent.textContent === p+'%' && arc.getAttribute('stroke-dashoffset') === String(100-p);
        if (!at(0)) throw Error('Progress circle did not start empty');
        const point = root.querySelector('.ring circle[pathLength] + circle');
        function pointAngle(progress) {
            const transform = point.getAttribute('transform');
            // The initial point is at twelve o'clock without a transform.
            if (transform === null && progress === 0) return 0;
            const rotation = /^rotate\(([-+.\deE]+) 110 110\)$/.exec(transform);
            return Number(rotation?.[1]);
        }
        if (!point || pointAngle(0) !== 0 || Number(arc.getAttribute('pathLength')) !== 100 ||
            Number(arc.getAttribute('stroke-dasharray')) !== 100)
            throw Error('Invalid initial progress arc or gold point');
        const r = {events:[], dialFrames:0, maxRafGapMs:0, maxArcStepPct:0,
            maxReadoutStepPct:0, maxReadoutErrorPct:0, maxPointErrorDeg:0};
        let lastRaf, lastArc = 0, lastReadout = 0;
        function sampleDial(now) {
            const ms = elapsed();
            // Keep begin-to-first-callback latency separate from successive rAF gaps.
            if (lastRaf === undefined) r.firstRafMs = ms;
            else r.maxRafGapMs = Math.max(r.maxRafGapMs, now - lastRaf);
            lastRaf = now;
            r.dialFrames++;
            const offset = arc.getAttribute('stroke-dashoffset');
            const progress = 100 - Number(offset);
            const text = percent.textContent;
            const readout = Number(text.slice(0, -1));
            const angle = pointAngle(progress);
            if (!arc.isConnected || !point.isConnected || !percent.isConnected || !offset?.trim() ||
                !(lastArc <= progress && progress <= 100) || !Number.isFinite(angle) ||
                !Number.isInteger(readout) || text !== readout+'%' || readout < lastReadout ||
                readout > progress || (readout === 100) !== (progress === 100)) {
                r.dialError ??= `Invalid dial at ${ms} ms: offset=${offset}, label=${text}, angle=${angle}`;
                return;
            }
            if (angle > 0) r.firstMoveMs ??= ms;
            r.maxArcStepPct = Math.max(r.maxArcStepPct, progress - lastArc);
            r.maxReadoutStepPct = Math.max(r.maxReadoutStepPct, readout - lastReadout);
            r.maxReadoutErrorPct = Math.max(r.maxReadoutErrorPct, progress - readout);
            r.maxPointErrorDeg = Math.max(r.maxPointErrorDeg, Math.abs(angle - progress * 3.6));
            lastArc = progress;
            lastReadout = readout;
            if (Math.abs(Number(offset)-50) < 5) r.midMs ??= ms;
            if (at(100)) {
                if (v.readyState < 2) r.dialError ??= 'Full dial before first frame';
                r.fullMs ??= ms;
            }
        }
        function observe(now) {
            if (!v.isConnected || v.ended) return;
            if (r.playMs == null && caption.textContent !== '正在载入《晨露》')
                r.dialError ??= 'Unexpected opening caption';
            if (r.fullMs == null) sampleDial(now);
            else if (r.playMs == null && (!at(100) || pointAngle(100) !== 360))
                r.dialError ??= `Dial left the full-circle hold at ${elapsed()} ms`;
            const dropped = v.getVideoPlaybackQuality().droppedVideoFrames;
            if (dropped) r.firstDropAt ??= v.currentTime;
            if (v.currentTime >= 1 && r.firstAt == null) {
                r.firstAt = v.currentTime;
                r.firstSecondDropped = dropped;
            }
            raf = requestAnimationFrame(observe);
        }
        let raf = requestAnimationFrame(observe);
        window.addEventListener('pagehide', () => cancelAnimationFrame(raf), {once:true});
        for (const type of ['play','playing','seeking','seeked','waiting','stalled','pause','ratechange']) {
            v.addEventListener(type, () => {
                if (type === 'pause' && v.ended) return;
                r.events.push(type);
                if (type === 'play') r.playMs = elapsed();
                if (type === 'playing') r.playingMs = elapsed();
            });
        }
        // Capture before the renderer's ended listener detaches and reloads the video.
        v.addEventListener('ended', () => {
            cancelAnimationFrame(raf);
            const q = v.getVideoPlaybackQuality();
            r.frames = q.totalVideoFrames;
            r.totalDropped = q.droppedVideoFrames;
            r.size = [v.videoWidth, v.videoHeight];
            r.start = v.played.length === 1 ? v.played.start(0) : null;
            r.end = v.currentTime;
            r.playedMs = elapsed() - r.playingMs;
        }, {capture:true, once:true});
        window.report = () => ({...r, released: !v.isConnected && v.paused && !v.hasAttribute('src') &&
            v.readyState === v.HAVE_NOTHING && !document.querySelector('rhine-dew-splash')});
    }''', [movie.stem, movie.stat().st_size])
    sha = hashlib.sha256()
    with movie.open('rb') as source:
        while block := source.read(384 * 1024):
            sha.update(block)
            count = page.evaluate('data => film.chunk(data)', b64encode(block).decode('ascii'))
            check(count == source.tell(), f'Expected {source.tell()} bytes, received {count}')
    check(sha.hexdigest() == digest, 'Wrong language, cut or movie bytes')
    check(page.evaluate('film.play()'), 'Renderer rejected the complete movie')
    page.wait_for_function('!film.status().active', polling=100, timeout=40000)
    status = page.evaluate('film.status()')
    r = page.evaluate('report()')
    print(label, r, flush=True)
    check(not errors, f'Page errors: {errors}')
    check(status['phase'] == 'done' and status['reason'] == 'ended' and status['decoded']
          and r['released'], f'Abnormal completion or unreleased video: {status}')
    check(r.get('start') == 0 and r['events'] == ['play', 'playing'], 'Interrupted playback or nonzero start')
    check('dialError' not in r, r.get('dialError'))
    check(r['dialFrames'] >= 3 and r['maxRafGapMs'] > 0 and r['maxArcStepPct'] > 0
          and r['maxReadoutStepPct'] > 0, 'Incomplete progress frame measurements')
    # The integer label floors the arc percentage. Allow only numeric roundoff in the angle.
    check(0 <= r['maxReadoutErrorPct'] < 1 and 0 <= r['maxPointErrorDeg'] <= 1e-6,
          f"Dial out of sync: {r['maxReadoutErrorPct']} percentage points, {r['maxPointErrorDeg']} degrees")
    check('firstMoveMs' in r and 'midMs' in r and 'fullMs' in r
          and 0 <= r['firstRafMs'] <= r['firstMoveMs'] < r['midMs'] < r['fullMs']
          and 2700 <= r['fullMs'] <= 3200 and 2900 <= r['playMs'] <= r['playingMs'] <= 3500
          and r['playMs'] - r['fullMs'] >= 150, 'Unexpected progress circle or hold timing')
    check(r['size'] == [1920, 1080] and r.get('frames') == expected, f'Expected 1080p and {expected} frames')
    check(abs(r['end'] - expected / 30) < .1 and abs(r['playedMs'] - r['end'] * 1000) < 350,
          'Unexpected media duration or playback delay')
    check('firstAt' in r and 1 <= r['firstAt'] < 1.15, 'Missing or late first-second sample')
    for key in ('firstSecondDropped', 'totalDropped'):
        check(type(r.get(key)) is int and r[key] == 0, f'Expected zero {key}, got {r.get(key)!r}')


def main():
    effects = sys.argv[2:] == ['--effects']
    if (len(sys.argv) != 2 and not effects) or not sys.argv[1].strip() or sys.argv[1].startswith(('\\', '//')):
        raise SystemExit('Usage: agy-opening-cold.py <local-built-plugin> [--effects]')
    root = Path(sys.argv[1]).resolve(strict=True)
    renderer = root / 'renderer.js'
    check(renderer.resolve(strict=True) == renderer and
          renderer.read_bytes() == (AGY / 'plugin' / 'renderer.js').read_bytes(),
          'Rebuild the local package with this revision of renderer.js')
    assets = json.loads((AGY / 'local-assets.sha256.json').read_text(encoding='utf8'))
    if effects:
        from runpy import run_path
        pins = run_path(str(AGY / 'release' / 'build.py'))['PINS']
        assets = {'media/'+key: pins[key] for key in ('short.mp4', 'full.mp4')}
    failures = []
    with sync_playwright() as pw:
        for voice in (('fx',) if effects else ('ja', 'zh', 'en')):
            for cut, frames in (('short', 180), ('full', 420)):
                label = f'{voice}/{cut}'
                movie = root / 'media' / ('' if voice in ('ja', 'fx') else voice) / f'{cut}.mp4'
                try:
                    check(movie.resolve(strict=True) == movie and movie.is_file(), 'Invalid movie path')
                    digest = assets[movie.relative_to(root).as_posix()]
                    with pw.chromium.launch(channel='msedge', headless=True,
                            args=['--mute-audio', '--disable-background-networking']) as browser:
                        with browser.new_context(offline=True, service_workers='block',
                                viewport={'width': 1440, 'height': 900}, reduced_motion='no-preference') as context:
                            context.route('http*://**', lambda route: route.abort())
                            measure(context.new_page(), renderer, movie, label, frames, digest)
                except Exception as error:
                    failures.append(f'{label}: {error}')
    if failures:
        raise SystemExit('\n'.join(failures))
    print('PASS agy-opening-cold.py')


if __name__ == '__main__':
    main()
