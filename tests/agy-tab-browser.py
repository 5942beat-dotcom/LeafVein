def run(page, root):
    agy = root / 'agy'
    page.set_content('<!doctype html><div data-theme="light"></div><div data-theme="dark"></div>')
    page.evaluate("""async ([js, css]) => {
        const {createSettingsTabs} = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(js));
        for (const host of document.querySelectorAll('[data-theme]')) {
            const shadow = host.attachShadow({mode: 'open'});
            shadow.appendChild(document.createElement('style')).textContent = css;
            const container = shadow.appendChild(document.createElement('div'));
            createSettingsTabs({doc: document, container});
        }
    }""", [(agy / f'settings-tabs.{ext}').read_text(encoding='utf-8') for ext in ('js', 'css')])

    failures = []
    backgrounds = set()
    for theme in ('light', 'dark'):
        tabs = page.locator(f'[data-theme="{theme}"]').get_by_role('tab')
        tabs.first.focus()
        for key, index in (('ArrowRight', 1), ('ArrowLeft', 0)):
            page.keyboard.press(key)
            tab = tabs.nth(index)
            state = tab.evaluate("""async tab => {
                await Promise.all(tab.getAnimations().map(animation => animation.finished));
                const s = getComputedStyle(tab);
                return {
                    focused: tab.getRootNode().activeElement === tab && tab.matches(':focus-visible'),
                    selected: tab.getAttribute('aria-selected') === 'true',
                    style: s.outlineStyle, width: parseFloat(s.outlineWidth),
                    color: s.outlineColor, background: s.backgroundColor
                };
            }""")
            backgrounds.add(state['background'])
            if not (tab.is_visible() and state['focused'] and state['selected']
                    and state['style'] not in ('none', 'hidden') and state['width'] > 0
                    and state['color'] not in ('transparent', state['background'])
                    and not state['color'].endswith(', 0)')):
                failures.append((theme, key, state))
    assert not failures, failures
    assert len(backgrounds) == 2, backgrounds
