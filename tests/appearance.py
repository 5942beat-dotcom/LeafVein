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
  .bg-surface-elevated-secondary {background:#fdfcfb}
  :root[data-theme=dark] .bg-surface-elevated-secondary {background:#28292a}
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
    # The Add / Plugins picker is mounted above the composer. Its optional
    # listbox role belongs to the scrolling child, not to the painted panel.
    page.evaluate("""() => {
      const fixture=document.createElement('div');
      fixture.id='composer-picker-test';
      fixture.innerHTML='<div class="bg-surface-elevated-secondary" id="normal-pane"></div>'+
        '<div data-above-composer-portal><div class="absolute bottom-0">'+
          '<div class="bg-surface-elevated-secondary" id="add-panel">'+
            '<div><div data-mention-section-id="chatgpt-context">Add</div>'+
            '<div data-mention-section-id="plugins">Plugins</div></div>'+
          '</div></div></div>';
      current().querySelector('.lane').append(fixture);
    }""")
    panel = page.locator('#add-panel')
    for tone, expected in [('light', 'rgb(253, 252, 251)'), ('dark', 'rgb(40, 41, 42)')]:
        theme(page, tone)
        for listbox in (False, True):
            colors = panel.evaluate("""(el, listbox) => {
              const list=el.firstElementChild;
              if (listbox) list.setAttribute('role','listbox');
              else list.removeAttribute('role');
              return [el, document.getElementById('normal-pane')].map(x=>getComputedStyle(x).backgroundColor);
            }""", listbox)
            assert colors == [expected, 'rgba(0, 0, 0, 0)'], (tone, listbox, colors)
    page.emulate_media(forced_colors='active')
    try:
        assert panel.evaluate("""el => {
          const ref=document.createElement('div');
          ref.style.backgroundColor='Canvas';
          el.append(ref);
          const matches=getComputedStyle(el).backgroundColor===getComputedStyle(ref).backgroundColor;
          ref.remove();
          return matches;
        }""")
    finally:
        page.emulate_media(forced_colors='none')
        page.locator('#composer-picker-test').evaluate('el=>el.remove()')
        theme(page, 'light')


def check(page, base, tmp):
    fixture = tmp / 'appearance.html'
    fixture.write_text(PAGE, encoding='utf8')
    nav.install(page, fixture, nav.load(base, tmp))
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
