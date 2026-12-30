# SPDX-License-Identifier: MIT
"""Exercise the shipped observer with AGY's mid-turn button swap, offline."""
from datetime import datetime, timezone
from pathlib import Path


def run(page, root):
    page.route('https://fixture.invalid/**', lambda route: route.fulfill(content_type='text/html', body='<main></main>'))
    page.goto('https://fixture.invalid/one')
    page.clock.install(time=datetime(2026, 1, 1, tzinfo=timezone.utc))
    page.clock.pause_at(datetime(2026, 1, 1, 0, 0, 1, tzinfo=timezone.utc))
    page.set_content("""<main data-main-content-body>
      <div class="surface-composer"><textarea></textarea><div id="tools"></div></div>
      </main><aside><button data-testid="permissions-selector-trigger" aria-disabled="true"></button></aside>""")
    page.add_script_tag(path=str(root / 'agy/plugin/dew-agy-ext.js'))
    page.evaluate("""() => {
      const api=globalThis[Symbol.for('rhine.dew.ext.v1')]
      api.setClips({voice:'ja',complete:[{dataUrl:'done'}],approval:[{dataUrl:'approval'}]})
      window.Audio=class {constructor(src){this.src=src} play(){events.push(this.src);return Promise.resolve()} pause(){}}
      document.hasFocus=()=>!window.away
      const field=document.querySelector('textarea'),bar=document.querySelector('#tools')
      window.begin=(backgroundOnly=false)=>{
        window.controller?.dispose()
        window.away=window.blocked=false
        window.events=[]
        window.prefs={...api.DEFAULT_EXT,completionEnabled:true,completionSound:true,completionBackgroundOnly:backgroundOnly}
        field.value=''
        bar.innerHTML='<button data-testid="permissions-selector-trigger" aria-disabled="true"></button>'
        window.permission=bar.firstElementChild
        window.swap=kind=>{
          document.querySelector('#action')?.remove()
          if(!kind)return
          const b=document.createElement('button')
          b.id='action'
          b.dataset.testid=kind
          bar.append(b)
        }
        field.oninput=()=>swap(field.value?'send-button':'input-cancel-button')
        window.controller=api.createTurnCompletionController({
          readExt:()=>prefs, isBlocked:()=>blocked, onToast:(kind,text)=>events.push(kind+':'+text)
        })
        controller.attach()
        swap('input-cancel-button')
      }
      window.finish=()=>{
        if(document.querySelector('#action')?.dataset.testid==='input-cancel-button')swap(null)
        permission.setAttribute('aria-disabled','false')
      }
    }""")
    draft = page.locator('textarea')
    read = page.evaluate
    wait = page.clock.run_for

    def start(background_only=False, duration=16000):
        read('flag=>begin(flag)', background_only)
        wait(duration)

    def silent(label):
        assert read('events') == [], (label, read('events'))

    def once(background=False, elapsed=None):
        wait(1100)
        read('controller.tick()')
        messages = read('events')
        assert len(messages) == 2 and messages[1] == 'done', messages
        prefix = 'complete:' + ('后台' if background else '') + '任务已完成'
        assert messages[0].startswith(prefix), messages
        if elapsed is not None:
            assert f'耗时 {elapsed} 秒' in messages[0], messages

    for background_only in (False, True):
        start(background_only)
        draft.fill('下一条')
        wait(2500)
        silent('typing in foreground')
        read('window.away=true')
        draft.fill('')
        wait(1000)
        draft.fill('still queued')
        wait(1800)
        silent('stop replaced by send, background')
        draft.fill('')
        wait(1000)
        read('finish()')
        once(True)

    # A true finish is observable without deleting or reading a draft.
    start()
    draft.fill('保留草稿')
    wait(3000)
    silent('draft still present')
    read('finish()')
    once(elapsed=19)
    assert draft.input_value() == '保留草稿'

    start(True)
    draft.fill('draft')
    wait(1000)
    read('finish()')
    wait(1200)
    read('window.away=true;controller.tick()')
    silent('foreground finish must not leak into the background')

    start()
    read("permission.remove();swap(null)")
    wait(160)
    draft.fill('draft')
    wait(3000)
    silent('send with no permission indicator')
    draft.fill('')
    wait(1200)
    read('finish()')
    once()

    start()
    read('finish()')
    wait(250)
    read("permission.setAttribute('aria-disabled','true');swap('input-cancel-button')")
    wait(1500)
    silent('transient idle')
    read('finish()')
    once()

    start(duration=14900)
    read('finish()')
    wait(1200)
    silent('settling time must not count toward minimum duration')

    start(True)
    read('window.away=true')
    draft.fill('后台保留')
    wait(1400)
    silent('draft in background-only mode')
    read("permission.removeAttribute('aria-disabled')")
    once(True)

    # A disabled selector is visible even without either action button.
    start()
    read('swap(null)')
    wait(2300)
    silent('permission lock only')
    read('finish()')
    for _ in range(8):
        wait(100)
        read('controller.tick()')
    once()

    # A pending end must yield to approval, without labelling the card a finish.
    start()
    read('prefs.completionSound=false;finish()')
    wait(250)
    read("""() => {
      window.card=document.createElement('button')
      card.dataset.testid='inline-permission-card'
      document.querySelector('main').append(card)
    }""")
    wait(1300)
    assert read('events') == ['approval:需要你的确认 / 审批'], read('events')
    read("events.length=0;prefs.completionSound=true;card.remove();swap('input-cancel-button')")
    wait(900)
    silent('resumed after approval')
    read('finish()')
    once()

    start()
    read("window.pane=document.querySelector('main');pane.remove()")
    wait(1500)
    silent('missing chat pane')
    read("document.body.prepend(pane)")
    wait(1100)
    read('finish()')
    once()

    start()
    draft.fill('draft')
    read("""history.replaceState(null,'','/two');controller.tick()""")
    wait(18000)
    read('swap(null);finish()')
    wait(1200)
    silent('disabled permission on another route cannot start a task')

    for initial, after in (
        ('', 'window.away=true'),
        ('window.away=true', 'window.away=false'),
        ('window.away=window.blocked=true', 'window.blocked=false'),
        ('window.away=true', 'window.blocked=true'),
        ('window.away=true', "history.replaceState(null,'','/three')"),
    ):
        start(True)
        if initial:
            read(initial)
        read('finish()')
        wait(210)
        read(after)
        wait(1000)
        silent((initial, after))

    for end in ('controller.dispose()', 'prefs.completionEnabled=false;controller.tick()'):
        start()
        read('finish()')
        wait(180)
        read(end)
        wait(1200)
        silent(end)

    read('controller.dispose()')
    print('PASS queued typing, draft retention, foreground/background, remount, duration, approval, route and disposal')


if __name__ == '__main__':
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw, pw.chromium.launch(
        channel='msedge', headless=True, args=['--mute-audio', '--disable-background-networking']
    ) as browser:
        with browser.new_context(offline=True, service_workers='block') as context:
            context.route('http*://**', lambda route: route.abort())
            run(context.new_page(), Path(__file__).resolve().parents[1])
