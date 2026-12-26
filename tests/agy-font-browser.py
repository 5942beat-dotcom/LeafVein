def run(page, root):
    agy = root / 'agy'
    scales = [100, 95, 125, 100]
    page.set_content('''<!doctype html>
        <style>body { font-size: 16px; } main { font-size: 14px; } code { font-family: inherit; }</style>
        <main data-main-content-body><div class="markdown"><code>sample</code></div></main>
    ''')
    sizes = page.evaluate('''async ([source, cssText, scales]) => {
        const { createReadingSurface } = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(source));
        const nodes = document.querySelectorAll('body, main, code');
        const surface = createReadingSurface({ cssText });
        try {
            return scales.map(fontScale => {
                surface.apply({ fontScale });
                return Array.from(nodes, node => parseFloat(getComputedStyle(node).fontSize));
            });
        } finally {
            surface.dispose();
        }
    }''', [
        (agy / 'reading-surface.js').read_text(encoding='utf-8'),
        (agy / 'reading-surface.css').read_text(encoding='utf-8'),
        scales,
    ])
    for scale, (parent, main, code) in zip(scales, sizes):
        expected = 14 * scale / 100
        assert abs(parent - 16) <= 0.05, f'{scale}% parent: {parent}px'
        for name, actual in [('main', main), ('code', code)]:
            assert abs(actual - expected) <= 0.05, f'{scale}% {name}: expected {expected}px, got {actual}px'
