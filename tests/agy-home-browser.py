# SPDX-License-Identifier: MIT
from playwright.sync_api import expect


def run(page, root):
    source = (root / 'agy' / 'home-greeting.js').read_text(encoding='utf-8')
    page.set_content(
        '<main data-main-content-body><h1 data-testid="home-greeting">'
        '<svg><title>Hello, Icon!</title></svg><span>Welcome back!</span>'
        '</h1></main>'
    )
    ctrl = page.evaluate_handle("""async source => {
        const { createHomeGreeting } = await import('data:text/javascript,' + encodeURIComponent(source));
        const ctrl = createHomeGreeting({ now: () => new Date(2026, 0, 1, 9) });
        ctrl.sync();
        return ctrl;
    }""", source)
    greeting = page.locator('[data-testid="home-greeting"]')

    def check(who):
        expect(greeting).to_have_attribute('data-lv-agy-line', who + '，早安。今天想先从哪一项开始？')

    try:
        check('Doctor')
        greeting.locator('span').evaluate("""span => {
            setTimeout(() => { span.firstChild.data = 'Welcome back, Drew Smith!'; }, 0);
        }""")
        check('Dr. Drew Smith')
        for text, who in [('田中さん、おかえりなさい。', 'Dr. 田中'), ('Welcome back!', 'Doctor')]:
            greeting.evaluate("""(old, [ctrl, text]) => {
                const next = document.createElement('h1');
                next.dataset.testid = 'home-greeting';
                next.textContent = text;
                old.replaceWith(next);
                ctrl.sync();
            }""", [ctrl, text])
            check(who)
    finally:
        ctrl.evaluate('ctrl => ctrl.dispose()')
        ctrl.dispose()
