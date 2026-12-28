"""Offline regression for actual desktop panel scripts, with no account or device access."""
from pathlib import Path
from subprocess import check_output
import json


def run(page, root, installed=None):
    plugin = installed or root / 'agy/plugin'
    prefs = json.loads(check_output(['node', '--input-type=module', '-e', """
        import {prefs} from './agy/plugin/sidecars/opening/bridge.mjs'
        console.log(JSON.stringify(prefs({mode:'off',ext:{activeTab:'appearance'}})))
    """], cwd=root))
    page.set_default_timeout(2800)
    page.set_viewport_size({'width': 1920, 'height': 1060})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_content("""<!doctype html>
    <html data-ag-theme-mode="light" style="color-scheme:light;--background:#fff;--content:#fff;--foreground:#121212;--card:#fefefe;--sidebar:#fafafa;--shell:#f6f6f6;--onyx-well:#e7e7e7">
    <style>body{margin:0;background:var(--background);color:var(--foreground);font:16px/24px system-ui}
    header{height:40px;background:var(--shell)}aside{width:255px;position:absolute;inset:40px 0 0;background:var(--sidebar)}
    main{position:absolute;inset:40px 0 0 255px;background:var(--content)}
    .surface-composer{position:absolute;bottom:16px;width:680px;left:50%;transform:translateX(-50%);background:var(--card)}
    .tools{background:var(--onyx-well)}#editor{min-height:32px}#messages{margin:100px auto;width:600px}
    </style><body class="theme-standalone theme-light"><header>AGY</header><aside>Workspace</aside>
    <main data-main-content-body><div id=messages><div data-testid="user-message">hello</div>
    <div data-testid="agent-response"><div data-markdown-root id=text>Hello <code>code</code></div></div></div>
    <div class="surface-composer"><div contenteditable="true" id=editor><div data-markdown-root id=draft>Draft</div></div>
    <div class="tools"><code class="font-mono">Model</code></div></div></main></body></html>""")
    page.evaluate("""() => {
      window.original=document.documentElement.style.cssText
      window.panel=()=>globalThis[Symbol.for('rhine.dew.panel.v1')]
      window.ui=()=>document.querySelector('rhine-dew-settings').shadowRoot
      window.sent=[]
      globalThis.__rhineDewEvent1=value=>{
        const {action,saveRevision,...p}=JSON.parse(value)
        if(action==='save')queueMicrotask(()=>panel().update(p,saveRevision))
        else if(action==='location')window.ticket=panel().location.take()
        sent.push(action)
      }
      window.metrics=()=>['.surface-composer','#editor','#draft','.tools','.tools code'].map(sel=>{
        const e=document.querySelector(sel),s=getComputedStyle(e),box=e.getBoundingClientRect()
        return [s.fontFamily,s.fontSize,s.lineHeight,box.x,box.y,box.width,box.height]
      })
      window.colors=()=>['body','header','aside','main','.surface-composer','.tools'].map(sel=>
        getComputedStyle(document.querySelector(sel)).backgroundColor.match(/\\d+/g).slice(0,3).map(Number))
    }""")
    def source(name):
        return (plugin/name).read_text(encoding='utf-8')
    page.evaluate(source('dew-agy-ext.js'))
    script = source('panel.js').replace('/*__LOCAL_WHISPERS__*/null','{ja:{clips:[{name:"test"}]},zh:{clips:[{name:"test"}]},en:{clips:[{name:"test"}]}}')
    page.evaluate(script, prefs)
    page.evaluate("""async raw=>{
      window.printLayer=eval(raw)
      const canvas=document.createElement('canvas')
      canvas.width=3840;canvas.height=2160
      const png=canvas.toDataURL().split(',')[1]
      if(!await printLayer.install(png,png))throw Error('wallpaper install')
      panel().show()
    }""", source('wallpaper.js'))
    def click(id):
        page.locator('#lv-'+id).click()
    def check_tone(mode):
        dark = mode == 'dark'
        colors = page.evaluate('colors()')
        assert all(max(c)<95 if dark else min(c)>190 for c in colors), (mode, colors)
        assert page.evaluate("getComputedStyle(document.body).colorScheme")==mode
        assert page.evaluate("document.querySelector('rhine-dew-settings').hasAttribute('data-dark')")==dark
        assert page.evaluate('printLayer.state().theme')==('night' if dark else 'day')
        assert not page.evaluate("document.querySelector('rhine-dew-print').hasAttribute('data-mixed')")
        assert page.evaluate("document.documentElement.style.cssText===original")
    start = page.evaluate("colors()")
    baseline = page.evaluate("metrics()")
    click('tone-dark')
    check_tone('dark')
    click('tone-light')
    check_tone('light')
    click('tone-follow')
    assert page.evaluate("colors()")==start
    for name, family in [('yahei','YaHei'),('noto','Noto'),('wenkai','WenKai'),('pingfang','PingFang')]:
        click('ext-bodyFont-'+name)
        assert family in page.evaluate("getComputedStyle(document.querySelector('#text')).fontFamily")
        assert page.evaluate("metrics()")==baseline
    click('ext-codeFont-jetbrains')
    assert 'JetBrains' in page.evaluate("getComputedStyle(document.querySelector('#text code')).fontFamily")
    page.locator('#lv-ext-fontScale').press('End')
    assert page.evaluate("getComputedStyle(document.querySelector('#text')).fontSize")=='20px'
    assert page.evaluate("metrics()")==baseline
    click('typo-reset')
    assert page.evaluate("metrics()")==baseline
    assert page.evaluate("getComputedStyle(document.querySelector('#text')).fontFamily")=='system-ui'
    click('tone-solar')
    page.evaluate("window.wallClock=Date.now;Date.now=()=>Date.UTC(2026,11,28,4)")
    page.locator('#lv-city').fill('福州')
    page.locator('#lv-city').press('Enter')
    check_tone('light')
    page.evaluate("Date.now=()=>Date.UTC(2026,11,28,14);window.dispatchEvent(new Event('focus'))")
    check_tone('dark')
    click('location-change')
    click('location-device')
    assert page.evaluate("ticket && panel().location.finish(ticket.id,{status:'opening'})")
    assert '等待确认' not in page.locator('#lv-location-device').inner_text()
    assert not page.evaluate("panel().location.finish(ticket.id,{status:'notShown'})")
    assert '未能显示' in page.locator('#lv-location-feedback').inner_text()
    click('location-device')
    assert page.evaluate("panel().location.finish(ticket.id,{status:'opening'}) && panel().location.finish(ticket.id,{status:'waiting'})")
    assert '等待确认' in page.locator('#lv-location-device').inner_text()
    click('location-cancel')
    assert page.evaluate("sent.includes('location-cancel') && !panel().location.finish(ticket.id,{status:'ok',lat10:0,lon10:0})")
    check_tone('dark')
    assert '福州' in page.locator('.daylight').inner_text()
    click('location-change')
    click('location-device')
    assert page.evaluate("""() => ['opening','waiting','ok'].every(status=>
      panel().location.finish(ticket.id,{status,lat10:0,lon10:0}))""")
    check_tone('light')
    page.evaluate('Date.now=wallClock')
    click('tone-dark')
    page.evaluate("""() => {
      document.documentElement.style.setProperty('--content','#f3f2f1')
      window.original=document.documentElement.style.cssText
    }""")
    check_tone('dark')
    click('tone-follow')
    assert page.evaluate("colors()[3]")==[243,242,241]
    click('tone-light')
    page.evaluate("""() => {
      document.documentElement.style.setProperty('--background','#151515')
      document.documentElement.style.setProperty('--content','#1b1b1b')
      document.documentElement.style.colorScheme='dark'
      window.original=document.documentElement.style.cssText
    }""")
    check_tone('light')
    click('tone-follow')
    assert page.evaluate("colors()[3]")==[27,27,27]
    assert page.evaluate("document.querySelector('rhine-dew-settings').hasAttribute('data-dark')")
    click('tone-light')
    page.evaluate('panel().dispose()')
    assert page.evaluate("""!document.querySelector('#rhine-dew-workspace-tone,[data-rhine-dew-tone],#rhine-dew-reading-css') &&
      document.documentElement.style.cssText===original && colors()[3][0]===27""")
    assert not errors, errors


if __name__=='__main__':
    import sys
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw, pw.chromium.launch(headless=True, args=['--mute-audio']) as browser:
        run(browser.new_page(offline=True), Path(__file__).resolve().parents[1], Path(sys.argv[1]) if len(sys.argv)>1 else None)
    print('PASS workspace, transcript fonts, manual and solar mode, location dialog states')
