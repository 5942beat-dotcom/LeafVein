(() => {
  'use strict';
  const miss = { matched: false, painted: false };
  // Only consult the parsed media type. The data URL also contains private
  // window-control links and must never be read, copied or logged.
  if (location.protocol !== 'data:' || document.contentType !== 'text/html' ||
      document.characterSet.toUpperCase() !== 'UTF-8') return miss;

  function paint() {
    const logo = document.querySelector('body > svg.logo[viewBox="0 0 180 180"]');
    if (!logo || getComputedStyle(logo).animationName !== 'logo-pulse') return miss;
    const id = 'rhinelab-dew-loading';
    if (document.getElementById(id)) return { matched: true, painted: true };

    function svg(tag, attrs, label) {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      if (label) node.textContent = label;
      return node;
    }
    const dial = svg('svg', {
      id, viewBox: '0 0 220 220', role: 'img', 'aria-label': 'Rhine Lab · Ecological Section',
      fill: 'none', 'pointer-events': 'none'
    });
    const track = svg('g', { stroke: 'currentColor', 'stroke-width': '.7', opacity: '.26' });
    track.append(svg('circle', { cx: 110, cy: 110, r: 96 }));
    for (let i = 0; i < 60; i++) {
      track.append(svg('path', {
        d: i % 5 === 0 ? 'M110 1v6' : 'M110 4v3',
        transform: 'rotate(' + i * 6 + ' 110 110)', opacity: i % 5 === 0 ? 1 : .65
      }));
    }
    const sweep = svg('g', { class: 'dew-sweep' });
    sweep.append(
      svg('circle', { cx: 110, cy: 110, r: 96, stroke: 'currentColor',
        'stroke-dasharray': '158 446', 'stroke-width': '1.55', transform: 'rotate(-94 110 110)' }),
      svg('circle', { cx: 206, cy: 110, r: 2.65, fill: 'currentColor', transform: 'rotate(.3 110 110)' })
    );
    // LBEILC/RhineLabUI, src/brand.ts. Copyright (c) 2026 LBEILC. MIT.
    const mark = svg('svg', { x: 67, y: 71, width: 86, height: 40.23,
      viewBox: '0 0 310 145', stroke: 'currentColor' });
    mark.append(
      svg('path', { d: 'M156 75C127 48 103 15 70 15C37 15 15 39 15 70S38 128 70 128C103 128 127 96 176 52M155 75C182 99 208 128 240 128C273 128 295 105 295 73S273 15 240 15C221 15 207 23 192 38', 'stroke-width': 26 }),
      svg('path', { d: 'M44 70h50M69 45v50M219 70h44', 'stroke-width': 15 })
    );
    const label = svg('g', { 'font-family': 'Segoe UI, Arial, sans-serif', 'text-anchor': 'middle', fill: 'currentColor' });
    label.append(
      svg('text', { x: 111.4, y: 133, 'font-size': 12, 'font-weight': 650, 'letter-spacing': 2.8 }, 'RHINE LAB'),
      svg('text', { x: 110.3, y: 150, 'font-size': 8.6, 'font-weight': 500,
        'letter-spacing': .6, opacity: '.73' }, 'ECOLOGICAL SECTION')
    );
    dial.append(track, sweep, mark, label);
    const css = document.createElement('style');
    css.id = 'rhinelab-dew-loading-css';
    css.textContent = `
      body:has(> #rhinelab-dew-loading) {
        background: linear-gradient(148deg,#fbfaf7,#eeece4);
        color: #181b16;
      }
      #rhinelab-dew-loading {
        position: fixed; top: 50%; left: 50%; transform: translate(-50%,-50%);
        width: max(0px,min(clamp(164px,29vmin,232px),100vh - 96px,100vw - 28px));
        height: auto; pointer-events: none; user-select: none;
      }
      #rhinelab-dew-loading + svg.logo { display: none; }
      body:has(> #rhinelab-dew-loading) > .window-controls a:not(:hover) { color: #181b16; }
      body:has(> #rhinelab-dew-loading) > .window-controls a:not(.close):hover {
        color: #181b16; background: #181b161b;
      }
      #rhinelab-dew-loading .dew-sweep {
        transform-origin: 110px 110px;
        animation: rhinelab-dew-orbit 3.2s linear infinite;
      }
      @keyframes rhinelab-dew-orbit { to { transform: rotate(1turn); } }
      @media (prefers-reduced-motion: reduce) {
        #rhinelab-dew-loading .dew-sweep { animation: none; }
      }
    `;
    document.head.append(css);
    logo.before(dial);
    return { matched: true, painted: true };
  }

  // The loader can finish parsing before its SVG or animation class exists.
  // Wait for that exact native mark. Never style an unmatched document.
  const watch = Symbol.for('rhine.dew.loading.v1');
  globalThis[watch]?.();
  const result = paint();
  if (result.matched) return result;
  return new Promise(resolve => {
    const observer = new MutationObserver(check);
    const timer = setTimeout(cancel, 1200);
    function finish(value) {
      clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener('pagehide', cancel);
      window.removeEventListener('load', check, true);
      if (globalThis[watch] === cancel) delete globalThis[watch];
      resolve(value);
    }
    function cancel() { finish(miss); }
    function check() {
      if (globalThis[watch] !== cancel) return;
      const value = paint();
      if (value.matched) finish(value);
    }
    globalThis[watch] = cancel;
    observer.observe(document, {childList:true, subtree:true, attributes:true,
      attributeFilter:['class','viewBox','style']});
    window.addEventListener('load', check, true);
    window.addEventListener('pagehide', cancel, {once:true});
  });
})()
