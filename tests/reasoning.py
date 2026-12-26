"""Offline reasoning text contrast regression for Issue #2.

python tests/reasoning.py [package-directory]
"""
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

from appearance_menu import CLEAN, PAGE, assert_tone
import navigation as nav


def fixture_html(native):
    # Model a host retaining native ink after the document theme changes.
    ink = '#dfdfdf' if native == 'dark' else '#252525'
    return PAGE + """
<style>
article {background-color:var(--app-color-background-surface,#fff)}
.markdown, .summary-entry, .ExpandedEntry-test, .CollapsedContentContainer-test {
    color:var(--fixture-ink)
}
button {color:inherit}
a {color:#297cca}
.summary-entry {--agent-activity-summary-color:var(--fixture-ink);color:var(--agent-activity-summary-color)}
.cadencedShimmer-test {--shimmer-text-secondary:var(--fixture-ink);--shimmer-contrast:#ffffffbf;
    color:var(--shimmer-text-secondary)!important}
.sweep {color:var(--shimmer-contrast)!important}
[class~="text-text/60"] {color:color-mix(in srgb,var(--fixture-ink) 60%,transparent)}
[class~="[&_*]:text-text/50"] * {color:color-mix(in srgb,var(--fixture-ink) 50%,transparent)}
</style>
<script>
const html=document.documentElement;
html.dataset.theme='NATIVE';
html.dataset.codexOs='win32';
const overlay=Object.assign(new EventTarget(),{visible:true});
Object.defineProperty(navigator,'windowControlsOverlay',{value:overlay});
html.style.setProperty('--fixture-ink','INK');
const lane=current().querySelector('.thread-scroll-container');
const thought='<div class="markdown" data-markdown-text-style="assistant-message" data-markdown-text-tone="tertiary">';
const article=lane.querySelector('article');
article.removeAttribute('data-message-author-role');
article.innerHTML=`
<div class="group/activity-header"><span class="text-size-chat">
  <span class="summary-entry activity-test sample">Elapsed</span>
  <span data-response-starting role="status" class="summary-entry activity-test">
    <span class="cadencedShimmer-test sample">Streaming <span class="sweep sample">Highlight</span></span>
  </span>
</span></div>
${thought}<p class="sample">Thought <span class="control semantic">Success</span></p>
  <pre style="color:#a070a0"><code class="control">Code</code></pre>
  <a class="control" href="#">Link</a>
</div>
<div class="text-text/60 [&_*]:text-text/50 break-words text-size-chat">
  <p class="sample">Local detail <strong class="sample">Bold</strong></p>
  <ul><li class="sample">List</li></ul>
</div>
<div data-workflow-expanded="true">
  <div class="CollapsedContentContainer-test"><div class="text-sm sample">Collapsed</div></div>
  <div class="ExpandedEntry-test">
    <button class="ExpandableEntryButton-test" aria-expanded="false">
      <span class="Shimmer-test sample" style="color:var(--fixture-ink)">Entry</span>
    </button>
  </div>
</div>
<div class="markdown control" data-markdown-text-style="assistant-message" data-markdown-text-tone="primary">Answer</div>
<div class="DesktopReasoning-test control" style="color:var(--fixture-ink)">Model menu</div>
<div data-response-annotation-conversation data-response-annotation-target class="markdown control">Other annotations</div>`;
const controls=['role="dialog"','role="menu"','role="listbox"','role="tooltip"','popover',
    'data-viewer-placement','data-browser-sidebar-browser-tab-id','data-artifact-generation-boundary',
    'data-app-block-preview','data-right-panel-composer-overlay-content','data-markdown-copy="code-block"',
    'class="xterm"','class="monaco-editor"','class="cm-editor"','class="composer-surface-chrome"',
    'data-message-author-role="user"','data-radix-popper-content-wrapper'];
const decoy=thought.replace('class="markdown"','class="markdown control"')+'Control</div>';
for(const attr of controls) lane.insertAdjacentHTML('beforeend','<div '+attr+'>'+decoy+'</div>');
lane.insertAdjacentHTML('beforeend','<pre>'+decoy+'</pre>');
document.querySelector('aside').innerHTML=decoy;
function inks(selector) {
    return [...document.querySelectorAll(selector)].map(el=>{
        const s=getComputedStyle(el);
        return [s.color,s.webkitTextFillColor];
    });
}
const originals=inks('.control'), nativeThoughts=inks('.sample');
</script>""".replace('NATIVE', native).replace('INK', ink)


CONTRAST = """el=>{
    // Composite translucent ink over the fixture's solid reading surface.
    const ctx=document.createElement('canvas').getContext('2d');
    function luminance(color){
        ctx.fillStyle=color;
        ctx.fillRect(0,0,1,1);
        const [r,g,b]=Array.from(ctx.getImageData(0,0,1,1).data,byte=>{
            const v=byte/255;
            return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;
        });
        return 0.2126*r+0.7152*g+0.0722*b;
    }
    const article=el.closest('article');
    const bg=luminance(getComputedStyle(article).backgroundColor);
    for(let node=el;node!==article;node=node.parentElement)
        ctx.globalAlpha*=Number(getComputedStyle(node).opacity);
    const fg=luminance(getComputedStyle(el).webkitTextFillColor);
    return (Math.max(fg,bg)+0.05)/(Math.min(fg,bg)+0.05);
}"""


def check(page, fixture, payload, native):
    # Explicit follow is the native baseline, including on a dark host.
    page.add_init_script("""localStorage.setItem('leafvein.appearance.v1',JSON.stringify({mode:'follow'}))""")
    nav.install(page, fixture, payload)
    root = page.locator('html')
    controls, thoughts = page.evaluate('[originals, nativeThoughts]')
    assert root.get_attribute('data-dream-ui') == 'wallpaper-only'
    assert page.evaluate("inks('.sample')") == thoughts
    other = 'light' if native == 'dark' else 'dark'
    page.locator('#lv-trigger').click()
    if page.locator('#lv-tab-appearance').count():
        page.locator('#lv-tab-appearance').click()
    assert page.locator('#lv-tone-follow').get_attribute('aria-pressed') == 'true'
    hint = page.locator('.tone-help')
    assert hint.is_hidden()

    # Exit while pinned to the opposite tone to exercise native restoration.
    for mode in (other, native, 'follow', other):
        button = page.locator('#lv-tone-' + mode)
        button.click()
        tone = native if mode == 'follow' else mode
        assert_tone(page, tone)
        assert button.get_attribute('aria-pressed') == 'true'
        assert root.get_attribute('data-theme') == tone
        assert root.get_attribute('data-dream-appearance') == (None if mode == 'follow' else mode)
        assert page.evaluate("inks('.control')") == controls
        if mode == 'follow':
            assert page.evaluate("inks('.sample')") == thoughts
        else:
            # New content arrives outside the final assistant message.
            page.evaluate("""() => {
                const entry=article.querySelector('button');
                entry.setAttribute('aria-expanded','true');
                entry.insertAdjacentHTML('afterend','<div class="ExpandedThoughtContent--new"><p class="sample">Detail</p></div>');
                article.insertAdjacentHTML('beforeend',thought+'<p class="sample">New</p></div>');
            }""")
            ratios = page.locator('.sample').evaluate_all('els=>els.map(' + CONTRAST + ')')
            assert len(ratios) == 11 and min(ratios) >= 4.5, (native, mode, ratios)
            page.evaluate("""() => {
                const entry=article.querySelector('button');
                entry.setAttribute('aria-expanded','false');
                entry.nextElementSibling.remove();
                article.lastElementChild.remove();
            }""")
        # Keep the native title bar transparent in every mode. Advice belongs
        # in the appearance menu only while the native ink would be hard to see.
        assert page.evaluate("getComputedStyle(html,'::after').content") == 'none'
        if mode == other:
            assert hint.is_visible()
            assert ('设为深色' if mode == 'dark' else '设为浅色') in hint.inner_text()
        else:
            assert hint.is_hidden()
    page.emulate_media(color_scheme=other)
    hint.wait_for(state='hidden')
    page.emulate_media(color_scheme=native, forced_colors='active')
    assert hint.is_hidden()
    page.emulate_media(forced_colors='none')
    hint.wait_for(state='visible')
    for os, visible in [('win32', False), ('darwin', True), ('win32', True)]:
        page.evaluate("""([os,visible])=>{
            html.dataset.codexOs=os;
            overlay.visible=visible;
            overlay.dispatchEvent(new Event('geometrychange'));
        }""", [os, visible])
        assert hint.is_visible() == (os == 'win32' and visible)
    page.evaluate("document.querySelector('aside').style.display='none'; current().style.left='0px'")
    for width in (360, 320, 290):
        page.set_viewport_size({'width':width,'height':520})
        assert hint.is_visible()
        assert page.locator('#lv-settings .content').evaluate('e=>e.scrollWidth<=e.clientWidth'), width
    page.evaluate(CLEAN)
    assert root.get_attribute('data-theme') == native
    assert root.get_attribute('data-dream-appearance') is None
    assert page.evaluate("inks('.control')") == controls
    assert page.evaluate("inks('.sample')") == thoughts
    assert not page.evaluate('window.renderErrors')


if __name__ == '__main__':
    base = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[1]
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        tmp = Path(temp)
        payload = nav.load(base, tmp)
        browser = pw.chromium.launch()
        for native in ('light', 'dark'):
            fixture = tmp / f'reasoning-{native}.html'
            fixture.write_text(fixture_html(native), encoding='utf8')
            page = browser.new_page(viewport={'width':1920, 'height':1032},
                                    color_scheme=native, reduced_motion='reduce')
            page.context.set_offline(True)
            page.set_default_timeout(4500)
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)[:200]))
            page.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
            check(page, fixture, payload, native)
            assert not errors, errors
            page.context.close()
            print('PASS reasoning contrast, boundaries and cleanup:', native)
        browser.close()
