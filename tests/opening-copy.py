"""Offline checks of the shared-preferences entry point. Arguments: package directory, evidence directory."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


MOUNT = """({css,edition,limited})=>{
    const ui=leafLayoutUI(document.querySelector('#mount'),css);
    const {el,button,root}=ui;
    const menu=el('dialog',root,'menu');menu.id='lv-settings';
    const card=el('section',menu,'dock');
    const head=el('header',card);
    ui.heading(head,'叶脉设置','lv-settings-title');
    menu.setAttribute('aria-labelledby','lv-settings-title');
    const body=el('div',card,'content');
    const panel=edition==='voice'?el('div',body):body;
    if(edition==='voice')panel.setAttribute('role','tabpanel');
    const reference=button(panel,'reference','窗口布局','tune',true);
    reference.className='action';
    el('div',panel,'caption','开屏动效');
    const tabs=el('div',panel,'tabs');
    const demo=window.demo={menu,panel,calls:[],saved:'trace',closed:0};
    for(const [value,label] of Object.entries({off:'关闭',trace:'双环',short:'6 秒',full:'14 秒'})){
        const item=button(tabs,'mode-'+value,label);
        item.onclick=()=>{demo.saved=value};
    }
    demo.ready=(...args)=>demo.calls.push(args);
    window.__leafVeinOpeningReady=demo.ready;
    const draft=document.querySelector('#draft');
    draft?.focus();
    demo.api=leafOpeningCopy(ui,panel,menu,{
        limited,edition,ready:()=>true,message:x=>demo.message=x,stopLanding(){},
        profile:{
          values:()=>({mode:demo.saved,landing:'new',volume:31}),
          preview:()=>({status:'preview',before:{mode:'trace'},after:{mode:'full'}}),
          save:()=>{demo.writes=(demo.writes??0)+1;return 'applied'}
        },
        close(){demo.closed++;menu.close()}
    });
    const foot=el('footer',card);
    button(foot,'done','完成').onclick=()=>menu.close();
    ui.trigger.onclick=()=>menu.showModal();
    if(!draft)menu.showModal();
}"""


def mount(frame, studio, edition, limited=False, fields=''):
    def read(path):
        return path.read_text(encoding='utf-8-sig')

    # An extracted package already contains its edition's settings stylesheet.
    overlay = studio.parent / 'editions' / 'Trilingual' / 'studio' / 'settings.css'
    settings = overlay if edition == 'voice' and overlay.is_file() else studio / 'settings.css'
    css = read(studio / 'layout.css') + '\n' + read(settings)
    frame.set_content(f'<!doctype html><html lang="zh-CN"><body><div id="mount"></div>{fields}</body></html>')
    frame.add_script_tag(content=read(studio / 'layout-ui.js'))
    frame.evaluate(MOUNT, dict(css=css, edition=edition, limited=limited))


def exercise(page, studio, proof, edition):
    page.clock.install()
    mount(page, studio, edition)

    def ui(name):
        return page.locator('#lv-' + name)

    api = "demo.api.api"
    def evaluate(operation):
        return page.evaluate(api+"."+operation)

    send = ui("preferences-send")
    check = ui("preferences-check")
    for control in (send, check):
        expect(control).to_be_visible()
        expect(control).to_be_enabled()
        assert control.evaluate("e=>e.scrollWidth<=e.clientWidth+2")
        control.evaluate("e=>e.click()")
    assert page.evaluate("demo.calls") == []
    assert not evaluate("checkPreferences()")
    check.click()
    assert page.evaluate("demo.calls.splice(0)") == [["preferences-check"]]
    page.clock.fast_forward(2201)
    assert not evaluate("checkPreferences()")
    check.click()
    assert evaluate("checkPreferences()")
    assert not evaluate("checkPreferences()")
    assert page.evaluate("demo.closed") == 1
    ui("trigger").click()
    page.locator(".menu .dock").screenshot(path=proof/("preferences-"+edition+".png"))
    send.click()
    target="{host:'codex',scope:'workspace',edition:'"+edition+"'}"
    assert evaluate("openPreferences("+target+")") == "review"
    prompt=page.locator("dialog:visible").filter(has=page.locator("button.primary"))
    prompt.locator("button.primary").evaluate("e=>e.click()")
    assert not evaluate("takePreferences()")
    prompt.locator("button.primary").click()
    result=evaluate("takePreferences()")
    assert result == dict(type='send',target=dict(host='agy',scope='daily',edition=edition),
                          changes=dict(mode='trace',landing='new',volume=31))
    assert not evaluate("takePreferences()")
    evaluate("preferencesDone('sent')")
    expect(prompt).to_have_count(0)
    ui("trigger").click()
    send.click()
    assert evaluate("openPreferences("+target+")") == "review"
    page.evaluate("demo.saved='off'")
    prompt.locator('button.primary').click()
    assert not evaluate("takePreferences()")
    prompt.get_by_role('button',name='关闭',exact=True).click()
    request="{target:"+target+",id:'"+"a"*32+"',changes:{mode:'full'}}"
    assert evaluate("preferencesPreview("+request+")") == "review"
    assert evaluate("commitPreferences('"+"a"*32+"',true)") == "deferred"
    closed = "()=>demo.calls.filter(([name])=>name.startsWith('preferences-closed:'))"
    assert page.evaluate(closed) == []
    prompt.get_by_role("button",name="稍后").click()
    expect(prompt).to_have_count(0)
    assert not page.evaluate("demo.writes")
    page.evaluate("demo.api.remove()")
    # The watcher now receives the id in the close event, even if teardown
    # happens before it could make another call into this document.
    assert page.evaluate(closed) == [['preferences-closed:' + 'a'*32]]
    assert not evaluate("checkPreferences()")


def drafts(page, studio, edition):
    page.clock.install()
    mount(page, studio, edition, fields='''
        <textarea id="draft">sample</textarea>
        <div id="rich" contenteditable="true"><p>sample<br></p></div>
        <div id="empty" contenteditable="true"><p><br></p></div>
    ''')
    request = dict(id='b'*32, target=dict(host='codex', scope='workspace', edition=edition),
                   changes=dict(mode='full'))
    draft = page.locator('#draft')
    rich = page.locator('#rich')
    empty = page.locator('#empty')

    def available():
        return page.evaluate('demo.api.api.canReviewPreferences()')

    def preview():
        return page.evaluate('r=>demo.api.api.preferencesPreview(r)', request)

    def protected(field):
        page.clock.fast_forward(2000)
        assert not available()
        assert preview() == 'busy'
        expect(field).to_be_focused()
        expect(page.locator('dialog:visible')).to_have_count(0)

    # The textarea already owned focus when the receiver mounted.
    protected(draft)
    page.evaluate('demo.calls.length=0')
    draft.blur()
    page.clock.fast_forward(150)
    assert available()
    assert ['preferences-awake'] in page.evaluate('demo.calls.splice(0)')

    # Neither click generates an input event. A trailing break is not enough
    # to classify a paragraph containing a draft as empty.
    rich.click()
    protected(rich)
    draft.click()
    protected(draft)
    draft.fill('')
    assert not available()
    page.clock.fast_forward(1500)
    assert available()

    empty.click()
    page.clock.fast_forward(1500)
    assert available()
    empty.dispatch_event('compositionstart')
    protected(empty)
    empty.dispatch_event('compositionend')
    assert not available()
    page.clock.fast_forward(1500)
    assert available()

    rich.click()
    protected(rich)
    page.locator('#lv-trigger').click()
    page.locator('#lv-preferences-check').click()
    assert page.evaluate('demo.api.api.checkPreferences()')
    assert available()
    assert preview() == 'review'
    expect(page.locator('dialog:visible')).to_have_count(1)
    assert not page.evaluate('demo.writes')
    page.evaluate('demo.api.remove()')


def restricted(page, studio):
    mount(page,studio,'voice',limited=True)
    for name in ("preferences-send","preferences-check"):
        expect(page.locator("#lv-"+name)).to_be_disabled()
    assert not page.evaluate("demo.calls.length")
    page.set_content("<iframe></iframe>")
    frame=page.frames[1]
    mount(frame,studio,"effects")
    frame.locator("#lv-preferences-check").click()
    assert frame.evaluate("window!==window.top && !demo.calls.length && !demo.api.api.checkPreferences()")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('package', type=Path)
    parser.add_argument('proof', type=Path)
    args = parser.parse_args()
    studio = args.package.resolve() / 'studio'
    proof = args.proof.resolve()
    proof.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, args=['--disable-background-networking','--mute-audio'])
        try:
            for case in ('effects', 'voice', 'restricted', 'draft-effects', 'draft-voice'):
                page = browser.new_page(viewport=dict(width=480, height=760), offline=True,
                                        service_workers='block', reduced_motion='reduce')
                errors = []
                page.set_default_timeout(4000)
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.on('request', lambda request: errors.append('unexpected request: ' + request.url))
                try:
                    if case == 'restricted':
                        restricted(page, studio)
                    elif case.startswith('draft-'):
                        drafts(page, studio, case.removeprefix('draft-'))
                    else:
                        exercise(page, studio, proof, case)
                    assert not errors, errors
                    print('PASS opening-copy', case)
                finally:
                    page.close()
        finally:
            browser.close()


if __name__ == '__main__':
    main()
