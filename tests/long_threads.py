"""Offline test for cached thread switching and reading preferences.

python tests/long_threads.py <Voice or Effects package directory>
The frame timings are for same-machine comparisons, not a fixed CI timeout.
"""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

import navigation as nav


PAGE = nav.SHELL + """
<style>article {transition:opacity 1s; animation-duration:2s; scroll-behavior:smooth}</style>
<script>
const tokens = '<span>name <em>value</em></span> '.repeat(12);
const reply = '<article data-message-author-role="assistant"><p>Example <strong>消息</strong></p>' +
    '<div data-markdown-text-style class="font-mono">Markdown</div>' +
    '<div data-response-annotation-conversation data-response-annotation-target>Annotation</div>' +
    '<pre><code>' + tokens + '</code></pre></article>';
for (const page of pages) {
  const thread = page.querySelector('.thread-scroll-container');
  thread.innerHTML = reply.repeat(240) +
    '<div data-local-conversation-user-anchor><div class="max-w-xl rounded-2xl text-start">Hello</div></div>' +
    '<div data-viewer-placement><pre><code>Preview</code></pre></div>' +
    '<div class="monaco-editor"><code>Editor</code></div>';
}
function reading() {
  const thread = current().querySelector('.thread-scroll-container');
  const style = s => getComputedStyle(thread.querySelector(s));
  const text = style('article:last-of-type p'), code = style('code');
  return {body:text.fontFamily, size:text.fontSize, code:code.fontFamily, codeSize:code.fontSize,
    mixed:style('[data-markdown-text-style]').fontFamily,
    panel:style('article').backgroundColor, block:style('pre').backgroundColor,
    nested:style('[data-response-annotation-target]').backgroundColor,
    anchor:style('[data-local-conversation-user-anchor]').backgroundColor,
    user:style('.rounded-2xl').fontFamily, userSize:style('.rounded-2xl').fontSize,
    bubble:style('.rounded-2xl').backgroundColor, height:thread.scrollHeight,
    tools:['[data-viewer-placement] code','.monaco-editor code'].map(s=>
      [style(s).fontFamily,style(s).fontSize,style(s).backgroundColor])};
}
async function switchThreads() {
  const tick = () => new Promise(requestAnimationFrame);
  const frames = [], samples = [];
  await tick();
  let last = performance.now();
  for (let i = 1; i <= 9; i++) {
    const start = last;
    select(i % 3);
    do {
      await tick();
      const now = performance.now();
      frames.push(now-last);
      if (last === start) samples.push(reading());
      last = now;
    } while (last-start < 240);
    samples.push(reading());
  }
  frames.sort((a,b)=>a-b);
  return {samples, p95:frames[Math.floor(frames.length*.95)], over50:frames.filter(t=>t>50).length};
}
</script>"""


def switches(page, label):
    expected = page.evaluate("reading()")
    result = page.evaluate("switchThreads()")
    for i, sample in enumerate(result["samples"]):
        assert sample == expected, (label, i, sample, expected)
    assert not page.locator('[data-app-shell-active-page="false"] [data-ds-part="message"]').count()
    print(f"{label}: 9 switches, P95 frame interval {result['p95']:.1f} ms, >50 ms {result['over50']}")
    return expected


def shared_threads(page, expected):
    # The desktop can keep several conversations below a single main.
    # Change lanes again before the normal toolbar refresh has settled.
    samples = page.evaluate("""async () => {
      const main = current(), lanes = pages.map(p => p.querySelector('.lane'));
      const result = [];
      for (const [i, lane] of lanes.entries()) {
        lane.dataset.appShellActivePage = String(i === 0);
        const editor = lane.querySelector('.composer-surface-chrome');
        editor.innerHTML = '<div class="_footer_fixture"></div>';
        if (i) { main.append(lane); pages[i].remove(); }
      }
      for (const index of [1, 2, 0, 2]) {
        lanes.forEach((lane, i) => lane.dataset.appShellActivePage = String(i === index));
        const lane = lanes[index];
        // The host can restore scroll synchronously, before public markers.
        const bubble = lane.querySelector('.rounded-2xl');
        const earlySize = getComputedStyle(bubble).fontSize;
        const earlyFont = getComputedStyle(bubble).fontFamily;
        await new Promise(requestAnimationFrame);
        const style = s => getComputedStyle(lane.querySelector(s));
        if (style('.rounded-2xl').fontSize !== earlySize || style('.rounded-2xl').fontFamily !== earlyFont)
          throw Error('Bubble text reflowed after scroll restoration');
        result.push([style('article p').fontFamily, style('.rounded-2xl').fontFamily,
          style('.rounded-2xl').fontSize, style('.rounded-2xl').backgroundColor,
          style('code').fontFamily, style('.composer-surface-chrome').fontFamily]);
      }
      return result;
    }""")
    assert samples == [[expected[k] for k in ("body", "user", "userSize", "bubble", "code", "body")]] * 4, samples
    page.wait_for_function("""() => document.querySelector(
        '.lane[data-app-shell-active-page=true] [data-ds-part=composer] > [data-ds-part=composer-toolbar]') &&
        !document.querySelector('.lane[data-app-shell-active-page=false] [data-ds-part]')""")


def check_font_restore(page, fixture, payload, initial, custom):
    key = "leafvein.typography.v1"
    legacy = dict(font="noto", monoFont="jetbrains", scale=120)
    page.evaluate("([k,v]) => localStorage.setItem(k,JSON.stringify(v))", [key, legacy])
    toggle = page.locator("#lv-font-enabled")

    def verify(active):
        assert toggle.is_checked() == active
        style = page.evaluate("reading()")
        for name in ("body", "user", "code", "mixed", "size", "codeSize", "height", "tools"):
            assert style[name] == (custom if active else initial)[name], (name, style)
        # A disabled preset must also leave the selector index, including on
        # the style-element fallback. Keep the host's stylesheet intact.
        assert page.evaluate("""() => {
          const state = window.__CODEX_DREAM_SKIN_STATE__;
          const sheet = state.styleSheet || state.styleNode.sheet;
          const css = Array.from(sheet.cssRules, r => r.cssText).join(' ');
          return ['--lv-reading-font', '--lv-reading-mono', 'data-dream-scale'].map(s => css.includes(s));
        }""") == [active] * 3

    def flip():
        page.locator("#lv-trigger").click()
        page.locator("#lv-tab-appearance").click()
        toggle.click()
        page.keyboard.press("Escape")
        toggle.wait_for(state="hidden")

    for mode in ("adopted", "style"):
        if mode == "style":
            page.add_init_script("window.CSSStyleSheet = undefined")
        nav.install(page, fixture, payload)
        assert page.evaluate("window.__CODEX_DREAM_SKIN_STATE__.styleMode") == mode
        verify(False)
        flip()
        verify(True)
        nav.install(page, fixture, payload)
        verify(True)
        flip()
        verify(False)
        stored = page.evaluate("k => JSON.parse(localStorage.getItem(k))", key)
        assert all(stored[k] == v for k, v in legacy.items()) and stored["fontEnabled"] is False
        nav.install(page, fixture, payload)
        verify(False)
        for flag in ("true", True, None):
            page.evaluate("""([key,flag]) => {
              if (flag == null) localStorage.removeItem(key);
              else {
                const prefs = JSON.parse(localStorage.getItem(key));
                localStorage.setItem(key, JSON.stringify({...prefs, fontEnabled:flag}));
              }
              window.dispatchEvent(new StorageEvent('storage', {key}));
            }""", [key, flag])
            verify(flag is True)
        assert page.evaluate("window.__CODEX_DREAM_SKIN_STATE__.cleanup()")
        assert page.evaluate("reading()")["body"] == initial["body"]
        page.evaluate("([k,v]) => localStorage.setItem(k,JSON.stringify(v))", [key, legacy])


def check_native_and_stale_controls(page, fixture, payload):
    # Starting with nonstandard host metrics catches a forced "default" CSS
    # size even if it happens to be 14 px in the regular fixture.
    key = "leafvein.typography.v1"
    alternate = fixture.with_name("native-size.html")
    alternate.write_text(PAGE.replace("font:14px/1.6", "font:17px/1.6"), encoding="utf8")
    page.goto(alternate.resolve().as_uri())
    original = page.evaluate("reading()")
    assert original["size"] == "17px"
    legacy = dict(font="noto", monoFont="jetbrains", scale=120)
    page.evaluate("([k,v]) => localStorage.setItem(k, JSON.stringify(v))", [key, legacy])
    nav.install(page, alternate, payload)
    before = page.evaluate("reading()")
    metrics = ("body", "code", "size", "codeSize", "user", "userSize", "mixed")
    assert all(before[k] == original[k] for k in metrics), (before, original)
    page.locator("#lv-trigger").click()
    page.locator("#lv-tab-appearance").click()
    toggle = page.locator("#lv-font-enabled")
    toggle.check()
    assert "Noto Sans SC" in page.evaluate("reading().body")
    # Another window has already persisted a change. Its asynchronous storage
    # event hasn't reached this window when the user next adjusts a panel.
    saved = page.locator("#lv-message").evaluate("""(control, key) => {
      const newer = {fontEnabled:false, font:'yahei', monoFont:'cascadia', scale:115, code:35};
      localStorage.setItem(key, JSON.stringify(newer));
      control.value = '25';
      control.dispatchEvent(new Event('input', {bubbles:true}));
      return JSON.parse(localStorage.getItem(key));
    }""", key)
    assert saved["fontEnabled"] is False and saved["font"] == "yahei", saved
    assert saved["message"] == 25 and saved["code"] == 35 and saved["scale"] == 115, saved
    assert not toggle.is_checked()
    native = page.evaluate("reading()")
    assert all(native[k] == original[k] for k in metrics), (native, original)
    toggle.check()
    assert page.locator("#lv-font-yahei").get_attribute("aria-pressed") == "true"
    assert page.locator("#lv-scale").input_value() == "115"
    assert "Cascadia" in page.evaluate("reading().code")
    page.locator("#lv-typography-reset").click()
    assert not toggle.is_checked()
    page.keyboard.press("Escape")
    assert not page.evaluate("renderErrors")
    print("PASS native metrics, stale control event, local opt-in and preserved panel settings")



def check(page, fixture, payload, edition):
    nav.install(page, fixture, payload)
    initial = switches(page, "default")
    assert initial["size"] == initial["codeSize"] == "14px"

    def ui(name):
        return page.locator("#lv-" + name)

    assert edition in ("voice", "effects")
    assert ui("typography-reset").count() == int(edition == "voice")
    assert ui("font-enabled").count() == int(edition == "voice")
    if edition == "voice":
        def appearance():
            ui("trigger").click()
            ui("tab-appearance").click()

        appearance()
        toggle = ui("font-enabled")
        assert not toggle.is_checked() and ui("font-noto").is_hidden() and ui("scale").is_hidden()
        toggle.check()
        ui("font-noto").click()
        ui("monoFont-jetbrains").click()
        ui("scale").press("End")
        ui("scale").press("ArrowLeft")
        ui("message").press("ArrowRight")
        ui("code").press("ArrowRight")
        assert ui("scale").get_attribute("aria-valuetext") == "120%"
        page.keyboard.press("Escape")
        ui("typography-reset").wait_for(state="hidden")
        custom = switches(page, "custom")
        assert "Noto Sans SC" in custom["body"] and custom["mixed"] == custom["body"]
        assert "JetBrains Mono" in custom["code"]
        assert custom["size"] == custom["codeSize"] == "16.8px"
        assert custom["user"] == custom["body"] and custom["userSize"] == custom["size"]
        assert custom["panel"] == custom["bubble"] != initial["panel"]
        assert custom["block"] != initial["block"] and custom["nested"] == initial["nested"]
        assert custom["anchor"] == initial["anchor"] and custom["tools"] == initial["tools"]
        appearance()
        toggle.uncheck()
        off = page.evaluate("reading()")
        for key in ("panel", "block", "bubble"):
            assert off[key] == custom[key]
        for key in ("body", "user", "code", "mixed", "size", "codeSize", "userSize", "height", "tools"):
            assert off[key] == initial[key], (key, off, initial)
        assert ui("font-controls").is_hidden() and ui("message").is_visible()
        toggle.press("Space")
        assert page.evaluate("reading()") == custom
        ui("typography-reset").click()
        assert not toggle.is_checked()
        page.keyboard.press("Escape")
        ui("typography-reset").wait_for(state="hidden")
        assert page.evaluate("reading()") == initial
    page.emulate_media(reduced_motion="reduce", forced_colors="active")
    page.wait_for_function("""() => {
      const style = getComputedStyle(current().querySelector('article'));
      return matchMedia('(forced-colors: active)').matches && style.scrollBehavior === 'auto' &&
             style.transitionDuration === '0s' && Number.parseFloat(style.animationDuration) === .00001;
    }""")
    assert switches(page, "reduced motion and forced colors")["size"] == initial["size"]
    if edition == "voice":
        page.emulate_media(reduced_motion="no-preference", forced_colors="none")
        page.evaluate("""() => {
          const key = 'leafvein.typography.v1';
          localStorage.setItem(key, JSON.stringify({fontEnabled:true, font:'noto', monoFont:'jetbrains',
            scale:120, message:5, code:5}));
          window.dispatchEvent(new StorageEvent('storage', {key}));
        }""")
        shared_threads(page, custom)
        assert not page.evaluate("renderErrors")
        check_native_and_stale_controls(page, fixture, payload)
        check_font_restore(page, fixture, payload, initial, custom)
    assert not page.evaluate("renderErrors")


if __name__ == "__main__":
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        base = Path(sys.argv[1]).resolve()
        fixture = Path(folder) / "long-threads.html"
        fixture.write_text(PAGE, encoding="utf8")
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 860}, reduced_motion="no-preference")
        page.context.set_offline(True)
        page.set_default_timeout(5000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        build = json.loads((base / "LeafVein.build.json").read_text(encoding="utf-8-sig"))
        check(page, fixture, nav.load(base, Path(folder), meter=False), build["edition"])
        assert not errors, errors
        browser.close()
