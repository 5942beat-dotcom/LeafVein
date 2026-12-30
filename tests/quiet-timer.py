"""Offline Chromium regression for foreground timing and quiet reminders in both editions."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright
from appearance import PAGE


ROOT = Path(__file__).resolve().parents[1]
SHARED = ROOT / 'studio'


def install(page, fixture, trilingual):
    studio = ROOT / 'editions/Trilingual/studio' if trilingual else SHARED
    page.context.set_offline(True)
    page.set_default_timeout(4000)
    page.clock.install(time='2026-12-01T11:59:45Z')
    page.goto(fixture.as_uri())
    page.clock.pause_at('2026-12-01T12:00:00Z')

    def read(path):
        return path.read_text(encoding='utf-8')

    # Load the actual desktop controls and clock without a packaged voice library.
    modules = [SHARED / 'layout-model.js', SHARED / 'layout-ui.js']
    modules += [studio / name for name in ('leaf-usage.js', 'layout.js', 'movie.js',
                                           'settings.js', 'whispers.js')]
    clips = [dict(name=name, first=name, mp3='AA==') for name in ('散步', '喝水')]
    pack = dict(enabled=False, voiced=trilingual)
    languages = {'ja': '日配', 'zh': '中配', 'en': '英配'} if trilingual else None
    if trilingual:
        modules.append(studio / 'quiet-hours-ui.js')
        pack['languages'] = {language: clips for language in languages}
    else:
        pack['clips'] = clips
        # An existing voice-edition preference must not silence the effects edition.
        page.evaluate("""localStorage.setItem('leafvein.quiet-hours.v1',
            JSON.stringify({enabled:true,startMinute:720,endMinute:840}))""")
    source = '\n'.join(read(path) for path in modules)
    if trilingual:
        source += '\n' + read(studio / 'break-schedule.js').replace('export function ', 'function ')
    source = source.replace('null /* VOICE_LANGUAGES */', json.dumps(languages))
    source = source.replace('null /* LEAFVEIN_SPEECH */', json.dumps(pack))
    page.add_script_tag(content=source)
    css = read(SHARED / 'layout.css') + '\n' + read(studio / 'settings.css')
    page.evaluate("""css=>{
        current().dataset.dsPart='main';
        window.playCalls=0;
        window.Audio=class extends Audio{
          constructor(){super()}
          play(){window.playCalls++;return Promise.resolve()}
        };
        window.view=leafWindowLayout({css,desktop:{modes:[],metrics:rhineUsagePanel()}});
        view.mount();
    }""", css)


def exercise(page, fixture, trilingual):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    install(page, fixture, trilingual)
    clock = page.locator('.rl09-clock')
    note = page.locator('.rl09-whisper')
    tick = page.clock.fast_forward

    def ui(name):
        return page.locator('#lv-' + name)

    def click(*names):
        for name in names:
            ui(name).evaluate('el=>el.click()')

    def active(minutes):
        for _ in range(minutes):
            page.mouse.click(770, 170)
            tick(60000)

    def check(total, status, remaining='', paused=False):
        actual = clock.locator('span').all_text_contents()
        assert actual == ['前台累计', total, status, remaining], actual
        assert (clock.get_attribute('data-paused') is not None) == paused, actual
        assert not errors, errors

    def hide(hidden):
        page.evaluate("""hidden=>{
            Object.defineProperty(document,'hidden',{value:hidden,configurable:true});
            document.dispatchEvent(new Event('visibilitychange'));
        }""", hidden)

    click('trigger')
    if trilingual:
        click('tab-alerts')
    click('whisper-options', 'show-timer')
    assert not ui('whispers').is_checked()
    if not trilingual:
        assert not ui('quiet-snooze').count()
        click('done')
        active(4)
        check('04:00', '提醒已关')
        click('trigger', 'whispers', 'whisper-30', 'done')
        active(30)
        check('34:00', '下次提醒', '30:00')
        assert note.is_visible() and page.evaluate('playCalls') == 0
        return

    # Timer alone stays active throughout snooze and scheduled quiet hours.
    click('quiet-snooze', 'done')
    active(14)
    check('14:00', '提醒已关')
    active(1)
    click('trigger')
    assert ui('quiet-snooze').text_content() == '延后 15 分'
    click('quiet-options', 'quiet-720-840', 'done')
    active(4)
    check('19:00', '提醒已关')
    assert clock.is_visible() and note.is_hidden()

    # More than three reminder intervals pass before the 14:00 boundary.
    click('trigger', 'whispers', 'whisper-30', 'done')
    active(100)
    check('1:59:00', '免打扰中')
    assert note.is_hidden() and page.evaluate('playCalls') == 0
    active(1)
    check('2:00:00', '下次提醒', '30:00')
    assert note.is_hidden() and page.evaluate('playCalls') == 0

    # Snooze with two minutes left. Expiry resumes that interval without a burst.
    active(28)
    click('trigger', 'quiet-snooze', 'done')
    active(14)
    check('2:42:00', '免打扰中')
    active(1)
    check('2:43:00', '下次提醒', '02:00')
    assert note.is_hidden() and page.evaluate('playCalls') == 0
    active(2)
    check('2:45:00', '下次提醒', '30:00')
    assert note.is_visible() and page.evaluate('playCalls') == 1

    hide(True)
    tick(60000)
    check('2:45:00', '后台暂停', '30:00', True)
    assert note.is_hidden()
    hide(False)
    tick(180000)
    check('2:48:00', '空闲暂停', '27:00', True)
    tick(420000)
    check('2:48:00', '空闲暂停', '30:00', True)

    # A reminder already waiting behind the menu is discarded on snooze.
    active(29)
    click('trigger')
    tick(60000)
    check('3:18:00', '稍后提醒')
    click('quiet-snooze', 'done')
    active(1)
    check('3:19:00', '免打扰中')
    click('trigger', 'quiet-snooze', 'done')
    tick(1000)
    check('3:19:01', '下次提醒', '30:00')
    assert note.is_hidden() and page.evaluate('playCalls') == 1

    click('trigger', 'tab-workspace', 'focus', 'done')
    active(1)
    check('3:19:01', '暂停计时', '30:00', True)
    click('trigger', 'focus', 'done')
    page.clock.run_for(1400)
    check('3:19:02', '下次提醒', '29:59')
    assert not page.evaluate('renderErrors')


if __name__ == '__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        fixture = Path(folder) / 'desktop.html'
        fixture.write_text(PAGE, encoding='utf-8')
        browser = pw.chromium.launch()
        try:
            for trilingual in (True, False):
                page = browser.new_page(viewport=dict(width=2195, height=1187),
                                        timezone_id='UTC', reduced_motion='reduce')
                try:
                    exercise(page, fixture, trilingual)
                    page.evaluate('view.remove()')
                finally:
                    page.close()
        finally:
            browser.close()
    print('PASS foreground timer, snooze, quiet hours, reminder recovery, idle, visibility, focus and effects edition')
