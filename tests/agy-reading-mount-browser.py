def run(page, root):
    agy = root / 'agy'
    page.evaluate("""async ([source, cssText]) => {
        const {createReadingSurface} = await import('data:text/javascript,' + encodeURIComponent(source));
        const frame = document.body.appendChild(document.createElement('iframe'));
        try {
            const doc = frame.contentDocument;
            doc.body.style.font = '20px serif';
            const surface = createReadingSurface({doc, cssText});
            const computed = node => doc.defaultView.getComputedStyle(node);

            function checkFonts(node, stage) {
                const data = node.dataset;
                if (data.lvAgyBodyFont !== 'wenkai' || data.lvAgyCodeFont !== 'jetbrains' ||
                    data.lvAgyFontScale !== 'true' || node.style.getPropertyValue('--lv-agy-font-scale') !== '120%')
                    throw new Error(stage + ' font settings missing');
                if (node === doc.documentElement) return;
                const body = computed(node.querySelector('span'));
                const code = computed(node.querySelector('code'));
                if (!body.fontFamily.includes('LXGW WenKai') || !code.fontFamily.includes('JetBrains Mono') ||
                    body.fontSize !== '24px' || code.fontSize !== '24px')
                    throw new Error(stage + ' computed fonts incorrect');
            }

            function checkClean(node, stage) {
                if (node.hasAttribute('style') || node.getAttributeNames().some(name => name.startsWith('data-lv-agy-')))
                    throw new Error(stage + ' retained reading settings');
            }

            surface.apply({bodyFont: 'wenkai', codeFont: 'jetbrains', fontScale: 120});
            checkFonts(doc.documentElement, 'fallback');

            const first = doc.createElement('main');
            first.setAttribute('data-main-content-body', '');
            first.innerHTML = '<span>正文</span><code>sample</code>';
            const second = first.cloneNode(true);
            doc.body.append(first);
            surface.sync();
            checkClean(doc.documentElement, 'fallback');
            checkFonts(first, 'mounted pane');

            first.replaceWith(second);
            surface.sync();
            checkClean(first, 'detached pane');
            checkFonts(second, 'replacement pane');

            surface.dispose();
            checkClean(second, 'disposed pane');
            if (doc.getElementById('lv-agy-reading-surface') || computed(second).fontSize !== '20px')
                throw new Error('dispose did not restore host styles');
        } finally {
            frame.remove();
        }
    }""", [(agy / 'reading-surface.js').read_text(encoding='utf-8'),
           (agy / 'reading-surface.css').read_text(encoding='utf-8')])
