"""Offline checks for host theme changes, tool boundaries and large 4K prints.

python tests/appearance.py [package-directory]
"""
from hashlib import sha256
from pathlib import Path
from shutil import copyfile
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

import navigation as nav


PAGE = nav.SHELL.replace('</style>', """
  :root[data-theme=dark] {
    --app-color-background-surface:#181818;
    --app-color-background-surface-under:#141414;
    --app-color-background-editor-opaque:#282828;
    --app-color-background-application-menu:#1f1f1f;
    --app-color-text-foreground:#dfdfdf;
  }
  .app-shell-left-panel {background:#fafafa}
  .bg-surface,.bg-token-surface {background:#4e4946}
  :root {--color-surface-elevated-secondary:#fdfcfb}
  :root[data-theme=dark] {--color-surface-elevated-secondary:#28292a}
  .bg-surface-elevated-secondary {background:var(--color-surface-elevated-secondary)}
  .composer-surface-chrome {background:#fafafa}
  :root[data-theme=dark] .composer-surface-chrome {background:#282828}
  [class*=ComposerLayoutBody] {border-radius:24px}
  .semantic {color:#40c977}
</style>""")


def theme(page, tone):
    page.evaluate('tone=>document.documentElement.dataset.theme=tone', tone)
    page.wait_for_function('tone=>document.documentElement.dataset.dreamShell===tone', arg=tone)
    page.wait_for_function("""tone=>document.querySelector('#leafvein-layout')
        .hasAttribute('data-dark')===(tone==='dark')""", arg=tone, timeout=1700)


def check_composer_menu(page):
    # The same picker can float under body or mount above the composer.
    # Only its scroll child can carry the listbox role. Check the first paint
    # after moving the panel, before any mutation observer can retag the DOM.
    page.evaluate("""() => {
      const fixture=document.createElement('div');
      fixture.id='composer-picker-test';
      // Relative RGB colors may be exposed as color(srgb ...) in Chromium.
      const pen=document.createElement('canvas').getContext('2d');
      fixture.pixel=node=>{
        pen.clearRect(0,0,1,1);
        pen.fillStyle=getComputedStyle(node).backgroundColor;
        pen.fillRect(0,0,1,1);
        return [...pen.getImageData(0,0,1,1).data];
      };
      fixture.style.cssText='position:fixed;left:380px;top:130px;width:400px;z-index:1000';
      fixture.innerHTML='<div id="behind-picker" style="position:absolute;inset:0;background:#d31350"></div>'+
        '<div class="bg-surface-elevated-secondary" id="normal-pane"></div>'+
        '<div id="picker-host" style="position:relative">'+
          '<div class="bg-surface-elevated-secondary" id="add-panel">'+
            '<div data-mention-list-scroll-area style="height:80px;overflow-y:auto">'+
              '<div data-mention-section-id="chatgpt-context"><div class="bg-surface">Add</div>'+
              '<div style="background:#345678">Selected</div>Files</div>'+
              '<div data-mention-section-id="plugins" style="height:90px">Plugins</div>'+
            '</div></div></div>';
      document.body.append(fixture);
    }""")
    panel = page.locator('#add-panel')
    for tone, expected in [('light', [253,252,251,255]), ('dark', [40,41,42,255])]:
        theme(page, tone)
        for mount in ('portal', 'floating', 'direct'):
            for listbox in (False, True):
                colors = panel.evaluate("""(el, [mount,listbox]) => {
                  const host=el.parentNode, fixture=host.parentNode, list=el.firstElementChild;
                  (mount==='portal'?current().querySelector('.lane'):document.body).append(fixture);
                  host.toggleAttribute('data-above-composer-portal',mount==='portal');
                  if (mount==='floating') host.setAttribute('data-composer-overlay-floating-ui','true');
                  else host.removeAttribute('data-composer-overlay-floating-ui');
                  el.classList.toggle('rounded-[var(--radius-suggestion-menu,var(--radius-2xl))]',mount==='direct');
                  if (listbox) list.setAttribute('role','listbox');
                  else list.removeAttribute('role');
                  list.scrollTop=listbox?30:0;
                  return [el, list.firstElementChild.firstElementChild,
                    list.firstElementChild.children[1], document.getElementById('normal-pane')]
                    .map(fixture.pixel);
                }""", [mount, listbox])
                assert colors == [expected, [78,73,70,255], [52,86,120,255], [0,0,0,0]], (tone, mount, listbox, colors)
            # Vary only what is behind the visible list, including its unfilled rows.
            first = panel.screenshot(animations='disabled')
            page.locator('#behind-picker').evaluate("el=>el.style.background='#06ca7f'")
            assert panel.screenshot(animations='disabled') == first, (tone, mount, 'background leaked')
            page.locator('#behind-picker').evaluate("el=>el.style.background='#d31350'")
        # The host can supply a translucent control color or omit the utility
        # class on a floating picker. Fill the outer panel even with no role.
        changed = panel.evaluate("""(el,tone) => {
          el.parentNode.setAttribute('data-composer-overlay-floating-ui','true');
          el.firstElementChild.removeAttribute('role');
          el.style.setProperty('--color-surface-elevated-secondary',
            tone==='light'?'rgb(253 252 251 / 0.25)':'rgb(40 41 42 / 0.25)');
          const color=()=>el.closest('#composer-picker-test').pixel(el);
          const tinted=color(), classes=el.className;
          el.className='';
          const unclassed=color();
          el.className=classes;
          el.style.removeProperty('--color-surface-elevated-secondary');
          return [tinted,unclassed];
        }""",tone)
        assert changed == [expected, expected], (tone, 'translucent or unclassed picker', changed)
    page.emulate_media(forced_colors='active')
    try:
        assert panel.evaluate("""el => {
          const ref=document.createElement('div');
          ref.style.cssText='background-color:Canvas;color:CanvasText';
          el.append(ref);
          const matches=()=>getComputedStyle(el).backgroundColor===getComputedStyle(ref).backgroundColor
            && getComputedStyle(el).color===getComputedStyle(ref).color;
          const original=matches();
          el.className='';
          const bare=matches();
          ref.remove();
          return original && bare;
        }""")
    finally:
        page.emulate_media(forced_colors='none')
        page.locator('#composer-picker-test').evaluate('el=>el.remove()')
        theme(page, 'light')


def check(page, base, tmp):
    fixture = tmp / 'appearance.html'
    fixture.write_text(PAGE, encoding='utf8')
    nav.install(page, fixture, nav.load(base, tmp))
    # Electron subtracts no-drag rectangles even for pointer-transparent layers.
    regions = page.evaluate("""() => {
      const host=document.getElementById('leafvein-layout');
      const trigger=host.shadowRoot.getElementById('lv-trigger');
      return [host,trigger].map(el=>getComputedStyle(el).webkitAppRegion);
    }""")
    assert regions == ['none','no-drag'], regions
    # Use real bytes from the rendered pseudo-element. A valid-looking CSS
    # value can still point at the day print if the night data URI was dropped.
    def art():
        return page.evaluate("""async () => {
          const uri=getComputedStyle(carrier(),'::after').backgroundImage.slice(5,-2);
          const picture=new Image();picture.src=uri;await picture.decode();
          const c=document.createElement('canvas').getContext('2d');
          c.drawImage(picture,1920,1080,1,1,0,0,1,1);
          const bytes=await (await fetch(uri)).arrayBuffer();
          const hash=await crypto.subtle.digest('SHA-256',bytes);
          return [uri,picture.naturalWidth,picture.naturalHeight,...c.getImageData(0,0,1,1).data,
            Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')];
        }""")

    day = art()
    assert day[0].startswith('blob:') and day[1:3] == [3840,2160]
    assert day[-1] == sha256((base/'themes/background.png').read_bytes()).hexdigest()
    assert page.evaluate("window.__CODEX_DREAM_SKIN_STATE__.nightArtUrl===null")
    page.evaluate("""() => {
      window.originalPrint=carrier();
      current().querySelector('.composer-surface-chrome').classList.add('bg-surface');
      const stages=['role="menu"','role="dialog"','role="alertdialog"','role="listbox"',
        'role="tooltip"','role="button"','data-radix-popper-content-wrapper',
        'class="xterm"','class="monaco-editor"','class="cm-editor"',
        'data-viewer-placement="panel"', 'data-browser-sidebar-browser-tab-id="preview"',
        'data-artifact-generation-boundary','data-app-block-preview','data-right-panel-composer-overlay-content'];
      const group=document.createElement('div');group.id='tools';
      group.innerHTML=stages.map(attr=>'<div '+attr+'><div class="bg-surface semantic">Sample</div>'+
        '<div class="bg-token-surface">Action</div></div>').join('')+
        '<div id="ordinary" class="bg-surface"></div>';
      for(const boundary of group.querySelectorAll('[data-viewer-placement],.xterm,.monaco-editor,.cm-editor,'+
          '[data-browser-sidebar-browser-tab-id],[data-app-block-preview],[data-artifact-generation-boundary]')){
        boundary.insertAdjacentHTML('beforeend','<div class="bg-surface absolute inset-0 z-10"></div>'+
          '<div class="bg-surface" role="menu">Tool menu</div>'+
          '<div class="bg-token-surface turn-diff">Diff</div>'+
          '<div class="bg-surface resource-card">File</div>');
      }
      current().querySelector('.lane').append(group);
    }""")
    theme(page, 'dark')
    night = art()
    assert night[0].startswith('blob:') and night[0] != day[0] and len(night[0]) < 256
    assert night[1:3] == [3840,2160]
    assert night[-1] == sha256((base/'themes/dark/background.png').read_bytes()).hexdigest()
    if base == Path(__file__).resolve().parents[1]:
        assert night[3:7] == [24,24,24,255], night[1:]
    colors = page.evaluate("""() => {
      const bg=el=>getComputedStyle(el).backgroundColor;
      const host=document.querySelector('#leafvein-layout');
      return [bg(document.body),bg(document.querySelector('aside')),
        bg(current().querySelector('.composer-surface-chrome')),
        bg(host.shadowRoot.querySelector('.panel')),
        getComputedStyle(document.querySelector('.rl09-usage')).color,
        bg(document.querySelector('#ordinary'))];
    }""")
    assert colors == ['rgb(24, 24, 24)','rgb(20, 20, 20)','rgb(40, 40, 40)',
                      'rgb(31, 31, 31)','rgb(223, 223, 223)','rgba(0, 0, 0, 0)'], colors
    touched = page.evaluate("""() => [...new Set([...document.querySelectorAll('#tools > div > div')].filter(el=>
      getComputedStyle(el).backgroundColor!=='rgb(78, 73, 70)' ||
      (el.classList.contains('semantic') && getComputedStyle(el).color!=='rgb(64, 201, 119)'))
      .map(el=>el.className+' '+(el.role||'')))]""")
    assert not touched, touched
    page.evaluate("""() => {
      const root=current().querySelector('.composer-surface-chrome');
      root.classList.add('ComposerLayoutRoot-sample');
      root.innerHTML='<div class="ComposerLayoutBody-sample bg-token-surface">Writing</div>';
      document.documentElement.style.setProperty('--app-color-background-surface','#212327');
      document.documentElement.style.setProperty('--app-color-background-editor-opaque','#303236');
    }""")
    inner = page.evaluate("""() => {
        const root=current().querySelector('.composer-surface-chrome'), card=root.firstElementChild;
        return [getComputedStyle(document.body).backgroundColor,getComputedStyle(root).backgroundColor,
          getComputedStyle(card).backgroundColor,getComputedStyle(card).borderRadius];
    }""")
    assert inner == ['rgb(33, 35, 39)','rgba(0, 0, 0, 0)','rgb(48, 50, 54)','24px'], inner
    theme(page, 'light')
    assert art() == day
    theme(page, 'dark')
    assert art() == night
    assert page.evaluate("carrier()===window.originalPrint && !sample().entry")
    # A system appearance change cannot override an explicit desktop choice.
    page.emulate_media(color_scheme='dark')
    theme(page, 'light')
    assert art() == day
    check_composer_menu(page)
    page.evaluate("delete document.documentElement.dataset.theme")
    page.wait_for_function("document.documentElement.dataset.dreamShell==='dark'")
    assert art() == night
    assert not page.evaluate('window.renderErrors')
    revoked = page.evaluate("""async urls=>{
      window.__CODEX_DREAM_SKIN_STATE__.cleanup();
      return Promise.all(urls.map(async url=>{
        const i=new Image(); i.src=url;
        try{await i.decode();return false}catch{return true}
      }));
    }""", [day[0],night[0]])
    assert revoked == [True,True]


def check_import(page, base, tmp):
    # Seed the exact key used by the preceding release for this fixed PNG.
    # Its CSS is refreshed on launch, but moving the print must survive.
    folder = tmp / 'import'
    folder.mkdir()
    source = base / 'themes'
    copyfile(source/'theme.json', folder/'theme.json')
    copyfile(source/'dark/background.png', folder/'background.png')
    css = (source/'dark/theme.css').read_bytes()
    legacy = css.replace(b'24, 24, 24, 0.30', b'19, 27, 26, 0.56')
    assert css != legacy
    prefix = (folder/'theme.json').read_bytes() + b'\0' + (folder/'background.png').read_bytes() + b'{}\0'
    key = 'leafvein.layout.v1.' + sha256(prefix + legacy).hexdigest()[:20]
    page.evaluate("""key=>{
      const layer={x:0,y:0,size:100,opacity:100,show:true};
      localStorage.setItem(key,JSON.stringify({v:1,protect:true,pair:false,portrait:layer,
        logo:{...layer,opacity:63},meter:layer}));
    }""", key)
    fixture = tmp / 'appearance.html'
    for template in (legacy, css):
        (folder/'theme.css').write_bytes(template)
        payload = nav.load(base, tmp, theme_dir=folder)
        assert '"artKey":"' + sha256(prefix + template).hexdigest()[:20] + '"' in payload
        nav.install(page, fixture, payload)
        theme(page, 'dark')
        assert page.evaluate("carrier().style.getPropertyValue('--lv-logo-a')") == '0.63'
        original = page.evaluate("getComputedStyle(carrier(),'::after').backgroundImage")
        assert page.evaluate("getComputedStyle(carrier(),'::before').filter") == 'none'
        theme(page, 'light')
        assert page.evaluate("getComputedStyle(carrier(),'::after').backgroundImage") == original
        assert 'invert' in page.evaluate("getComputedStyle(carrier(),'::before').filter")
        page.evaluate("window.__CODEX_DREAM_SKIN_STATE__.cleanup()")


if __name__ == '__main__':
    directory = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parents[1]
    with TemporaryDirectory() as t, sync_playwright() as pw:
        b = pw.chromium.launch()
        p = b.new_page(viewport={'width':1920,'height':1032}, reduced_motion='reduce', color_scheme='light')
        p.context.set_offline(True)
        p.set_default_timeout(5000)
        p.add_init_script("""localStorage.setItem('leafvein.appearance.v1',JSON.stringify({mode:'follow'}))""")
        check(p, directory, Path(t))
        check_import(p, directory, Path(t))
        b.close()
        print('PASS  4K day/night bytes, appearance switching, tool surfaces, composer, URL cleanup and imported layouts')
