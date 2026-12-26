"""Exercise appearance synchronization offline with an in-memory host.

python tests/appearance_sync.py [package-directory]
"""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

from appearance import PAGE
from appearance_menu import assert_tone
import navigation as nav


MOCK_HOST = """initial => {
    const host = window.mockTone = {tone:initial, opens:0, reads:0, writes:[]};
    window.mockToneService = {
        async read() {
            host.reads++;
            if (arguments.length !== 0) throw Error('read() takes no arguments');
            return host.tone;
        },
        async write(tone) {
            if (arguments.length !== 1 || !['system','light','dark'].includes(tone))
                throw Error('write(tone) requires one appearance value');
            if (window.rejectWrite) throw Error('write refused');
            if (window.delayWrite) await new Promise(resolve=>{window.releaseWrite=resolve});
            host.writes.push(tone);
            host.tone = tone;
            return tone;
        }
    };
}"""


def mock_payload(payload):
    declaration = 'async function leafCodexAppearanceService()'
    count = payload.count(declaration)
    if count != 1:
        raise AssertionError(f'Expected one appearance service declaration, found {count}')
    return payload.replace(declaration, '''async function leafCodexAppearanceService() {
        window.mockTone.opens++;
        return window.mockToneService;
    }
    async function unusedLeafCodexAppearanceService()''', 1)


def install(page, fixture, payload, original):
    page.add_init_script(script=f'({MOCK_HOST})({json.dumps(original)})')
    nav.install(page, fixture, payload)
    page.locator('#lv-trigger').click()
    if page.locator('#lv-tab-appearance').count():
        page.locator('#lv-tab-appearance').click()
    sync = page.locator('#lv-sync-appearance')
    status = page.locator('#lv-sync-status')
    assert sync.get_attribute('type') == 'checkbox'
    assert not sync.is_checked()
    assert status.count() == 1
    assert page.locator('#lv-tone-light').get_attribute('aria-pressed') == 'true'
    untouched = {'tone': original, 'opens': 0, 'reads': 0, 'writes': []}
    assert page.evaluate('window.mockTone') == untouched
    return sync, status


def exercise(page, fixture, payload, original, finish):
    sync, status = install(page, fixture, payload, original)
    untouched = page.evaluate('window.mockTone')

    def select(tone):
        page.locator('#lv-tone-' + tone).click()
        assert_tone(page, tone)

    expected = []

    def expect_write(tone):
        expected.append(tone)
        page.wait_for_function('''([count,tone]) => {
            const host = window.mockTone;
            return host.writes.length >= count && host.tone === tone;
        }''', arg=[len(expected), tone])
        host = page.evaluate('window.mockTone')
        assert host['reads'] > 0 and host['writes'] == expected, (host, status.text_content())

    # End on a different tone so restoration always requires a host write.
    first, second = ('light', 'dark') if original == 'dark' else ('dark', 'light')
    select(first)
    assert not sync.is_checked()
    assert page.evaluate('window.mockTone') == untouched
    sync.check()
    expect_write(first)
    for tone in (second, first):
        select(tone)
        expect_write(tone)

    if finish == 'off':
        sync.uncheck()
        expect_write(original)
        assert not sync.is_checked()
        assert_tone(page, first)
        restored = page.evaluate('window.mockTone')
        select(second)
        assert page.evaluate('window.mockTone') == restored
    else:
        follow = page.locator('#lv-tone-follow')
        follow.click()
        expect_write(original)
        assert follow.get_attribute('aria-pressed') == 'true'
        assert not sync.is_checked()
        assert_tone(page, 'dark' if original == 'dark' else 'light')


def solar_and_recovery(page, fixture, payload):
    page.clock.set_fixed_time('2026-12-24T05:00:00+08:00')
    sync, status = install(page, fixture, payload, 'system')
    page.locator('#lv-tone-solar').click()
    page.locator('#lv-city').fill('福州市')
    page.locator('#lv-city').press('Enter')
    assert_tone(page, 'dark')
    sync.check()

    def settled(writes):
        page.wait_for_function("""expected=>{
            const u=document.querySelector('#leafvein-layout').shadowRoot;
            return !u.getElementById('lv-sync-appearance').disabled &&
                window.mockTone.writes.length >= expected;
        }""", arg=len(writes))
        assert page.evaluate('window.mockTone.writes') == writes

    settled(['dark'])
    for hour, expected in [(12, ['dark', 'light']), (13, ['dark', 'light']), (20, ['dark', 'light', 'dark'])]:
        page.clock.set_fixed_time(f'2026-12-24T{hour}:00:00+08:00')
        page.evaluate("window.dispatchEvent(new Event('pageshow'))")
        assert_tone(page, expected[-1])
        settled(expected)
    page.evaluate('window.rejectWrite=true')
    sync.click()
    retry = page.locator('#lv-sync-retry')
    retry.wait_for(state='visible')
    assert sync.is_checked() and '跟随系统' in status.inner_text()
    page.evaluate('window.rejectWrite=false')
    retry.click()
    settled(['dark', 'light', 'dark', 'system'])
    assert not sync.is_checked()

    # A user who explicitly changes the host retains the new preference.
    sync.check()
    settled(['dark', 'light', 'dark', 'system', 'dark'])
    page.evaluate("window.mockTone.tone='light'")
    sync.uncheck()
    settled(['dark', 'light', 'dark', 'system', 'dark'])
    assert page.evaluate('window.mockTone.tone') == 'light'
    assert not sync.is_checked()

    # Revoke while a write is in flight. A subsequent local selection must
    # not silently re-enable synchronization before the write settles.
    sync.check()
    settled(['dark', 'light', 'dark', 'system', 'dark', 'dark'])
    page.evaluate("window.delayWrite=true")
    page.locator('#lv-tone-light').click()
    page.wait_for_function('!!window.releaseWrite')
    page.locator('#lv-tone-follow').click()
    page.locator('#lv-tone-dark').click()
    page.evaluate('window.delayWrite=false;window.releaseWrite()')
    settled(['dark', 'light', 'dark', 'system', 'dark', 'dark', 'light'])
    assert not sync.is_checked()
    assert_tone(page, 'dark')


if __name__ == '__main__':
    base = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[1]
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        fixture = Path(temp) / 'appearance-sync.html'
        fixture.write_text(PAGE, encoding='utf8')
        payload = mock_payload(nav.load(base, Path(temp)))
        browser = pw.chromium.launch()
        for original in ('system', 'light', 'dark'):
            for finish in (('off', 'follow', 'solar') if original == 'system' else ('off', 'follow')):
                page = browser.new_page(viewport={'width': 1920, 'height': 1032},
                                        color_scheme='dark' if original == 'dark' else 'light',
                                        timezone_id='Asia/Shanghai', reduced_motion='reduce')
                page.context.set_offline(True)
                page.set_default_timeout(4500)
                errors = []
                page.on('pageerror', lambda e: errors.append(str(e)[:200]))
                page.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
                try:
                    if finish == 'solar':
                        solar_and_recovery(page, fixture, payload)
                    else:
                        exercise(page, fixture, payload, original, finish)
                    assert not errors, errors
                finally:
                    page.context.close()
                print('PASS', original, finish)
        browser.close()
