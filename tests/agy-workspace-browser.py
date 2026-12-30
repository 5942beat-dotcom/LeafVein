"""Offline regression for actual desktop panel scripts, with no account or device access."""
from pathlib import Path
from subprocess import check_output
import json


def run(page, root, installed=None):
    plugin = installed or root / 'agy/plugin'
    prefs = json.loads(check_output(['node', '--input-type=module', '-e', """
        import {prefs} from './agy/plugin/sidecars/opening/bridge.mjs'
        console.log(JSON.stringify(prefs({mode:'off',quota:true,speed:true,ext:{activeTab:'appearance'}})))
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
    /* Host fonts are assigned directly to paragraphs, code and nested tokens. */
    html body [data-markdown-root] p{font-family:serif!important}
    [data-markdown-root] code,pre span,.font-mono{font-family:monospace!important}
    </style><body class="theme-standalone theme-light"><header>AGY</header><aside>Workspace</aside>
    <main data-main-content-body><div id=messages><div data-testid="user-message">hello</div>
    <div data-testid="agent-response"><div data-markdown-root id=text>
    <p id=paragraph>Hello <code>code</code></p><pre><code class="font-mono"><span id=token>return 1</span></code></pre></div></div></div>
    <div class="surface-composer"><div contenteditable="true" id=editor><div data-markdown-root id=draft>Draft</div></div>
    <div class="tools"><code class="font-mono">Model</code></div></div></main></body></html>""")
    page.evaluate("""() => {
      window.original=document.documentElement.style.cssText
      window.panel=()=>globalThis[Symbol.for('rhine.dew.panel.v1')]
      window.ui=()=>document.querySelector('rhine-dew-settings').shadowRoot
      window.sent=[]
      globalThis.__rhineDewEvent1=value=>{
        const {action,saveRevision,changedFields,unconfirmed,...p}=JSON.parse(value)
        if(action==='save'){
          window.sentPrefs=p
          window.changes=changedFields
          queueMicrotask(()=>panel().update(p,saveRevision))
        }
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
    sample = {'clips':[{'name':'test','first':'test','mp3':'AA=='}]}
    pack = {language:sample for language in ('ja','zh','en')}
    script = source('panel.js').replace('/*__LOCAL_WHISPERS__*/null',json.dumps(pack))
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
    def family_of(selector):
        return page.locator(selector).first.evaluate('node=>getComputedStyle(node).fontFamily')
    native_text = [family_of(sel) for sel in ('#paragraph','#text code','#token')]
    for name, family in [('yahei','YaHei'),('noto','Noto'),('wenkai','WenKai'),('pingfang','PingFang')]:
        click('ext-bodyFont-'+name)
        assert family in family_of('#text') and family in family_of('#paragraph')
        assert family_of('#text code')==native_text[1] and family_of('#token')==native_text[2]
        assert page.evaluate("metrics()")==baseline
    click('ext-codeFont-jetbrains')
    assert 'JetBrains' in family_of('#text code') and 'JetBrains' in family_of('#token')
    assert 'PingFang' in family_of('#paragraph')
    page.locator('#lv-ext-fontScale').press('End')
    assert page.evaluate("getComputedStyle(document.querySelector('#text')).fontSize")=='20px'
    assert page.evaluate("metrics()")==baseline
    click('typo-reset')
    assert [family_of(sel) for sel in ('#paragraph','#text code','#token')]==native_text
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
    # Leaving the appearance tab must invalidate an outstanding device request.
    click('location-change')
    click('location-device')
    assert page.evaluate("panel().location.finish(ticket.id,{status:'opening'}) && panel().location.finish(ticket.id,{status:'waiting'})")
    page.evaluate('sent.length=0')
    click('agy-tab-alerts')
    assert page.evaluate("""sent.filter(x=>x==='location-cancel').length===1 &&
        !panel().location.finish(ticket.id,{status:'ok',lat10:300,lon10:1200})""")
    check_tone('light')
    page.keyboard.press('Escape')
    assert not page.locator('#lv-settings').is_visible()
    page.evaluate('Date.now=wallClock')
    page.keyboard.press('Alt+Shift+d')
    click('agy-tab-appearance')
    assert page.locator('#lv-location').is_hidden()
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
    click('done')
    page.evaluate("""() => {
      window.quota=(five,week)=>{panel().usage({phase:'ready',at:Date.now(),rows:{
        'gemini-5h':{fraction:five,reset:Date.now()+600000},
        'gemini-weekly':{fraction:week,reset:Date.now()+1200000}
      }});printLayer.sync()}
      quota(.004,0)
    }""")
    assert page.locator('rhine-dew-print .gauges b').all_text_contents()==['<1%','0%']
    page.set_viewport_size({'width':470,'height':530})
    chip=page.locator('.usage-chip')
    chip.wait_for(state='visible')
    for five,week,expected in [(.66,0,'7d\n0%'),(.004,.10,'5h\n<1%'),(.50,.004,'7d\n<1%'),
                               (0,.5,'5h\n0%'),(.01,.01,'5h\n1%'),(None,.27,'7d\n27%'),(.52,None,'5h\n52%')]:
        page.evaluate('pair=>{quota(...pair)}',[five,week])
        assert chip.inner_text()==expected, (five,week,chip.inner_text())
    page.evaluate('quota(.004,0)')
    assert '5 小时 <1%' in page.locator('#lv-trigger').get_attribute('aria-label')
    page.keyboard.press('Alt+Shift+d')
    assert page.locator('#lv-agy-tab-appearance').get_attribute('aria-selected')=='true'
    click('agy-tab-workspace')
    assert page.locator('.usage-line b').all_text_contents()[:2]==['<1%','0%']
    click('agy-tab-alerts')
    click('done')
    page.evaluate('quota(null,null)')
    assert chip.is_hidden()
    click('trigger')
    assert page.locator('#lv-agy-tab-alerts').get_attribute('aria-selected')=='true'
    check_focus_and_alerts(page, click)
    check_window_edits(page, click)
    check_alerts_and_feedback(page, click)
    check_remote_edits(page, click)
    check_layout_conflict(page, click)
    check_drag_and_stop(page, click)
    page.evaluate('panel().dispose()')
    assert page.evaluate("""!document.querySelector('#rhine-dew-workspace-tone,[data-rhine-dew-tone],#rhine-dew-reading-css') &&
      document.documentElement.style.cssText===original && colors()[3][0]===27""")
    assert not errors, errors


def check_focus_and_alerts(page, click):
    page.set_viewport_size({'width':1366,'height':768})
    page.evaluate("""() => {
      window.plays=0
      window.Audio=class {
        async play(){plays++;this.onplaying?.()}
        pause(){} removeAttribute(){} load(){}
      }
    }""")
    click('agy-tab-workspace')
    click('focus')
    assert page.evaluate('panel().quiet() && printLayer.state().right===0')
    click('edit')
    assert page.evaluate('panel().quiet() && printLayer.state().right>0')
    # Model the collapsed navigation rail, then resize with the layout editor open.
    page.evaluate("""() => {
      const main=document.querySelector('main')
      main.style.left='30px'
      document.querySelector('#messages').hidden=true
      main.insertAdjacentHTML('afterbegin','<div data-testid="home-greeting" style="margin:80px 10%">Welcome</div>')
    }""")
    for width in (720,620):
        page.set_viewport_size({'width':width,'height':520})
        page.evaluate('printLayer.sync()')
        title=page.locator('.target[data-active] .title').bounding_box()
        assert title and title['x']>=0 and title['x']+title['width']<=width, title
    page.keyboard.press('Escape')
    assert page.evaluate('panel().quiet() && printLayer.state().right===0')
    page.set_viewport_size({'width':1366,'height':768})
    page.evaluate("""() => {
      document.querySelector('[data-testid="home-greeting"]').remove()
      document.querySelector('#messages').hidden=false
      document.querySelector('main').style.removeProperty('left')
      printLayer.sync()
    }""")
    page.keyboard.press('Control+Alt+l')
    click('save')
    assert page.evaluate('panel().quiet() && printLayer.state().right===0')

    page.keyboard.press('Alt+Shift+d')
    click('agy-tab-alerts')
    has_voice=page.locator('#lv-whisper-volume').count()>0
    if has_voice:
        click('whisper-try')
        assert page.evaluate('plays')==0
        assert '专注模式' in page.locator('.agy-ext-toast').inner_text()
    click('agy-tab-workspace')
    click('focus')
    click('agy-tab-alerts')
    if has_voice:
        click('whisper-try')
        assert page.evaluate('plays')==1
    click('quiet-snooze')
    assert page.get_by_role('button',name='取消延后').is_visible()
    if has_voice:
        assert page.locator('#lv-whisper-try').get_attribute('data-playing') is None
        click('whisper-try')
        assert page.evaluate('plays')==1
    click('comp-try')
    assert '取消延后' in page.locator('.agy-ext-toast').inner_text()
    click('quiet-snooze')
    if has_voice:
        click('whisper-try')
        assert page.evaluate('plays')==2
        click('whisper-try')
    # Cancelling a temporary delay must not disable a scheduled quiet window.
    page.evaluate('Date.now=()=>new Date(2026,11,28,12,30).getTime()')
    click('quiet-options')
    click('qpreset-720')
    click('ext-quiet')
    click('quiet-snooze')
    click('quiet-snooze')
    click('comp-try')
    assert '免打扰时段' in page.locator('.agy-ext-toast').inner_text()
    click('quiet-snooze')
    click('ext-quiet')
    assert page.get_by_role('button',name='延后15分').is_visible()
    page.evaluate('Date.now=wallClock')

    # Reject a real UI save after the layout dialog has gone away.
    click('agy-tab-workspace')
    click('edit')
    page.evaluate("""() => {
      const originalEvent=window.__rhineDewEvent1
      window.__rhineDewEvent1=json=>{
        const {action,saveRevision,changedFields,unconfirmed,...next}=JSON.parse(json)
        if(action!=='save')return originalEvent(json)
        window.rejectSave=()=>{
          window.__rhineDewEvent1=originalEvent
          next.layout.portrait.opacity=100
          if(panel().update(next,saveRevision)!==false)panel().failed(false)
        }
      }
    }""")
    page.locator('#lv-opacity').fill('55')
    page.keyboard.press('Tab')
    click('save')
    page.evaluate('rejectSave()')
    page.evaluate("panel().update({...sentPrefs,look:'dark'})")
    assert '无法保存' in page.locator('.saved').text_content()
    alert=page.locator('.agy-ext-toast[role=alert]')
    assert alert.is_visible() and '无法保存' in alert.inner_text()
    page.keyboard.press('Control+Alt+l')
    assert alert.is_visible() and page.locator('#lv-opacity').input_value()=='100'
    click('save')
    assert alert.is_hidden()


def check_wallpaper_receipts(page, click):
    # A normal receipt must not release the file before the sidecar reads it.
    page.evaluate("""() => {
      window.previousBinding=window.__rhineDewEvent1
      window.outgoing=[]
      window.__rhineDewEvent1=json=>outgoing.push(JSON.parse(json))
      window.replyToSave=(custom)=>{
        const {action,saveRevision,changedFields,unconfirmed,...p}=outgoing.filter(m=>m.action==='save').at(-1)
        panel().update({...p,custom},saveRevision)
      }
    }""")
    click('tone-dark')
    page.evaluate("""async () => {
      const canvas=document.createElement('canvas')
      canvas.width=3840;canvas.height=2160
      const png=await new Promise(resolve=>canvas.toBlob(resolve))
      const input=ui().querySelector('input[type=file]')
      const files=new DataTransfer()
      files.items.add(new File([png],'wallpaper.png',{type:'image/png'}))
      input.files=files.files
      input.dispatchEvent(new Event('change'))
    }""")
    page.wait_for_function("outgoing.some(m=>m.action==='import')")
    page.evaluate("replyToSave(false)")
    assert page.locator('#lv-import').is_disabled()
    assert page.evaluate("panel().takeImage()?.readPart(0,8).text==='iVBORw0K'")
    # The import receipt may arrive between a later save and its confirmation.
    click('tone-light')
    page.evaluate("panel().update({...sentPrefs,custom:true,look:'dark'},undefined,true)")
    assert page.locator('#lv-import').is_enabled() and page.locator('#lv-restore').is_visible()
    assert page.evaluate("panel().tone()==='light'")
    page.evaluate("replyToSave(true)")
    assert '已保存到本机' in page.locator('.saved').inner_text()
    page.evaluate("()=>{window.__rhineDewEvent1=previousBinding}")


def check_window_edits(page, click):
    page.keyboard.press('Alt+Shift+d')
    click('agy-tab-alerts')
    click('mode-short')
    if page.locator('#lv-sound').is_checked():
        click('sound')
    page.locator('#lv-volume').press('ArrowRight')
    assert page.evaluate("sentPrefs.muted && !changes.includes('muted') && changes.includes('volume')")
    click('done')
    page.keyboard.press('Alt+Shift+d')
    assert not page.locator('#lv-sound').is_checked()
    click('agy-tab-appearance')
    click('tone-dark')
    slider=page.locator('#lv-ext-fontScale')
    slider.scroll_into_view_if_needed()
    box=slider.bounding_box()
    page.mouse.move(box['x']+box['width']*.85,box['y']+box['height']/2)
    page.mouse.down()
    page.evaluate("""() => {
      const other=structuredClone(sentPrefs)
      other.look='light'
      other.ext.activeTab='alerts'
      panel().update(other)
    }""")
    page.mouse.move(box['x']+box['width']*.95,box['y']+box['height']/2)
    page.mouse.up()
    assert page.evaluate("""sentPrefs.look==='light' && sentPrefs.ext.fontScale>=120 &&
      changes.join(',')==='ext.fontScale' && panel().tone()==='light'""")
    click('done')
    page.keyboard.press('Alt+Shift+d')
    assert page.locator('#lv-agy-tab-appearance').get_attribute('aria-selected')=='true'
    check_wallpaper_receipts(page,click)
    click('done')
    page.keyboard.press('Alt+Shift+d')
    click('agy-tab-workspace')
    if not page.locator('#lv-quota').is_checked():
        click('quota')
    click('health-toggle')
    click('quota')
    assert '已关闭' in page.locator('.agy-health-item').filter(has_text='额度状态').inner_text()
    click('done')


def check_layout_conflict(page, click):
    page.set_viewport_size({'width':1440,'height':422})
    page.keyboard.press('Control+Alt+l')
    page.locator('#lv-close').press('ArrowDown')
    page.locator('#lv-save').press('Shift+ArrowLeft')
    assert page.locator('#lv-undo').is_disabled()
    page.evaluate("""() => {
      window.remoteOpacity=value=>{
        const other=structuredClone(sentPrefs)
        other.layout.portrait.opacity=value
        panel().update(other)
      }
      remoteOpacity(49)
    }""")
    assert page.locator('#lv-opacity').input_value()=='49'
    click('save')
    assert page.evaluate("sentPrefs.layout.portrait.opacity===49&&!changes.includes('layout')")
    page.keyboard.press('Control+Alt+l')
    page.locator('#lv-tab-portrait').press('Shift+ArrowLeft')
    assert page.locator('#lv-undo').is_enabled()
    page.evaluate('remoteOpacity(42)')
    page.keyboard.press('Control+Enter')
    assert page.locator('#lv-save').is_disabled()
    check=page.locator('#lv-overwrite-layout')
    box=check.bounding_box()
    assert box and box['y']+box['height']<page.viewport_size['height']
    click('overwrite-layout')
    assert page.locator('#lv-save').is_enabled()
    page.evaluate('remoteOpacity(33)')
    assert page.locator('#lv-save').is_disabled()
    click('cancel')
    page.keyboard.press('Control+Alt+l')
    assert page.locator('#lv-opacity').input_value()=='33'
    click('save')


def check_drag_and_stop(page, click):
    page.set_viewport_size({'width':1440,'height':780})
    page.keyboard.press('Alt+Shift+d')
    click('agy-tab-appearance')
    click('typo-reset')
    slider=page.locator('#lv-ext-fontScale')
    slider.scroll_into_view_if_needed()
    box=slider.bounding_box()
    x=box['x']+box['width']*.30
    y=box['y']+box['height']/2
    page.mouse.move(x,y);page.mouse.down()
    page.mouse.move(box['x']+box['width']*.75,y)
    assert slider.input_value()!='100'
    page.mouse.move(x,y);page.mouse.up()
    assert slider.input_value()=='100'
    page.evaluate("""() => panel().update({...sentPrefs,whispers:true,ext:{...sentPrefs.ext,bodyFont:'yahei'}})""")
    assert page.locator('#lv-whispers').is_checked()
    page.evaluate("""() => panel().update({...sentPrefs,whispers:false,ext:{...sentPrefs.ext,bodyFont:'wenkai'}})""")
    assert not page.locator('#lv-whispers').is_checked()
    assert 'WenKai' in page.evaluate("getComputedStyle(document.querySelector('#text')).fontFamily")
    click('agy-tab-alerts')
    if not page.locator('#lv-ext-comp').is_checked():
        click('ext-comp')
    if page.locator('#lv-comp-options').get_attribute('aria-expanded')!='true':
        click('comp-options')
    if page.locator('#lv-ext-comp-bg').is_checked():
        click('ext-comp-bg')
    click('comp-dur-15')
    click('done')
    page.evaluate("""() => {
      window.clock5=Date.now
      window.delta5=0
      Date.now=()=>clock5()+delta5
      window.start5=()=>{
        const stop=document.createElement('button')
        stop.id='manual-stop'
        stop.dataset.testid='input-cancel-button'
        stop.style='position:fixed;top:50px;left:310px;z-index:1000'
        stop.textContent='Stop'
        stop.onclick=()=>stop.remove()
        document.querySelector('[data-main-content-body]').append(stop)
      }
      start5()
    }""")
    page.evaluate('delta5+=18000')
    page.locator('#manual-stop').click()
    page.wait_for_timeout(750)  # Past the completion check for this turn.
    assert page.locator('.agy-ext-toast').is_hidden()
    page.evaluate('start5()')
    page.evaluate("()=>{delta5+=18000;document.getElementById('manual-stop').remove()}")
    page.locator('.agy-ext-toast').wait_for(state='visible')
    assert '任务已完成' in page.locator('.agy-ext-toast').inner_text()
    page.evaluate('Date.now=clock5')


def check_remote_edits(page, click):
    page.keyboard.press('Alt+Shift+d')
    click('agy-tab-appearance')
    name=page.locator('#lv-greeting-name')
    name.focus()
    page.evaluate("panel().update({...sentPrefs,ext:{...sentPrefs.ext,greetingName:'北风'}})")
    assert name.input_value()=='北风'
    name.fill('编辑中')
    page.evaluate("panel().update({...sentPrefs,look:'light'})")
    assert name.input_value()=='编辑中'
    name.press('Tab')
    click('agy-tab-workspace')
    click('edit')
    page.locator('#lv-opacity').fill('67')
    page.keyboard.press('Tab')
    page.evaluate("panel().update({...sentPrefs,wallpaper:false})")
    page.keyboard.press('Control+Enter')
    assert page.locator('#lv-save').is_disabled() and page.locator('#lv-opacity').is_disabled()
    assert '暂停' in page.locator('.panel .hint').inner_text()
    page.evaluate("()=>{panel().update({...sentPrefs,wallpaper:true});printLayer.sync()}")
    page.wait_for_function("!ui().querySelector('#lv-save').disabled")
    assert page.locator('#lv-opacity').input_value()=='67'
    click('cancel')


def check_alerts_and_feedback(page, click):
    page.keyboard.press('Alt+Shift+d')
    click('agy-tab-alerts')
    page.set_viewport_size({'width':320,'height':520})
    if page.locator('#lv-quiet-options').get_attribute('aria-expanded')!='true':
        click('quiet-options')
    assert page.evaluate("""() => {
      const buttons=[...ui().querySelectorAll('.quiet-presets button')]
      return buttons.length===4 && buttons.every(b=>{
        const box=b.getBoundingClientRect()
        return box.left>=0 && box.right<=innerWidth && b.scrollWidth<=b.clientWidth
      })
    }""")
    page.set_viewport_size({'width':1280,'height':760})
    if page.locator('#lv-whisper-volume').count():
        if page.locator('#lv-whisper-options').get_attribute('aria-expanded')!='true':
            click('whisper-options')
        slider=page.locator('#lv-whisper-volume')
        slider.scroll_into_view_if_needed()
        box=slider.bounding_box()
        x,y=box['x']+.75*box['width'],box['y']+.5*box['height']
        page.mouse.move(x,y)
        page.mouse.down()
        page.evaluate("""()=>panel().update({...sentPrefs,whispers:false,showTimer:false,whisperMinutes:90})""")
        page.mouse.move(x+8,y)
        page.mouse.up()
        assert page.evaluate("""changes.join(',')==='whisperVolume' && !sentPrefs.whispers &&
          !sentPrefs.showTimer && sentPrefs.whisperMinutes===90""")
        click('whisper-try')
        click('comp-try')
        assert '稍后再试听' in page.locator('.agy-ext-toast').inner_text()
        click('agy-tab-appearance')
        assert not page.locator('#lv-whisper-try').get_attribute('data-playing')
        click('agy-tab-alerts')
        page.evaluate("""() => {
          window.Audio=class {
            constructor(){window.previewClip=this}
            async play(){this.paused=false}
            pause(){this.paused=true}
            removeAttribute(){} load(){}
          }
          globalThis[Symbol.for("rhine.dew.ext.v1")].setClips({
            voice:sentPrefs.voice,complete:[{dataUrl:"data:audio/mpeg;base64,AA=="}]
          })
        }""")
        if page.locator('#lv-comp-options').get_attribute('aria-expanded')!='true':
            click('comp-options')
        click('comp-try')
        page.locator('#lv-comp-volume').fill('55')
        assert page.evaluate('!previewClip.paused && previewClip.volume===0.55')
        page.locator('#lv-comp-volume').press('Home')
        assert page.evaluate('previewClip.paused')
    click('done')
    page.keyboard.press('Alt+Shift+d')
    click('agy-tab-workspace')
    if page.locator('#lv-health-toggle').get_attribute('aria-expanded')=='true':
        click('health-toggle')
    page.evaluate("""()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{
        if(window.refuse)throw Error('denied')
    }}})""")
    for refuse, message in [(False,'已复制'),(True,'复制失败')]:
        page.evaluate('b=>{window.refuse=b}',refuse)
        click('health-copy')
        toast=page.locator('.agy-ext-toast')
        assert toast.is_visible() and message in toast.inner_text()
    click('quota')
    page.evaluate("""()=>panel().usage({phase:'unavailable',at:0,refreshAt:Date.now()+15000})""")
    refresh=page.locator('#lv-usage-refresh')
    assert refresh.is_disabled() and '秒' in refresh.inner_text()
    page.evaluate("""()=>{window.originalNow=Date.now;Date.now=()=>originalNow()+16000;panel().ping()}""")
    assert refresh.is_enabled() and refresh.inner_text()=='刷新额度'
    page.evaluate("()=>{Date.now=originalNow}")
    click('done')


if __name__=='__main__':
    import sys
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw, pw.chromium.launch(headless=True, args=['--mute-audio']) as browser:
        run(browser.new_page(offline=True), Path(__file__).resolve().parents[1], Path(sys.argv[1]) if len(sys.argv)>1 else None)
    print('PASS workspace, fonts, solar and location, quota, focus, layout, mute and save feedback')
