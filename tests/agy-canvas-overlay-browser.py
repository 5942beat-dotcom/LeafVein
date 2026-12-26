# SPDX-License-Identifier: MIT

def run(page, root):
    source = (root / 'agy' / 'canvas-shield.js').read_text(encoding='utf-8')
    page.set_content('''<!doctype html>
        <style>
          main, main * {
            position: absolute; inset: 0; width: 100%; height: 100%;
            box-sizing: border-box; margin: 0; border: 0; padding: 0;
            background: #345 linear-gradient(#456, #567);
          }
          #surface { background: linear-gradient(#123, #234); }
          textarea { background: #789; }
        </style>
        <main id="pane">
          <div id="surface"></div>
          <div id="wrapper">
            <form id="composer"><textarea id="input"></textarea></form>
          </div>
          <section id="overview" data-testid="overview-panel-host"><div id="overviewBody"></div></section>
          <dialog id="native" open><div id="nativeBody"></div></dialog>
          <div id="modal" role="dialog"><div id="modalBody"></div></div>
          <div id="alert" role="alertdialog"></div>
          <div id="ariaModal" aria-modal="true"></div>
        </main>
    ''')
    before, active, restored, disposed, clean = page.evaluate('''async source => {
        const {createCanvasShield} = await import('data:text/javascript,' + encodeURIComponent(source));
        const pane = document.querySelector('main');
        const composer = document.querySelector('form');
        const nodes = [...document.querySelectorAll('main, main *')];
        const hits = document.elementsFromPoint(24, innerHeight / 2);
        for (const node of nodes) {
            if (!hits.includes(node)) throw new Error(`Missing gutter hit for ${node.id}`);
        }
        const snapshot = () => Object.fromEntries(nodes.map(node => {
            const style = getComputedStyle(node);
            return [node.id, [style.backgroundColor, style.backgroundImage]];
        }));
        const shield = createCanvasShield();
        const before = snapshot();
        shield.update({pane, composer});
        const active = snapshot();
        shield.restore();
        const restored = snapshot();
        shield.update({pane, composer});
        shield.dispose();
        const clean = !document.querySelector(
            '#lv-agy-canvas-shield, [data-lv-agy-host], [data-lv-agy-bg], [data-lv-agy-canvas]');
        return [before, active, restored, snapshot(), clean];
    }''', source)
    transparent = ['rgba(0, 0, 0, 0)', 'none']
    assert all(background != transparent for background in before.values())
    expected = before.copy()
    for name in ('pane', 'wrapper', 'surface'):
        expected[name] = transparent
    assert active == expected
    assert restored == before
    assert disposed == before
    assert clean
