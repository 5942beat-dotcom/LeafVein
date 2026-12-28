# SPDX-License-Identifier: MIT
"""Exercise the AGY opening renderer offline, without a movie or decoder."""
from pathlib import Path

from playwright.sync_api import sync_playwright


WORKSPACE = 'http://127.0.0.1:43123/'
FRAME = 16
HOLD = 180


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def read_dial(page):
    label, length, dash, offset = page.evaluate('probe.dial()')
    check(length > 0 and dash == length,
          f'Progress stroke must cover the entire circle: length={length}, dash={dash}')
    value = int(label[:-1])
    painted = 100 * (length - offset) / length
    check(label == f'{value}%' and 0 <= offset <= length
          and abs(painted - value) < 1 and (value == 100) == (offset == 0),
          f'Dial and percentage disagree: {painted:.3f}% vs {label}')
    return value, painted


def progress(page):
    return read_dial(page)[0]


def begin(page, automatic=True):
    page.evaluate('''automatic => {
        const film = globalThis[Symbol.for('rhine.dew.v1')];
        if (!film.begin('short', true, 100, {automatic}))
            throw new Error('Opening begin rejected: ' + JSON.stringify(film.status()));
        const root = document.querySelector('rhine-dew-splash').shadowRoot;
        const video = root.querySelector('video');
        const arc = root.querySelector('.ring circle[pathLength]');
        const percent = root.querySelector('.percent');
        const caption = root.querySelector('.readout span');
        const labelX = caption.getBoundingClientRect().left;
        const plays = [];
        const marker = root.querySelector('.ring circle[pathLength] + circle');
        let frame;

        // Shadow the source before the renderer can start native media loading.
        Object.defineProperties(video, {
            src: {value: '', writable: true},
            readyState: {value: 0, writable: true},
            paused: {get: () => plays.length === 0},
            currentTime: {get: () => plays.length ? (performance.now() - plays[0]) / 1000 : 0},
            videoWidth: {get: () => video.readyState ? 1920 : 0},
            videoHeight: {get: () => video.readyState ? 1080 : 0}
        });
        video.load = () => {};
        video.requestVideoFrameCallback = callback => { frame = callback; return 1; };
        video.cancelVideoFrameCallback = () => { frame = null; };
        video.play = async () => {
            plays.push(performance.now());
            video.dispatchEvent(new Event('playing'));
            requestAnimationFrame(now => frame?.(now, {
                presentedFrames: 1, mediaTime: video.currentTime
            }));
        };
        window.probe = {
            film, video, plays,
            dial() {
                if (caption.textContent !== '正在载入《晨露》') throw Error('Opening label changed');
                if (Math.abs(caption.getBoundingClientRect().left - labelX) > .01)
                    throw Error('Opening label moved as digit count changed');
                const style = getComputedStyle(arc);
                return [percent.textContent, Number(arc.getAttribute('pathLength')),
                        parseFloat(style.strokeDasharray), parseFloat(style.strokeDashoffset)];
            },
            dotAngle() {
                const ring = arc.getBoundingClientRect();
                const box = marker.getBoundingClientRect();
                const x = (box.left + box.right - ring.left - ring.right) / 2;
                const y = (box.top + box.bottom - ring.top - ring.bottom) / 2;
                if (!box.width || !ring.width || Math.abs(Math.hypot(x,y) - ring.width/2) > ring.width*.01)
                    throw new Error('Missing progress dot on the circle');
                return Math.atan2(y, x) * 50 / Math.PI;
            },
            ready(level = HTMLMediaElement.HAVE_ENOUGH_DATA) {
                const now = performance.now();
                video.readyState = level;
                const events = ['loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough'];
                for (const type of events.slice(0, level))
                    video.dispatchEvent(new Event(type));
                return now;
            }
        };
    }''', automatic)
    check(progress(page) == 0, 'Opening must start with an empty circle')


def receive(page, sent, end):
    count = page.evaluate("size => probe.film.chunk(btoa('x'.repeat(size)))", end - sent)
    check(count == end, f'Expected {end} received bytes, got {count}')
    return count


def load(page, automatic=True, fast=False):
    begin(page, automatic)
    sent = 0
    for end in ((100,) if fast else (25, 50, 75, 90, 100)):
        sent = receive(page, sent, end)
        if end < 100:
            # Deliver data more slowly than the dial so bytes are the limiting factor.
            page.clock.run_for(800)
            value = progress(page)
            check(value == end, f'{end}/100 bytes displayed as {value}%')
        elif not fast:
            check(90 <= progress(page) < 100, 'Final chunk completed the dial before readiness')
    attach(page)


def attach(page):
    check(page.evaluate('probe.film.play()'), 'Renderer rejected the complete byte buffer')
    check(page.evaluate('probe.film.status().phase === "buffering"'),
          'The complete buffer still reports an interrupted transfer')
    check(page.evaluate("probe.video.src.startsWith('blob:')"), 'Media source was not attached')


def check_long_frame(page, first_chunk, pauses=(213,)):
    begin(page)
    start, angle = page.evaluate('[performance.now(), probe.dotAngle()]')
    previous_value = previous_arc = dot = 0
    elapsed = received = 0
    full = None
    plays = []
    # Three integer clock steps span exactly three 60 Hz frames. Jumping the
    # clock fires each due callback at most once, including across the stall.
    cadence = (17, 16, 17)
    for step in cadence * 6 + pauses + cadence * 52:
        if not received or (received < 100 and elapsed >= 800):
            if received:
                check(previous_value == received,
                      f'Dial did not settle at {received}/100 bytes before resuming')
            received = receive(page, received, first_chunk if not received else 100)
            if received == 100:
                attach(page)
                page.evaluate('probe.ready()')

        page.clock.fast_forward(step)
        elapsed += step
        plays = page.evaluate('probe.plays')
        if plays:
            break
        value, arc = read_dial(page)
        next_angle = page.evaluate('probe.dotAngle()')
        # Unwrap the measured marker angle independently of the stroke offset.
        dot_step = (next_angle - angle + 50) % 100 - 50
        dot += dot_step
        arc_step = arc - previous_arc
        sample = (f'{elapsed} ms, {received}/100 bytes, label={value}%, '
                  f'arc={arc:.3f}% ({arc_step:+.3f}), dot={dot:.3f}% ({dot_step:+.3f})')
        check(-.001 <= arc_step <= 1.001 and -.01 <= dot_step <= 1.01,
              f'Progress jumped or reversed at {sample}')
        check(0 <= value - previous_value <= 1 and abs(dot - arc) <= .05
              and -.001 <= arc - value < 1 and abs(dot - value) < 1.05,
              f'Progress indicators diverged at {sample}')
        check(value <= received and arc <= received + .001 and dot <= received + .01,
              f'Progress exceeded received data at {sample}')
        if elapsed == 300:
            check(abs(arc - elapsed / 28) <= 1.25, f'Unexpected pace before stall at {sample}')
        if elapsed == 513:
            check(arc < elapsed / 28 - 4, f'Long frame skipped the gradual catch-up at {sample}')
        if elapsed == 2713:
            check(94 <= arc < 100, f'Dial failed to catch up before completion at {sample}')
        if value == 100 and full is None:
            full = elapsed
        previous_value, previous_arc, angle = value, arc, next_angle

    check(full is not None and 2800 <= full <= 2860,
          f'Unexpected lap duration after long frame: {full} ms, first chunk={first_chunk}')
    check(len(plays) == 1 and 2980 <= plays[0] - start <= 3040
          and HOLD <= plays[0] - start - full <= HOLD + 2 * FRAME,
          f'Unexpected hold after long frame: start={start}, full={full}, plays={plays}')
    check(page.evaluate('probe.film.stop()'), 'Could not stop the long-frame opening')


def check_irregular_cadence(page):
    """A throttled tab alternating slow and fast frames still needs to finish."""
    load(page, fast=True)
    page.evaluate('probe.ready()')
    page.clock.fast_forward(16)
    page.clock.fast_forward(213)
    check(progress(page) <= 1, 'First delayed frame skipped the beginning')
    for step in (16, 240) * 20:
        page.clock.fast_forward(step)
        if page.evaluate('probe.plays'):
            break
    check(len(page.evaluate('probe.plays')) == 1 and progress(page) == 100,
          'Irregular frames starved a ready opening')
    page.evaluate('probe.film.stop()')


def wait_for_full(page):
    page.evaluate('probe.ready()')
    for _ in range(64):
        if progress(page) == 100:
            check(not page.evaluate('probe.plays'), 'Playback began before the full-circle hold')
            return page.evaluate('performance.now()')
        page.clock.run_for(FRAME)
    raise AssertionError('Dial did not reach 100% after media readiness')


def reveal_frame(page, color='magenta', hide=None):
    check(page.locator('audio, video').evaluate_all(
        'media => media.length === 1 && media[0] === probe.video'),
        'Opening must keep only its original player')
    # Compare rendered frames at a frozen clock without a movie or an image library.
    style = f'video {{ background: {color} !important }}'
    if hide:
        style += f'{hide} {{ visibility: hidden !important }}'
    return page.screenshot(style=style)


def run(page, root):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route(WORKSPACE, lambda route: route.fulfill(
        content_type='text/html', body='<!doctype html><main data-main-content-body>Workspace</main>'))
    page.goto(WORKSPACE)
    page.emulate_media(reduced_motion='no-preference')
    # Advance timers, performance.now() and animation frames together.
    page.clock.install(time='2025-01-01T00:00:00Z')
    page.clock.pause_at('2025-01-01T00:01:00Z')
    page.add_script_tag(path=root / 'agy' / 'plugin' / 'renderer.js')

    # A loading or playing film must not edit or submit the underlying draft.
    page.evaluate("""() => {
        const draft=document.createElement('textarea')
        draft.id='pending';draft.value='draft'
        document.body.append(draft);draft.focus()
        window.leaked=[]
        draft.onkeydown=e=>leaked.push(e.key)
    }""")
    begin(page)
    page.keyboard.press('x')
    page.keyboard.press('Enter')
    page.evaluate("document.getElementById('pending').focus()")
    page.keyboard.press('Control+Enter')
    page.keyboard.press('Tab')
    check(page.evaluate("document.activeElement.shadowRoot?.activeElement?.tagName==='BUTTON'"),'Missing keyboard controls')
    page.keyboard.press('Escape')
    check(page.evaluate("!leaked.length && document.activeElement.id==='pending' && document.activeElement.value==='draft'"),
          'Opening moved, submitted or failed to return to the draft')
    page.evaluate("document.getElementById('pending').remove()")

    # 28 ms minus one representable step. 100 minus the time fraction
    # rounds to exactly 99 in the SVG. The label must show the painted 1%.
    page.evaluate("""() => {
        window.oldRaf = requestAnimationFrame;
        window.requestAnimationFrame = fn => { window.nextDial = fn; return 0 };
    }""")
    try:
        begin(page)
        receive(page, 0, 16)
        page.evaluate('() => {nextDial(0);nextDial(8);nextDial(27.999999999999996)}')
        check(page.evaluate('probe.dial()[0]') == '1%', 'Integer SVG arc still labelled 0%')
        read_dial(page)
    finally:
        page.evaluate('() => {window.requestAnimationFrame=oldRaf;probe.film.stop()}')

    load(page, fast=True)
    ready = page.evaluate('probe.ready()')
    page.clock.run_for(2700)
    check(94 <= progress(page) < 100 and not page.evaluate('probe.plays'),
          'A fast transfer skipped the paced lap')
    page.clock.run_for(400)
    plays = page.evaluate('probe.plays')
    check(len(plays) == 1 and 2980 <= plays[0] - ready <= 3040,
          f'Unexpected fast transfer start time: {ready}, {plays}')
    # Only an exhausted bucket should read 0% on the opening overlay.
    page.evaluate("() => {globalThis[Symbol.for('rhine.dew.panel.v1')]={currentReading:()=>[.4,0]}}")
    page.clock.run_for(4700)
    check(page.locator('rhine-dew-splash .reading b').all_text_contents()==['<1%', '0%'],
          'Sub-percent quota was lost on the opening overlay')
    page.evaluate("delete globalThis[Symbol.for('rhine.dew.panel.v1')]")
    page.evaluate('probe.film.stop()')

    # Exercise both a ready buffer and a transfer capped during recovery.
    check_long_frame(page, 100)
    check_long_frame(page, 16)
    check_long_frame(page, 100, (168, 168))
    # Recovery can settle near 50 Hz after the first long frame.
    check_long_frame(page, 100, (213,) + (20,) * 15)
    check_irregular_cadence(page)

    # A second window may reduce rendering to one frame per second.
    page.evaluate('''() => {
        window.originalRaf = window.requestAnimationFrame;
        window.requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), 1000);
    }''')
    load(page, fast=True)
    page.evaluate('probe.ready()')
    page.clock.run_for(4100)
    check(progress(page) == 100 and not page.evaluate('probe.plays'),
          'Throttled tab lost the full-circle hold')
    page.clock.run_for(1000)
    check(len(page.evaluate('probe.plays')) == 1, 'Throttled ready tab timed out')
    page.evaluate('() => { probe.film.stop();window.requestAnimationFrame = window.originalRaf; }')

    load(page, fast=True)
    page.evaluate('probe.video.readyState = HTMLMediaElement.HAVE_METADATA')
    page.clock.run_for(7900)
    check(progress(page) == 99, 'Unready video did not wait at 99%')
    page.evaluate('probe.ready(HTMLMediaElement.HAVE_CURRENT_DATA)')
    page.clock.run_for(2 * FRAME)
    check(progress(page) == 100 and not page.evaluate('probe.plays'),
          'A decoded first frame should start the full-circle hold')
    page.clock.run_for(HOLD // 2)
    check(page.evaluate('''() => {
        const state = probe.film.status();
        return !probe.plays.length && probe.video.paused && state.phase === 'buffering'
            && state.time === 0 && state.frames === 0;
    }'''), 'Media advanced during the full-circle hold')
    check(page.evaluate('''() => {
        const root = probe.video.getRootNode();
        const flare = getComputedStyle(root.querySelector('.flare'));
        return getComputedStyle(root.querySelector('.paper')).maskImage === 'none'
            && flare.maskImage !== 'none' && flare.backgroundImage !== 'none';
    }'''), 'Mask and flare were not prepared during the full-circle hold')
    covered = reveal_frame(page, 'lime', '.flare, .seal')
    check(reveal_frame(page) == covered, 'Movie or effect leaked through the full-circle hold')

    for _ in range(10):
        page.clock.run_for(FRAME)
        if page.evaluate('probe.plays.length'):
            break
    check(len(page.evaluate('probe.plays')) == 1, 'A late first frame lost its hold')
    page.clock.run_for(FRAME)
    state = page.evaluate('probe.film.status()')
    check(state['phase'] == 'playing' and 0 < state['time'] < .095,
          f'Expected the short cut to be in its opening lead: {state}')
    check(reveal_frame(page) == covered, 'Movie or flare appeared before the reveal')
    check(page.evaluate("getComputedStyle(probe.video.getRootNode().querySelector('.flare')).maskImage === 'none'"),
          'The warm-up mask survived into playback')

    page.clock.run_for(10 * FRAME)
    opening = reveal_frame(page)
    check(opening != reveal_frame(page, 'lime') and opening != reveal_frame(page, hide='.paper'),
          'The reveal must show both the movie and the remaining paper')
    check(opening != reveal_frame(page, hide='.flare'), 'The reveal has no visible halo')
    check(opening == reveal_frame(page, hide='.seal'), 'End mark leaked through the opening')
    page.clock.run_for(450)
    check(page.locator('.paper').is_hidden() and reveal_frame(page) == reveal_frame(page, hide='.flare'),
          'Paper or halo remained after the reveal')
    check(len(page.evaluate('probe.plays')) == 1, 'The reveal restarted playback')
    page.clock.run_for(4900)
    check(reveal_frame(page) != reveal_frame(page, hide='.seal'), 'Fallback end mark did not appear')
    page.evaluate('probe.film.stop()')

    # If the decoder loses its first frame, require another complete hold.
    load(page, fast=True)
    page.clock.run_for(2900)
    wait_for_full(page)
    page.clock.run_for(HOLD // 2)
    page.evaluate('probe.video.readyState = HTMLMediaElement.HAVE_METADATA')
    page.clock.run_for(HOLD)
    check(progress(page) == 99 and not page.evaluate('probe.plays'), 'Lost frame did not suspend the hold')
    wait_for_full(page)
    page.clock.run_for(HOLD - 2 * FRAME)
    check(not page.evaluate('probe.plays'), 'Earlier partial hold shortened the new one')
    page.clock.run_for(4 * FRAME)
    check(len(page.evaluate('probe.plays')) == 1, 'Ready frame did not resume the opening')
    page.evaluate('probe.film.stop()')

    load(page, fast=True)
    page.clock.run_for(8100)
    check(not page.evaluate('probe.film.status().active') and not page.evaluate('probe.plays'),
          'Undecodable video left an active overlay')

    load(page)
    page.keyboard.press('m')
    page.clock.run_for(500)
    check(not page.evaluate('probe.plays'), 'M started playback while media was loading')
    check(90 <= progress(page) < 100, 'Unready media reached 100% or lost byte progress')
    full = wait_for_full(page)
    page.clock.run_for(HOLD + 4 * FRAME)
    plays = page.evaluate('probe.plays')
    check(len(plays) == 1, f'Expected one playback attempt, got {plays}')
    elapsed = plays[0] - full
    # Sampling can observe completion one frame late. Starting may take another frame.
    check(HOLD - FRAME <= elapsed <= HOLD + 2 * FRAME,
          f'Expected a {HOLD} ms full-circle hold, observed {elapsed} ms')
    status = page.evaluate('probe.film.status()')
    check(status['phase'] == 'playing' and status['time'] > 0,
          f'Media clock did not start: {status}')
    check(page.evaluate('probe.film.stop()'), 'Could not stop the playing opening')

    for during_hold in (False, True):
        load(page)
        if during_hold:
            wait_for_full(page)
            page.clock.run_for(4 * FRAME)
            page.keyboard.press('m')
            page.clock.run_for(2 * FRAME)
            check(not page.evaluate('probe.plays'), 'M started the film during its full-circle hold')
        page.keyboard.press('Escape')
        if not during_hold:
            page.evaluate('probe.ready()')
        page.clock.run_for(500)
        check(not page.evaluate('probe.film.status().active'), 'Escape left the opening active')
        check(not page.evaluate('probe.plays'),
              f'Cancelled opening attempted playback (during_hold={during_hold})')

    page.emulate_media(reduced_motion='reduce')
    load(page, automatic=False)
    ready = page.evaluate('probe.ready()')
    page.clock.run_for(3 * FRAME)
    plays = page.evaluate('probe.plays')
    check(len(plays) == 1 and 0 <= plays[0] - ready <= 2 * FRAME,
          f'Reduced-motion manual preview retained the hold: ready={ready}, plays={plays}')
    check(not errors, f'Unexpected page errors: {errors}')


def main():
    root = Path(__file__).resolve().parents[1]
    with sync_playwright() as pw, pw.chromium.launch(
        channel='msedge', headless=True, args=['--mute-audio', '--disable-background-networking']
    ) as browser:
        with browser.new_context(offline=True, service_workers='block') as context:
            context.route('http*://**', lambda route: route.abort())
            run(context.new_page(), root)
    print('PASS agy-opening-buffer.py')


if __name__ == '__main__':
    main()
