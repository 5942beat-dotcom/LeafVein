# SPDX-License-Identifier: MIT
def run(page, root):
    source = (root / 'agy' / 'canvas-shield.js').read_text(encoding='utf-8')
    page.set_content('''<!doctype html>
        <style>main { height: 240px; background-color: rgb(12, 34, 56); }</style>
        <main data-lv-agy-host="original-host" data-lv-agy-bg="original-bg"></main>
    ''')
    states = page.evaluate('''async source => {
        const {createCanvasShield} = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(source));
        const pane = document.querySelector('main');
        const color = () => getComputedStyle(pane).backgroundColor;
        const shield = createCanvasShield();
        const initial = color();
        shield.update({pane});
        const active = color();
        shield.update({pane, quiet: true});
        const quiet = color();
        shield.update({pane});
        const restarted = color();
        shield.dispose();
        return {initial, active, quiet, restarted, disposed: color(),
            host: pane.getAttribute('data-lv-agy-host'),
            bg: pane.getAttribute('data-lv-agy-bg')};
    }''', source)
    original = 'rgb(12, 34, 56)'
    transparent = 'rgba(0, 0, 0, 0)'
    assert states == {
        'initial': original, 'active': transparent, 'quiet': original,
        'restarted': transparent, 'disposed': original,
        'host': 'original-host', 'bg': 'original-bg',
    }, states
