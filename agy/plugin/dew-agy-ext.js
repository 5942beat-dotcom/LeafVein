(() => {
  'use strict'
  const EXT_KEY = Symbol.for('rhine.dew.ext.v1')

  const DEFAULT_EXT = Object.freeze({
    bodyFont: 'default',
    codeFont: 'default',
    fontScale: 100,
    chatBacking: 0,
    codeBacking: 0,
    completionEnabled: false,
    completionMinSec: 15,
    completionBackgroundOnly: true,
    completionSound: false,
    completionVolume: 30,
    quietHoursEnabled: false,
    quietHoursStart: 1320,
    quietHoursEnd: 480,
    overviewAvoidance: 'avoid',
    planTier: 'auto',
    muelsyseGreeting: true,
    greetingName: '',
    activeTab: 'workspace'
  })

  const PLAN_TIER_OPTIONS = Object.freeze({
    auto: '自动',
    free: 'Free',
    pro: 'Pro',
    ultra: 'Ultra',
    team: 'Team'
  })

  const BODY_FONT_PRESETS = Object.freeze({
    default: '默认',
    yahei: '雅黑',
    noto: '思源',
    wenkai: '文楷',
    pingfang: '苹方'
  })
  const CODE_FONT_PRESETS = Object.freeze({
    default: '默认',
    cascadia: 'Cascadia',
    jetbrains: 'JB Mono',
    sarasa: '更纱'
  })
  const TAB_DEFS = Object.freeze([
    Object.freeze({ id: 'workspace', idx: '01', label: '工作区' }),
    Object.freeze({ id: 'appearance', idx: '02', label: '外观排版' }),
    Object.freeze({ id: 'alerts', idx: '03', label: '提醒开屏' })
  ])
  const QUIET_PRESETS = Object.freeze([
    Object.freeze({ startMinute: 1320, endMinute: 480, label: '22:00–08:00' }),
    Object.freeze({ startMinute: 1380, endMinute: 420, label: '23:00–07:00' }),
    Object.freeze({ startMinute: 0, endMinute: 480, label: '00:00–08:00' }),
    Object.freeze({ startMinute: 720, endMinute: 840, label: '12:00–14:00' })
  ])

  const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
  const step5 = (v, lo, hi, fb) => Number.isFinite(v) ? Math.round(clampNum(v, lo, hi) / 5) * 5 : fb

  function normalizeExt(raw) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
    const pick = (k, list, fb) => {
      const v = Object.getOwnPropertyDescriptor(src, k)?.value
      return typeof v === 'string' && list.includes(v) ? v : fb
    }
    const bool = (k, fb) => {
      const v = Object.getOwnPropertyDescriptor(src, k)?.value
      return typeof v === 'boolean' ? v : fb
    }
    const intRange = (k, lo, hi, fb) => {
      const v = Object.getOwnPropertyDescriptor(src, k)?.value
      return Number.isInteger(v) && v >= lo && v <= hi ? v : fb
    }
    const minSec = Object.getOwnPropertyDescriptor(src, 'completionMinSec')?.value
    return {
      bodyFont: pick('bodyFont', Object.keys(BODY_FONT_PRESETS), DEFAULT_EXT.bodyFont),
      codeFont: pick('codeFont', Object.keys(CODE_FONT_PRESETS), DEFAULT_EXT.codeFont),
      fontScale: step5(Object.getOwnPropertyDescriptor(src, 'fontScale')?.value, 90, 125, DEFAULT_EXT.fontScale),
      chatBacking: step5(Object.getOwnPropertyDescriptor(src, 'chatBacking')?.value, 0, 100, DEFAULT_EXT.chatBacking),
      codeBacking: step5(Object.getOwnPropertyDescriptor(src, 'codeBacking')?.value, 0, 100, DEFAULT_EXT.codeBacking),
      completionEnabled: bool('completionEnabled', DEFAULT_EXT.completionEnabled),
      completionMinSec: [15, 30, 60].includes(minSec) ? minSec : DEFAULT_EXT.completionMinSec,
      completionBackgroundOnly: bool('completionBackgroundOnly', DEFAULT_EXT.completionBackgroundOnly),
      completionSound: bool('completionSound', DEFAULT_EXT.completionSound),
      completionVolume: intRange('completionVolume', 0, 100, DEFAULT_EXT.completionVolume),
      quietHoursEnabled: bool('quietHoursEnabled', DEFAULT_EXT.quietHoursEnabled),
      quietHoursStart: intRange('quietHoursStart', 0, 1439, DEFAULT_EXT.quietHoursStart),
      quietHoursEnd: intRange('quietHoursEnd', 0, 1439, DEFAULT_EXT.quietHoursEnd),
      overviewAvoidance: pick('overviewAvoidance', ['avoid', 'keep'], DEFAULT_EXT.overviewAvoidance),
      planTier: pick('planTier', Object.keys(PLAN_TIER_OPTIONS), DEFAULT_EXT.planTier),
      muelsyseGreeting: bool('muelsyseGreeting', DEFAULT_EXT.muelsyseGreeting),
      greetingName: (() => {
        const v = Object.getOwnPropertyDescriptor(src, 'greetingName')?.value
        return typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 24) : ''
      })(),
      activeTab: pick('activeTab', ['workspace', 'appearance', 'alerts'], DEFAULT_EXT.activeTab)
    }
  }

  const EXT_CSS = [
    '.menu .content.agy-tabbed{padding:0;display:flex;flex-direction:column;overflow:hidden}',
    '.agy-settings-tabs{flex:none;padding:9px 18px 8px;background:var(--paper);border-bottom:1px solid var(--line)}',
    '.agy-tabs-rail{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px;padding:3px;border-radius:5px;background:var(--field)}',
    '.agy-tabs-rail>button{position:relative;min-width:0;min-height:30px;padding:0 4px;gap:5px;font:inherit;font-size:12.5px;font-weight:500;letter-spacing:.02em;color:var(--muted);background:transparent;border:0;border-radius:3px;cursor:pointer}',
    '.agy-tabs-rail>button:hover{color:var(--ink);background:transparent}',
    '.agy-tabs-rail>button[aria-selected=true],.agy-tabs-rail>button[aria-selected=true]:hover{background:var(--solid);color:var(--on);font-weight:600}',
    '.agy-tabs-rail>button[aria-selected=true]::after{content:"";position:absolute;bottom:0;left:7px;width:15px;height:2px;background:var(--accent);pointer-events:none}',
    '.agy-tab-idx{font:500 10px/1 var(--mono);letter-spacing:.04em;opacity:.62}',
    '.agy-tabs-rail>button[aria-selected=true] .agy-tab-idx{opacity:.82}',
    '@media(forced-colors:none){.agy-tabs-rail>button[aria-selected=true]:focus-visible{outline-color:var(--on)}}',
    '.agy-tabs-rail>button:focus-visible,.agy-settings-panel:focus-visible{outline:2px solid var(--outline);outline-offset:-2px}',
    '.agy-settings-panel{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:12px 20px 15px;color:var(--ink);background:var(--paper)}',
    '.agy-settings-panel[hidden]{display:none!important}',
    '.agy-tier-badge{display:inline-flex;align-items:center;gap:4px;padding:0 5px;height:16px;margin-left:6px;border-radius:3px;border:1px solid var(--line);background:var(--paper);color:var(--ink);font:600 10px/14px var(--mono);letter-spacing:.08em;vertical-align:middle}',
    '.agy-tier-badge::before{content:"";width:4px;height:4px;flex:none;background:var(--olive)}',
    '.agy-tier-badge[hidden]{display:none!important}',
    '.agy-tier-row{display:flex;align-items:center;gap:6px;margin-top:8px;padding-top:6px;border-top:1px dashed color-mix(in srgb,var(--line) 85%,transparent);font-size:11px;color:var(--muted)}',
    '.agy-tier-row .tabs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));flex:1;background:var(--paper);padding:2px}',
    '.agy-tier-row .tabs button{min-height:22px;padding:0 2px;font-size:10.5px}',
    '.usage-line{grid-template-columns:minmax(0,1fr) 36px minmax(92px,auto)}',
    '.usage-line b[data-alert=critical]{color:#d9534f}',
    '.usage-line b[data-alert=warning]{color:var(--accent)}',
    '.agy-fold{margin:2px 0}',
    '.agy-fold-head{display:flex;align-items:center;gap:6px;min-height:33px}',
    '.agy-fold-head .agy-fold-toggle{padding:0 5px 0 4px;margin-left:-4px;gap:7px;justify-content:flex-start;min-height:28px;font-size:13.5px;color:var(--ink)}',
    '.agy-fold-head .agy-fold-toggle svg{width:16px;height:16px;color:var(--muted)}',
    '.agy-fold-head .agy-fold-toggle span{font-size:11.5px;color:var(--muted)}',
    '.agy-fold-head .agy-fold-toggle::after{content:"";width:5px;height:5px;margin:-2px 0 0 1px;border:solid var(--muted);border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}',
    '.agy-fold-head .agy-fold-toggle[aria-expanded=true]::after{margin-top:2px;transform:rotate(225deg)}',
    '.agy-fold-head .agy-mini-btn{margin-left:auto;min-height:26px;padding:0 6px;font-size:12px;border:0;background:transparent;color:var(--outline);border-radius:3px}',
    '.agy-fold-head .agy-mini-btn:hover{background:var(--hover)}',
    '.agy-fold-head input[type=checkbox]{margin:0 0 0 4px;width:33px;height:18px;flex:none;position:relative;cursor:pointer;appearance:none;border:1px solid color-mix(in srgb,var(--muted) 55%,transparent);background:var(--field);border-radius:4px}',
    '.agy-fold-head input[type=checkbox]::before{content:"";display:block;position:absolute;width:12px;height:12px;left:2px;top:2px;border-radius:2px;background:var(--muted)}',
    '.agy-fold-head input[type=checkbox]:checked{background:var(--solid);border-color:var(--solid)}',
    '.agy-fold-head input[type=checkbox]:checked::before{transform:translateX(15px);background:var(--on)}',
    '.agy-fold-body{margin:4px 0 8px 27px;padding:8px 10px;background:var(--field);border-left:2px solid var(--olive);border-radius:0 4px 4px 0;display:grid;gap:7px;font-size:12px}',
    '.agy-fold-body[hidden]{display:none!important}',
    '.agy-fold-body .tabs{background:var(--paper)}',
    '.agy-fold-body .quiet-presets{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}',
    '@media(max-width:400px){.agy-fold-body .quiet-presets{grid-template-columns:repeat(2,minmax(0,1fr))}}',
    '.agy-fold-body .tabs button{min-height:25px;font-size:11.5px;padding:0 3px}',
    '.agy-fold-body .switch{min-height:28px;font-size:12.5px}',
    '.agy-fold-body .row{margin-top:0;gap:8px;font-size:12px}',
    '.agy-fold-body .row>label:first-child{width:auto;min-width:56px;color:var(--muted)}',
    '.agy-fold-body .row .num{width:38px;text-align:right;font:12px var(--mono);color:var(--ink)}',
    '.agy-typo-block{display:grid;gap:8px;margin-top:4px}',
    '.agy-typo-label{font-size:12px;color:var(--muted);margin-bottom:3px;display:flex;align-items:center;justify-content:space-between}',
    '.agy-typo-block .tabs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr))}',
    '.agy-typo-block .tabs.code-fonts{grid-template-columns:repeat(4,minmax(0,1fr))}',
    '.agy-typo-block .tabs button{min-height:27px;font-size:11.5px;padding:0 2px}',
    '.agy-slider-row{display:flex;align-items:center;gap:8px;font-size:12px}',
    '.agy-slider-row label{width:64px;flex:none;color:var(--muted)}',
    '.agy-slider-row input[type=range]{flex:1;min-width:40px;height:24px;appearance:none;background:none;cursor:pointer;margin:0}',
    '.agy-slider-row span{width:38px;text-align:right;font:12px var(--mono);color:var(--ink)}',
    '.agy-health-list{display:grid;gap:4px;font-size:11.5px}',
    '.agy-health-item{display:flex;justify-content:space-between;gap:8px;padding:2px 0;border-bottom:1px dashed color-mix(in srgb,var(--line) 80%,transparent)}',
    '.agy-health-item:last-child{border-bottom:0}',
    '.agy-health-item b{font-family:var(--mono);font-weight:600}',
    '.agy-health-item b[data-level=warn]{color:var(--accent)}',
    '.agy-health-item b[data-level=ok]{color:var(--olive)}',
    '.agy-hotkey-grid{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;font-size:11.5px;color:var(--muted);padding-top:4px}',
    '.agy-hotkey-grid kbd{margin:0;color:var(--ink);font:11px var(--mono);background:var(--paper);border:1px solid var(--line);border-radius:3px;padding:0 5px;justify-self:start}',
    '.agy-ext-toast{position:fixed;right:18px;bottom:64px;z-index:2147483001;max-width:min(320px,calc(100vw - 32px));padding:10px 14px;border-radius:7px;background:var(--paper);color:var(--ink);border:1px solid var(--line);border-left:3px solid var(--olive);box-shadow:var(--shadow);font-size:12.5px;line-height:1.45;pointer-events:auto}',
    '.menu .agy-ext-toast{position:absolute;pointer-events:none;bottom:5px;left:10px;right:78px;max-width:none;padding:5px 9px;box-shadow:none}',
    '.agy-ext-toast[data-kind=approval]{border-left-color:var(--accent)}',
    '.agy-name-row{display:flex;align-items:center;gap:8px;margin:2px 0 6px 27px;font-size:12px;color:var(--muted)}',
    '.agy-name-row label{flex:none}',
    '.agy-name-row input{flex:1;min-width:0;height:27px;padding:0 8px;border:1px solid var(--line);border-radius:4px;background:var(--field);color:var(--ink);font:inherit;font-size:12px;outline:none}',
    '.agy-name-row input:focus{border-color:var(--outline)}',
    '.agy-name-row[hidden]{display:none!important}'
  ].join('\n')

  function createSettingsTabs({ doc = document, container, initialTab = 'workspace', onChange } = {}) {
    const ids = TAB_DEFS.map(t => t.id)
    const norm = id => ids.includes(id) ? id : 'workspace'
    let current = norm(initialTab), disposed = false
    const list = doc.createElement('div')
    list.className = 'agy-settings-tabs'
    const rail = doc.createElement('div')
    rail.className = 'agy-tabs-rail'
    rail.setAttribute('role', 'tablist')
    rail.setAttribute('aria-label', '晨露设置分组')
    list.appendChild(rail)
    const entries = new Map()
    for (const { id, idx, label } of TAB_DEFS) {
      const tab = doc.createElement('button')
      tab.type = 'button'
      tab.id = 'lv-agy-tab-' + id
      const code = doc.createElement('span')
      code.className = 'agy-tab-idx'
      code.textContent = idx
      tab.append(code, label)
      tab.setAttribute('role', 'tab')
      tab.setAttribute('aria-controls', 'lv-agy-panel-' + id)
      const panel = doc.createElement('div')
      panel.id = 'lv-agy-panel-' + id
      panel.className = 'agy-settings-panel'
      panel.setAttribute('role', 'tabpanel')
      panel.setAttribute('aria-labelledby', tab.id)
      panel.tabIndex = 0
      const click = () => select(id, { focus: true })
      const keydown = e => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return
        const i = ids.indexOf(current)
        let next = null
        if (e.key === 'ArrowRight') next = ids[(i + 1) % ids.length]
        else if (e.key === 'ArrowLeft') next = ids[(i + ids.length - 1) % ids.length]
        else if (e.key === 'Home') next = ids[0]
        else if (e.key === 'End') next = ids[ids.length - 1]
        if (!next) return
        e.preventDefault()
        select(next, { focus: true })
      }
      tab.addEventListener('click', click)
      tab.addEventListener('keydown', keydown)
      rail.appendChild(tab)
      entries.set(id, { tab, panel, click, keydown })
    }
    const render = () => {
      rail.setAttribute('data-active', current)
      list.setAttribute('data-active', current)
      for (const [id, { tab, panel }] of entries) {
        const active = id === current
        tab.setAttribute('aria-selected', String(active))
        tab.tabIndex = active ? 0 : -1
        panel.hidden = !active
      }
    }
    render()
    container.classList.add('agy-tabbed')
    container.appendChild(list)
    for (const { panel } of entries.values()) container.appendChild(panel)
    function select(id, { focus = false, silent = false } = {}) {
      if (disposed) return current
      const next = norm(id)
      const changed = next !== current
      current = next
      if (changed) {
        render()
        const activePanel = entries.get(current)?.panel
        if (activePanel) activePanel.scrollTop = 0
      }
      if (focus) entries.get(current)?.tab.focus({ preventScroll: true })
      if (changed && !silent) onChange?.(current)
      return current
    }
    function dispose() {
      if (disposed) return
      disposed = true
      for (const { tab, panel, click, keydown } of entries.values()) {
        tab.removeEventListener('click', click)
        tab.removeEventListener('keydown', keydown)
        panel.remove()
      }
      list.remove()
      entries.clear()
      container.classList.remove('agy-tabbed')
    }
    return {
      panel: id => entries.get(norm(id))?.panel,
      select,
      active: () => current,
      dispose
    }
  }

  // The composer shares the main pane with the transcript. An inherited
  // font on that pane can invalidate AGY's cached editor height.
  const outsideInput = ':not(:where(.surface-composer,.surface-composer *,[contenteditable=true],[contenteditable=true] *))'
  // AGY sets families on nested paragraphs and syntax tokens too. Keep its
  // defaults until a preset is selected, and keep prose off code and controls.
  const message = ':is([data-markdown-root],[data-testid="agent-response"],[data-testid="user-message"],[data-testid="user-message-content"],.agy-user-bubble)'
  const mono = ':is(pre,code,kbd,samp,.font-mono)'
  const readable = outsideInput + ':not(:where(button,button *,[role="button"],[role="button"] *,[role="dialog"] *,[aria-hidden="true"],[aria-hidden="true"] *))'
  const localFamilies = {
    yahei: '"Microsoft YaHei UI","Microsoft YaHei"',
    noto: '"Source Han Sans SC","Noto Sans SC"',
    wenkai: '"LXGW WenKai","LXGW WenKai Screen"',
    pingfang: '"PingFang SC"',
    cascadia: '"Cascadia Mono"',
    jetbrains: '"JetBrains Mono"',
    sarasa: '"Sarasa Mono SC","Sarasa Mono Slab SC"'
  }
  async function hasLocalFont(id) {
    if (typeof FontFace !== 'function' || !Object.hasOwn(localFamilies, id)) return
    // Check the selected preset locally without registering or downloading fonts.
    const source = localFamilies[id].split(',').map(name => 'local(' + name + ')').join(',')
    try {
      await new FontFace('DewPresetCheck', source).load()
      return true
    } catch { return false }
  }
  function bodyRule(id, fallback) {
    const stack = localFamilies[id] + ',' + fallback
    const scope = '[data-main-content-body][data-lv-agy-body-font="' + id + '"] ' + message
    const prose = ':is(p,li,blockquote,dt,dd,h1,h2,h3,h4,h5,h6,td,th,span,a,em,strong,b,i,.select-text,.markdown,.prose)'
    return ':is(' + scope + ',' + scope + ' ' + prose + '):not(' + mono + ',' + mono + ' *)' + readable + '{font-family:' + stack + '!important}'
  }
  function codeRule(id, fallback) {
    const stack = localFamilies[id] + ',' + fallback
    const scope = '[data-main-content-body][data-lv-agy-code-font="' + id + '"] ' + message + ' ' + mono
    return ':is(' + scope + ',' + scope + ' :is(span,div,.token,.select-text))' + readable + '{font-family:' + stack + '!important;letter-spacing:0}'
  }
  const READING_CSS = [
    bodyRule('yahei', '"Segoe UI",system-ui,sans-serif'),
    bodyRule('noto', '"Microsoft YaHei UI",sans-serif'),
    bodyRule('wenkai', '"Kaiti SC","Microsoft YaHei UI",serif'),
    bodyRule('pingfang', '"HarmonyOS Sans SC","Microsoft YaHei UI",sans-serif'),
    codeRule('cascadia', 'Consolas,ui-monospace,monospace'),
    codeRule('jetbrains', '"Cascadia Mono",Consolas,monospace'),
    codeRule('sarasa', '"Cascadia Mono",Consolas,monospace'),
    '[data-main-content-body][data-lv-agy-font-scale="true"] [data-markdown-root][data-rhine-dew-scaled]' + outsideInput + '{font-size:calc(var(--rhine-dew-native-size) * var(--rhine-dew-scale))}',
    '[data-main-content-body][data-lv-agy-chat-backing="true"] :is([data-testid="agent-response"],[data-testid="user-message"])' + outsideInput + '{border-radius:10px;background-color:color-mix(in srgb,var(--card,var(--background,Canvas)) var(--lv-agy-chat-backing),transparent)}',
    '[data-main-content-body][data-lv-agy-code-backing="true"] pre' + outsideInput + '{background-color:color-mix(in srgb,var(--vscode-textCodeBlock-background,var(--card,Canvas)) var(--lv-agy-code-backing),transparent)}'
  ].join('\n')

  function createReadingSurface({ doc = document, styleId = 'rhine-dew-reading-css' } = {}) {
    let style = doc.getElementById(styleId)
    if (!style) {
      style = doc.createElement('style')
      style.id = styleId
      style.textContent = READING_CSS
      ;(doc.head || doc.documentElement).appendChild(style)
    }
    let root = null, disposed = false
    const managedAttrs = [
      'data-lv-agy-body-font', 'data-lv-agy-code-font', 'data-lv-agy-font-scale',
      'data-lv-agy-chat-backing', 'data-lv-agy-code-backing'
    ]
    const managedVars = [
      '--lv-agy-font-scale', '--lv-agy-chat-backing', '--lv-agy-code-backing'
    ]
    managedVars.push('--rhine-dew-scale')
    const measured = new Map()
    let ext = normalizeExt({}), restoreRoot
    function capture(node, attrs, vars) {
      const hadStyle = node.hasAttribute('style')
      const saved = attrs.map(k => [k, node.getAttribute(k)])
      const values = vars.map(k => [k, node.style.getPropertyValue(k), node.style.getPropertyPriority(k)])
      return () => {
        for (const [k, v] of saved) v === null ? node.removeAttribute(k) : node.setAttribute(k, v)
        for (const [k, v, prio] of values) v ? node.style.setProperty(k, v, prio) : node.style.removeProperty(k)
        if (!hadStyle && !node.style.length) node.removeAttribute('style')
      }
    }
    function syncText() {
      const nodes = ext.fontScale === 100 || root === doc.documentElement ? [] :
        [...root.querySelectorAll('[data-markdown-root]')].filter(n =>
          !n.closest('.surface-composer,[contenteditable=true]') && !n.parentElement?.closest('[data-markdown-root]'))
      const live = new Set(nodes)
      for (const [node, restore] of measured) {
        if (!live.has(node)) { restore(); measured.delete(node) }
      }
      // Read native sizes before writing any overrides. Never scale nested roots twice.
      const fresh = nodes.filter(n => !measured.has(n))
      const sizes = fresh.map(n => doc.defaultView.getComputedStyle(n).fontSize)
      fresh.forEach((n, i) => {
        if (!(parseFloat(sizes[i]) > 0)) return
        measured.set(n, capture(n, ['data-rhine-dew-scaled'], ['--rhine-dew-native-size']))
        n.style.setProperty('--rhine-dew-native-size', sizes[i])
        n.setAttribute('data-rhine-dew-scaled', '')
      })
    }
    function apply(raw) {
      if (disposed) return
      ext = normalizeExt(raw)
      sync()
    }
    function sync() {
      if (disposed) return
      const target = doc.querySelector('[data-main-content-body]') || doc.documentElement
      if (root !== target) {
        restoreRoot?.()
        root = target
        restoreRoot = capture(root, managedAttrs, managedVars)
      }
      const pairs = {
        '--lv-agy-font-scale': ext.fontScale + '%',
        '--rhine-dew-scale': String(ext.fontScale / 100),
        '--lv-agy-chat-backing': ext.chatBacking + '%',
        '--lv-agy-code-backing': ext.codeBacking + '%'
      }
      const attrs = {
        'data-lv-agy-body-font': ext.bodyFont,
        'data-lv-agy-code-font': ext.codeFont,
        'data-lv-agy-font-scale': String(ext.fontScale !== 100),
        'data-lv-agy-chat-backing': String(ext.chatBacking > 0),
        'data-lv-agy-code-backing': String(ext.codeBacking > 0)
      }
      for (const [k, v] of Object.entries(pairs)) {
        if (root.style.getPropertyValue(k) !== v) root.style.setProperty(k, v)
      }
      for (const [k, v] of Object.entries(attrs)) {
        if (root.getAttribute(k) !== v) root.setAttribute(k, v)
      }
      syncText()
    }
    function dispose() {
      if (disposed) return
      disposed = true
      for (const restore of measured.values()) restore()
      measured.clear()
      restoreRoot?.()
      root = null
      doc.getElementById(styleId)?.remove()
    }
    return { apply, sync, dispose }
  }

  // Layout presets (leafLayoutModel v1 schema)
  const makeLayer = (o = {}) => Object.freeze({
    x: o.x ?? 0, y: o.y ?? 0, size: o.size ?? 100, opacity: o.opacity ?? 100, show: o.show ?? true
  })
  const makeLayout = (o = {}) => Object.freeze({
    v: 1, protect: o.protect ?? true, pair: o.pair ?? true,
    portrait: makeLayer(o.portrait), logo: makeLayer(o.logo), meter: makeLayer(o.meter)
  })
  const PRESETS = Object.freeze([
    Object.freeze({ id: 'classic', label: '经典双侧', layout: makeLayout() }),
    Object.freeze({ id: 'overview-friendly', label: '概览避让', layout: makeLayout({ portrait: { y: 160, size: 82, opacity: 95 } }) }),
    Object.freeze({ id: 'focus-meters', label: '左侧仪表', layout: makeLayout({ portrait: { show: false } }) }),
    Object.freeze({ id: 'portrait-only', label: '极简立绘', layout: makeLayout({ logo: { show: false }, meter: { show: false } }) })
  ])
  const cloneLayout = l => ({
    v: 1, protect: l.protect, pair: l.pair,
    portrait: { ...l.portrait }, logo: { ...l.logo }, meter: { ...l.meter }
  })
  const sameLayout = (a, b) => {
    if (!a || !b || a.v !== b.v || a.protect !== b.protect || a.pair !== b.pair) return false
    for (const k of ['portrait', 'logo', 'meter']) {
      for (const f of ['x', 'y', 'size', 'opacity', 'show']) {
        if (a[k]?.[f] !== b[k]?.[f]) return false
      }
    }
    return true
  }
  const layoutPresets = Object.freeze({
    list: () => PRESETS.map(p => ({ id: p.id, label: p.label, layout: cloneLayout(p.layout) })),
    apply: (id, cur) => {
      const p = PRESETS.find(item => item.id === id)
      if (!p) return null
      const out = cloneLayout(p.layout)
      if (cur && typeof cur === 'object' && cur.v === 1) {
        if (typeof cur.protect === 'boolean') out.protect = cur.protect
        if (typeof cur.pair === 'boolean') out.pair = cur.pair
      }
      return out
    },
    detect: layout => PRESETS.find(p => sameLayout(layout, p.layout))?.id || 'custom'
  })

  // Overview collision avoidance
  function boxRect(rect) {
    if (!rect) return null
    const { width, height } = rect
    if (width !== undefined && (!Number.isFinite(width) || width <= 0)) return null
    if (height !== undefined && (!Number.isFinite(height) || height <= 0)) return null
    const left = rect.left ?? rect.x ?? 0, top = rect.top ?? rect.y ?? 0
    const right = rect.right ?? left + width, bottom = rect.bottom ?? top + height
    if (![left, top, right, bottom].every(Number.isFinite) || right <= left || bottom <= top) return null
    return { left, top, right, bottom, width: right - left, height: bottom - top }
  }
  function computeOverviewAvoidance({ paneBounds, overviewRect, portraitRect, mode = 'avoid' } = {}) {
    const p = boxRect(paneBounds), o = boxRect(overviewRect), r = boxRect(portraitRect)
    const out = { collides: false, overlapArea: 0, shiftY: 0, hidePortrait: false, mode: mode === 'keep' ? 'keep' : 'avoid' }
    if (!p || !o || !r) return out
    const w = Math.min(p.right, o.right, r.right) - Math.max(p.left, o.left, r.left)
    const h = Math.min(p.bottom, o.bottom, r.bottom) - Math.max(p.top, o.top, r.top)
    if (w <= 0 || h <= 0) return out
    out.collides = true
    out.overlapArea = w * h
    if (out.mode === 'avoid') {
      const needed = o.bottom + 8 - r.top
      const room = Math.max(0, p.bottom - 8 - r.bottom)
      out.shiftY = Math.round(Math.min(needed, room))
      out.hidePortrait = out.shiftY < needed - 24 && h > r.height * 0.5
    }
    return out
  }

  // Quota intelligence (dual pool: Gemini + 3P)
  const FIVE_H = 5 * 3600000, WEEKLY = 7 * 86400000
  const quotaIntel = Object.freeze({
    WINDOWS: Object.freeze({ '5h': FIVE_H, weekly: WEEKLY }),
    computePacing(remainingPercent, resetMs, windowMs, nowMs = Date.now()) {
      const rem = Number.isFinite(remainingPercent) ? clampNum(remainingPercent, 0, 100) / 100 : 1
      const usedRatio = 1 - rem
      if (!Number.isFinite(windowMs) || windowMs <= 0 || !Number.isFinite(resetMs) || !Number.isFinite(nowMs)) {
        return { elapsedRatio: 0, usedRatio, delta: usedRatio, status: 'unavailable' }
      }
      const until = resetMs - nowMs
      if (until <= 0 || until > windowMs + 120000) {
        return { elapsedRatio: clampNum(1 - until / windowMs, 0, 1), usedRatio, delta: 0, status: 'unavailable' }
      }
      const elapsedRatio = clampNum(1 - until / windowMs, 0, 1)
      const delta = usedRatio - elapsedRatio
      const status = Math.abs(delta) <= 0.04 ? 'balanced' : delta < 0 ? 'surplus' : 'fast'
      return { elapsedRatio, usedRatio, delta, status }
    },
    classifyAlert(remainingPercent) {
      if (!Number.isFinite(remainingPercent)) return 'normal'
      return remainingPercent <= 10 ? 'critical' : remainingPercent <= 20 ? 'warning' : 'normal'
    },
    formatResetCountdown(resetMs, nowMs = Date.now()) {
      if (!Number.isFinite(resetMs) || resetMs <= 0 || !Number.isFinite(nowMs)) return ''
      const left = resetMs - nowMs
      if (left < -60000) return ''
      if (left < 60000) return '即将重置'
      const days = Math.floor(left / 86400000)
      const hours = Math.floor((left % 86400000) / 3600000)
      const mins = Math.floor((left % 3600000) / 60000)
      if (days) return days + ' 天' + (hours ? ' ' + hours + ' 小时' : '') + '后重置'
      if (hours) return hours + ' 小时' + (mins ? ' ' + mins + ' 分' : '') + '后重置'
      return mins + ' 分后重置'
    },
    suggestPoolSwitch(rows) {
      // rows: [gemini5h, geminiWeekly, p3_5h, p3_weekly] each [pct, resetSec] | null
      if (!Array.isArray(rows)) return { shouldSwitch: false }
      for (const [gi, pi, label] of [[0, 2, '5 小时'], [1, 3, '本周']]) {
        const g = rows[gi]?.[0], p = rows[pi]?.[0]
        if (Number.isFinite(g) && g <= 20 && Number.isFinite(p) && p >= 50) {
          return { shouldSwitch: true, fromPool: gi === 0 ? 'gemini-5h' : 'gemini-weekly', toPool: pi === 2 ? '3p-5h' : '3p-weekly', reason: 'Gemini ' + label + '额度仅剩 ' + g + '%，第三方池仍有 ' + p + '% 可切换备用。' }
        }
      }
      return { shouldSwitch: false }
    }
  })

  // Quiet hours
  const fmtMin = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
  const quietHours = Object.freeze({
    PRESETS: QUIET_PRESETS,
    formatWindow: (s, e) => fmtMin(s) + '–' + fmtMin(e),
    isInWindow(startMinute, endMinute, nowMs = Date.now()) {
      if (startMinute === endMinute) return false
      const d = new Date(nowMs)
      const cur = d.getHours() * 60 + d.getMinutes()
      return startMinute < endMinute ? (cur >= startMinute && cur < endMinute) : (cur >= startMinute || cur < endMinute)
    },
    isBlocked(ext, snoozeUntilMs = 0, nowMs = Date.now()) {
      if (snoozeUntilMs > nowMs) return true
      if (!ext?.quietHoursEnabled) return false
      return quietHours.isInWindow(ext.quietHoursStart, ext.quietHoursEnd, nowMs)
    }
  })

  // Pure-structure turn completion & approval alert controller (zero message text reads)
  let loadedClips = { voice: 'ja', complete: [], approval: [] }
  const setClips = next => {
    if (!next || typeof next !== 'object') return
    const voice = next.voice ?? 'ja'
    if (!['zh', 'ja', 'en'].includes(voice)) return
    const clips = list => Array.isArray(list) ? list.filter(v => typeof v?.dataUrl === 'string' && v.dataUrl) : []
    loadedClips = { voice, complete: clips(next.complete), approval: clips(next.approval) }
  }
  function createTurnCompletionController({
    readExt, readVoice = () => 'ja', isBlocked = () => false,
    isAudioBusy = () => false, onToast = () => {}
  } = {}) {
    let state = 'idle', routeKey = null, hasRoute = false, startedAt = null, disposed = false
    let approvalCard = null
    let sawPermissionLock = false, pendingEnd = null
    const cancelEnd = () => {
      if (pendingEnd) globalThis.clearTimeout(pendingEnd.timer)
      pendingEnd = null
    }
    const resetRun = () => {
      cancelEnd()
      state = 'idle'; startedAt = null; sawPermissionLock = false; stoppedByUser = false
    }
    let observer = null, observedRoot = null, lastStatus = '待机'
    // One approval can be open on this route. Completions are identical until
    // playback selects their voice, so keep a count instead of retaining routes.
    let waitingApproval = false, completions = 0
    let stoppedByUser = false
    // Capture the host's own Stop activation before it removes the button.
    // Do not read the composer or treat unrelated clicks as task controls.
    const onStop = event => {
      if (!event.isTrusted || startedAt === null || routeKey !== location.pathname) return
      const button = event.target?.closest?.('[data-main-content-body] [data-testid="input-cancel-button"]')
      if (button && !button.closest('[disabled],[aria-disabled="true"],[inert]')) stoppedByUser = true
    }
    let playback = null, holdTimer = null, audioPrefs = null
    const cursors = new Map()
    const busy = () => !!(playback || waitingApproval || completions)
    const clipCounts = () => loadedClips.voice === readVoice()
      ? { complete: loadedClips.complete.length, approval: loadedClips.approval.length }
      : { complete: 0, approval: 0 }
    const pickClip = item => {
      // Never announce a successful finish in place of an approval request.
      const pool = loadedClips.voice === item.voice && loadedClips[item.kind]
      if (!pool?.length) return null
      const key = item.voice + ':' + item.kind + (item.preview ? ':preview' : '')
      const index = (cursors.get(key) || 0) % pool.length
      cursors.set(key, index + 1)
      return pool[index]
    }
    const releaseAudio = item => {
      const audio = item.audio
      item.audio = null
      if (audio) {
        audio.onended = audio.onerror = null
        try { audio.pause(); audio.removeAttribute?.('src'); audio.load?.() } catch {}
      }
      if (item.last) item.last.onended = null
      if (item.context) { try { item.context.close()?.catch?.(() => {}) } catch {} }
      if (item.timeout != null) globalThis.clearTimeout?.(item.timeout)
    }
    const stopPlayback = () => {
      const item = playback
      playback = null
      if (item) releaseAudio(item)
    }
    const clearWait = () => {
      if (holdTimer != null) globalThis.clearTimeout?.(holdTimer)
      holdTimer = null
    }
    const clearSounds = () => {
      clearWait()
      waitingApproval = false
      completions = 0
      stopPlayback()
    }
    const checkPrefs = () => {
      const ext = readExt()
      const voice = readVoice()
      const volume = ext?.completionVolume ?? 30
      const enabled = !!ext?.completionEnabled, sound = !!ext?.completionSound
      if (audioPrefs && (voice !== audioPrefs.voice || enabled !== audioPrefs.enabled ||
          sound !== audioPrefs.sound)) clearSounds()
      audioPrefs = { voice, volume, enabled, sound }
      if (disposed || isBlocked() || volume <= 0) { clearSounds(); return false }
      if (playback && playback.volume !== volume) {
        playback.volume = volume
        const level = clampNum(volume / 100, 0, 1)
        if (playback.audio) playback.audio.volume = level
        if (playback.output) playback.output.gain.value = level
      }
      return true
    }
    const finish = item => {
      if (item !== playback) return
      stopPlayback()
      syncAudio()
    }
    const chimeFailed = item => {
      if (playback !== item) return
      if (item.preview) onToast('preview', '提示音未能播放，请检查音频输出和播放权限后重试。')
      finish(item)
    }
    const playChime = item => {
      if (!checkPrefs() || playback !== item) return
      try {
        const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext
        if (!Ctx) return chimeFailed(item)
        const ctx = item.context = new Ctx()
        if (ctx.state === 'suspended') ctx.resume()?.catch?.(() => chimeFailed(item))
        const t0 = ctx.currentTime
        const output = item.output = ctx.createGain()
        output.gain.value = clampNum(item.volume / 100, 0, 1)
        output.connect(ctx.destination)
        const gainVal = 0.055
        const freqs = item.kind === 'approval' ? [660, 990, 1320] : [740, 1110, 1480]
        for (let i = 0; i < freqs.length; i++) {
          const osc = ctx.createOscillator(), g = ctx.createGain()
          osc.type = 'sine'; osc.frequency.value = freqs[i]
          g.gain.setValueAtTime(0.0001, t0 + i * 0.04)
          g.gain.exponentialRampToValueAtTime(gainVal, t0 + i * 0.04 + 0.02)
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.04 + 0.55)
          osc.connect(g); g.connect(output)
          if (i === freqs.length - 1) {
            item.last = osc
            osc.onended = () => finish(item)
          }
          osc.start(t0 + i * 0.04); osc.stop(t0 + i * 0.04 + 0.6)
        }
        // A permanently suspended context must not block the next alert.
        item.timeout = globalThis.setTimeout?.(() => chimeFailed(item), 1800)
      } catch { chimeFailed(item) }
    }
    const play = (kind, preview) => {
      const item = playback = { ...audioPrefs, kind, preview }
      const clip = pickClip(item)
      if (!clip) return playChime(item)
      let audio
      const failed = () => {
        // Both error and a rejected play() may arrive, including after disposal.
        if (playback !== item || item.failed) return
        item.failed = true
        releaseAudio(item)
        if (!checkPrefs() || playback !== item) return
        if (isAudioBusy() || waitingApproval || (kind === 'approval' && !preview && state !== 'approval')) {
          finish(item)
        } else playChime(item)
      }
      try {
        audio = item.audio = new Audio(clip.dataUrl)
        audio.volume = clampNum(item.volume / 100, 0, 1)
        audio.onended = () => finish(item)
        audio.onerror = failed
        // Guard only startup. Once playing, let even a long custom clip finish.
        item.timeout = globalThis.setTimeout?.(failed, 10000)
        audio.play()?.then?.(() => {
          if (playback === item && !item.failed && item.timeout != null) {
            globalThis.clearTimeout?.(item.timeout); item.timeout = null
          }
        }, failed)
      } catch { failed() }
    }
    const syncAudio = () => {
      if (disposed) return
      if (!busy()) { clearWait(); return }
      if (!checkPrefs() || playback || !busy()) return
      if (isAudioBusy()) {
        if (holdTimer == null) holdTimer = globalThis.setTimeout?.(() => {
          holdTimer = null
          syncAudio()
        }, 200)
        return
      }
      clearWait()
      if (waitingApproval) {
        waitingApproval = false
        play('approval', false)
      } else if (completions) {
        completions--
        play('complete', false)
      }
    }
    const emit = (kind, elapsedMs, background) => {
      const ext = readExt()
      if (!ext?.completionEnabled) return
      if (ext.completionBackgroundOnly && !background) return
      if (isBlocked()) return
      const text = kind === 'approval' ? '需要你的确认 / 审批' : (background ? '后台任务已完成' : '任务已完成') + '（耗时 ' + Math.round(elapsedMs / 1000) + ' 秒）'
      lastStatus = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) + ' · ' + text
      onToast(kind, text)
      if (!checkPrefs() || !audioPrefs.enabled || !audioPrefs.sound) return
      if (kind === 'approval') waitingApproval = true
      else completions++
    }
    const readSnapshot = () => {
      const pane = document.querySelector('[data-main-content-body]')
      // AGY 2.43.1 inline permission controls. Never infer approval from modal state.
      const rendered = n => !n.closest('[hidden],[inert],[aria-hidden="true"]') &&
        n.getClientRects().length > 0 && getComputedStyle(n).visibility === 'visible'
      const visible = n => !n.closest('[disabled],[aria-disabled="true"]') && rendered(n)
      const cancel = !!pane && [...pane.querySelectorAll('[data-testid="input-cancel-button"]')].some(visible)
      // AGY replaces Stop with Send when a user types mid-turn. Only Stop
      // starts the clock. Track the permission lock without reading drafts.
      const tracking = startedAt !== null && routeKey === (location.pathname || '/')
      const permission = pane && (cancel || tracking) &&
        [...pane.querySelectorAll('[data-testid="permissions-selector-trigger"]')].find(rendered)
      const locked = permission && permission.matches('[aria-disabled="true"],[disabled]')
      const unlocked = sawPermissionLock && permission && !locked
      const queued = tracking && pane && !cancel && !unlocked &&
        [...pane.querySelectorAll('[data-testid="send-button"]')].some(visible)
      const busy = cancel || (tracking && (!pane || locked || queued))
      const card = [...document.querySelectorAll(
        '[data-testid="inline-permission-card"],[data-testid="subagent-approve"],[data-testid="computer-confirmation-card"]'
      )].find(visible)
      return {
        routeKey: location.pathname || '/',
        busy, locked,
        approvalOpen: !!card,
        card,
        hidden: document.hidden,
        focused: typeof document.hasFocus === 'function' ? document.hasFocus() : true
      }
    }
    const tick = (overrideSnap, end) => {
      if (disposed || (end && pendingEnd !== end)) return
      if (!overrideSnap && !readExt()?.completionEnabled) {
        resetRun(); hasRoute = false
        if (!approvalCard?.isConnected) approvalCard = null
        syncAudio()
        return
      }
      const snap = overrideSnap || readSnapshot()
      const now = Date.now()
      const ext = readExt()
      const minMs = (ext?.completionMinSec || 15) * 1000
      if (!hasRoute) { routeKey = snap.routeKey; hasRoute = true }
      else if (routeKey !== snap.routeKey) {
        routeKey = snap.routeKey; resetRun(); waitingApproval = false; approvalCard = null
      }
      if (!snap.approvalOpen) { waitingApproval = false; approvalCard = null }
      if (snap.busy || snap.approvalOpen) cancelEnd()
      if (snap.busy && startedAt === null) startedAt = now
      if (startedAt !== null && snap.locked) sawPermissionLock = true
      const elapsedMs = startedAt === null ? 0 : Math.max(0, now - startedAt)
      const background = !!snap.hidden || snap.focused === false
      if (snap.approvalOpen) {
        // The host can replace a card in one DOM mutation without an empty tick.
        // Track its element only. Never read the request text or arguments.
        const fresh = snap.card ? snap.card !== approvalCard : state !== 'approval'
        approvalCard = snap.card || null
        if (fresh) waitingApproval = false
        state = 'approval'
        if (fresh) emit('approval', elapsedMs, background)
      } else if (snap.busy) {
        state = 'running'
      } else if (!stoppedByUser && startedAt !== null && !overrideSnap && !end) {
        // Recheck live DOM once after a button remount. Repeated mutations
        // must neither postpone the check nor inflate the task duration.
        if (!pendingEnd) {
          const candidate = { elapsedMs, background, blocked: isBlocked() }
          pendingEnd = candidate
          candidate.timer = globalThis.setTimeout(() => tick(null, candidate), 600)
        }
      } else {
        const duration = end?.elapsedMs ?? elapsedMs
        const complete = !stoppedByUser && startedAt !== null && duration >= minMs && !end?.blocked
        resetRun()
        if (complete) emit('complete', duration, background && (end?.background ?? true))
      }
      syncAudio()
    }
    const attach = () => {
      if (disposed) return
      const root = document.body
      if (!root || root === observedRoot) return
      observer?.disconnect()
      observedRoot = root
      document.addEventListener('click', onStop, true)
      observer = new MutationObserver(() => tick())
      observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'aria-hidden', 'aria-disabled', 'inert', 'data-testid'] })
    }
    // Auditions are local to the open settings page. Never queue them
    // behind another clip or cancel a real approval/completion on close.
    const cancelPreview = () => {
      if (playback?.preview) { stopPlayback(); syncAudio() }
    }
    const preview = (kind = 'complete') => {
      if (disposed || !['approval', 'complete'].includes(kind) || !checkPrefs()) return
      const same = playback?.preview && playback.kind === kind
      cancelPreview()
      if (same) return
      if (busy() || isAudioBusy()) {
        onToast('preview', '正在播放其他声音，请稍后再试听。')
        return
      }
      onToast(kind, kind === 'approval' ? '试听 · 需要你的确认 / 审批' : '试听 · 后台任务已完成')
      if (!disposed) play(kind, true)
    }
    const dispose = () => {
      disposed = true
      if (observedRoot) document.removeEventListener('click', onStop, true)
      observer?.disconnect(); observer = null; observedRoot = null
      approvalCard = null
      resetRun()
      clearSounds()
    }
    return {
      tick, attach, preview, cancelPreview, syncAudio, busy, clipCounts, getLastStatus: () => lastStatus,
      hasClips: () => { const counts = clipCounts(); return counts.complete + counts.approval > 0 },
      dispose
    }
  }

  // Offline health & status summary (strictly non-sensitive)
  const sanitizeLine = s => String(s ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/[A-Za-z]:\\[^\s]+/g, '[已隐藏路径]').replace(/https?:\/\/\S+/g, '[已隐藏地址]').replace(/\s+/g, ' ').trim()
  function buildHealthCard(info = {}) {
    const num = v => Number.isFinite(v) && v >= 0 ? Math.round(v) : 0
    const ageMin = Number.isFinite(info.quotaAgeMs) && info.quotaAgeMs >= 0 ? Math.floor(info.quotaAgeMs / 60000) : null
    const qStatus = {
      off: '已关闭', waiting: '等待查询',
      ready: ageMin === null ? '缺少更新时间' : '正常（' + ageMin + ' 分前更新）',
      loading: '查询中', expired: '已过期', unavailable: '暂不可用', timeout: '查询超时',
      invalid: '数据无效', empty: '暂无数据', missing: '缺少组件', error: '查询失败'
    }
    const qText = Object.hasOwn(qStatus, info.quotaPhase) ? qStatus[info.quotaPhase] : '等待查询'
    const qLevel = info.quotaPhase === 'ready' && ageMin !== null ? 'ok' :
      (['loading', 'waiting', 'off'].includes(info.quotaPhase) ? 'idle' : 'warn')
    const items = [
      { key: 'wallpaper', label: '壁纸挂载', value: info.connected ? '已连接' : (info.wallpaperEnabled ? '未挂载' : '已关闭'), level: info.connected ? 'ok' : (info.wallpaperEnabled ? 'warn' : 'idle') },
      { key: 'canvases', label: '背景透传层', value: num(info.clearedCanvases) + ' 层', level: num(info.clearedCanvases) > 0 ? 'ok' : 'idle' },
      { key: 'gutters', label: '左右留白', value: num(info.leftGutter) + ' / ' + num(info.rightGutter) + ' px', level: 'idle' },
      { key: 'overview', label: '概览浮窗避让', value: info.overviewAvoided ? '避让中' : '未遮挡', level: info.overviewAvoided ? 'ok' : 'idle' },
      { key: 'quota', label: '额度状态', value: qText, level: qLevel },
      info.effectsOnly ? { key: 'clips', label: '任务提醒音', value: '内置提示音', level: 'idle' } :
      { key: 'clips', label: '完成语音包', value: info.hasClips ? '已就绪' : '未放入（柔和提示音兜底）', level: info.hasClips ? 'ok' : 'idle' }
    ]
    const overall = items.some(i => i.level === 'warn') ? 'warn' : (info.connected ? 'ok' : 'idle')
    const lines = ['晨露 · 莱茵生命 诊断摘要', ...items.map(i => '- ' + sanitizeLine(i.label) + '：' + sanitizeLine(i.value))]
    return { overall, items, text: lines.join('\n') }
  }

  // Plan tier detection (non-sensitive: reads only tier label, never email/token/ID)
  function normalizeTierLabel(raw) {
    const s = String(raw ?? '').trim()
    if (!s) return ''
    if (/ultra/i.test(s)) return 'Ultra'
    if (/team|enterprise|business/i.test(s)) return 'Team'
    if (/pro/i.test(s)) return 'Pro'
    if (/free|standard|individual/i.test(s)) return 'Free'
    return ''
  }
  function detectPlanTier(doc = globalThis.document) {
    try {
      const raw = globalThis.localStorage?.getItem('ag-quota-cache-v1')
      if (raw && raw.length < 100000) {
        const parsed = JSON.parse(raw)
        const label = normalizeTierLabel(parsed?.account?.tierLabel)
        if (label) return label
      }
    } catch {}
    try {
      const badge = doc?.querySelector?.('.ag-qb-tier-badge')
      const label = normalizeTierLabel(badge?.textContent)
      if (label) return label
    } catch {}
    return ''
  }
  function resolvePlanTier(prefTier = 'auto', doc = globalThis.document) {
    if (prefTier && prefTier !== 'auto' && Object.hasOwn(PLAN_TIER_OPTIONS, prefTier)) {
      return PLAN_TIER_OPTIONS[prefTier].toUpperCase()
    }
    const detected = detectPlanTier(doc)
    return detected ? detected.toUpperCase() : ''
  }

  // React-safe Muelsyse home greeting & native arch symbol suppressor
  const GREETING_CSS = [
    '[data-rhine-dew-hide-mark]{display:none!important}',
    '[data-rhine-dew-greeted]{font-size:0!important;line-height:0!important;color:transparent!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:9px!important;text-align:center!important}',
    '[data-rhine-dew-greeted]>*{display:none!important}',
    '[data-rhine-dew-greeted]::before{content:attr(data-rhine-dew-sub);display:inline-flex;align-items:center;gap:7px;font:600 10.5px/1.2 Consolas,"Cascadia Mono",ui-monospace,monospace;letter-spacing:.18em;color:var(--rhine-dew-greet-color);opacity:.56;white-space:nowrap}',
    '[data-rhine-dew-greeted]::after{content:attr(data-rhine-dew-line);display:block;font:500 clamp(20px,2.1vw,26px)/1.45 "Segoe UI","Microsoft YaHei UI","PingFang SC",system-ui,sans-serif;letter-spacing:.02em;color:var(--rhine-dew-greet-color);white-space:normal;max-width:min(680px,86vw)}'
  ].join('\n')
  const GREETING_POOLS = Object.freeze({
    morning: [
      who => who + '，早安呀～晨露还没散呢，今天想先忙哪一件？',
      who => who + '，来得正好。生态科刚整理完，我们从哪里开始？'
    ],
    afternoon: [
      who => who + '，午后好呀～晒了会儿太阳，接下来想让我帮什么忙？',
      who => who + '，欢迎回来。稍微喘口气，再一起推进下一项吧？'
    ],
    evening: [
      who => who + '，晚上好呀～温室的灯还亮着，今晚打算做些什么呢？',
      who => who + '，辛苦啦。把繁琐的事分我一点吧，接下来做什么？'
    ],
    night: [
      who => who + '，这么晚还在忙呀……别太勉强自己，我们先解决哪一件事？',
      who => who + '，夜深了呢～我陪你一起，做完这一段就早点休息吧？'
    ]
  })
  const NON_NAMES = /^(?:欢迎回来|很高兴.*|早上好|上午好|中午好|下午好|晚上好|夜深.*|你好|您好|嗨|哈喽|早安|午安|晚安|久违了|おかえりなさい|おはようございます|こんにちは|こんばんは|ようこそ|welcome(?:\s+back)?|good\s+(?:to\s+see\s+you|morning|afternoon|evening)|nice\s+to\s+see\s+you|hey(?:\s+there)?|hello|hi|there|doctor|everyone|friend|antigravity|what|where|how|ready)$/i;
  const CLAUSE_WORDS = /(?:什么|哪里|怎么|继续|开始|帮助|帮您|帮你|接下来|今天|今晚|这次|在不在|好不好|有没有|(?:[吗嗎呢]|ですか|ますか|ませんか|しょうか)$|^(?:are|can|could|would|do|did|will|shall)\s+(?:you|we|i)\b|\b(?:what|where|how|which|should|build|pick\s+up|next|help|working|ready|let'?s)\b)/i;
  const SKIP_TAGS = new Set(['SVG', 'STYLE', 'SCRIPT', 'NOSCRIPT', 'TEMPLATE']);

  // Match the full salutation first. A single regex for both fields can
  // backtrack and turn "again" or "to Antigravity" into a missing name.
  const GREETING_PREFIXES = [
    /^(?:早上好|上午好|中午好|下午好|晚上好|早安|午安|晚安|欢迎回来|很高兴(?:再次)?见到[您你]|你好|您好|嗨|哈喽|久违了)(?=[、,，.。!！?？:：\s]|$)/,
    /^(?:Good\s+(?:morning|afternoon|evening)|(?:Good|Nice)\s+to\s+see\s+you(?:\s+again)?|Welcome\s+back(?:\s+to\s+Antigravity)?|Hey(?:\s+there)?|Hello|Hi)(?=[、,，.。!！?？:：\s]|$)/i,
    /^(?:おかえりなさい|おはようございます|こんにちは|こんばんは|ようこそ)(?=[、,，.。!！?？:：\s]|$)/
  ];
  const AFTER_GREETING = /^[、,，!！\s]+((?:Dr\.)?[^、,，.。!！?？:：\n]{1,30})(?=[、,，.。!！?？:：\n]|$)/i;
  const GREETING_PATTERNS = [
    // Leading name before punctuation
    /^((?:Dr\.)?[^、,，.。!！?？:：\n]{1,30})[、,，!！]\s*\S/i,
    // Trailing name before end punctuation
    /[、,，]\s*((?:Dr\.)?[^、,，.。!！?？:：\n]{1,30})[?？!！.。]\s*$/i
  ];

  function cleanName(raw) {
    return String(raw ?? '')
      .replace(/[\u200B-\u200D\uFEFF\x00-\x1f\x7f]/g, '')
      .replace(/\s+/g, ' ')
      .replace(/[.,!?、，。！？:：\s]+$/g, '')
      .trimStart()
      .replace(/^Dr(?:\.\s*|\s+|$)/i, '');
  }

  function plausibleName(raw) {
    const candidate = cleanName(raw);
    if (!candidate || candidate.length > 24) return '';
    if (NON_NAMES.test(candidate) || CLAUSE_WORDS.test(candidate)) return '';
    if (candidate.split(/\s+/).length >= 4) return '';
    return candidate;
  }

  function isPlausibleName(raw) {
    return Boolean(plausibleName(raw));
  }

  function readGreetingText(node) {
    if (!node) return '';
    const parts = [];
    const walk = cur => {
      if (!cur) return;
      if (cur.nodeType === 3) {
        parts.push(cur.nodeValue || '');
        return;
      }
      if (cur.nodeType !== 1) return;
      const tag = String(cur.tagName || cur.nodeName || '').toUpperCase();
      if (SKIP_TAGS.has(tag)) return;
      const kids = cur.childNodes || cur.children || [];
      for (const child of kids) walk(child);
    };
    walk(node);
    return parts.join('');
  }

  function extractUserName(rawText) {
    const text = String(rawText ?? '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) return '';
    function nameFrom(match) {
      return match ? plausibleName(match[1].replace(/(?:さん|様)\s*$/, '')) : '';
    }
    for (const prefix of GREETING_PREFIXES) {
      const greeting = prefix.exec(text);
      if (!greeting) continue;
      const name = nameFrom(AFTER_GREETING.exec(text.slice(greeting[0].length)));
      if (name) return name;
      break;
    }
    for (const re of GREETING_PATTERNS) {
      const candidate = nameFrom(re.exec(text));
      if (candidate) return candidate;
    }
    return '';
  }

  function buildMuelsyseLine(name, hour, seed = 0) {
    const cleaned = cleanName(name)
    const who = cleaned ? 'Dr. ' + cleaned : 'Doctor'
    const pool = hour >= 5 && hour < 12 ? GREETING_POOLS.morning
      : hour >= 12 && hour < 18 ? GREETING_POOLS.afternoon
      : hour >= 18 && hour < 23 ? GREETING_POOLS.evening
      : GREETING_POOLS.night
    return pool[Math.abs(seed) % pool.length](who)
  }
  function readReadableColor(node, doc, pane) {
    const cs = getComputedStyle(node)
    const c = cs.color || ''
    if (c && c !== 'transparent' && !/^rgba\(\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*0\s*\)$/i.test(c)) return c
    const pRgb = pane ? getComputedStyle(pane).backgroundColor.match(/[\d.]+/g) : null
    const dark = pRgb && pRgb[3] !== '0'
      ? (.21 * pRgb[0] + .72 * pRgb[1] + .07 * pRgb[2] < 128)
      : !!doc.documentElement?.matches?.('.dark,[data-ag-theme-mode="dark"]')
    return dark ? '#e6e6e6' : '#22241f'
  }
  function createHomeGreeting({ doc = document, styleId = 'rhine-dew-greeting-css' } = {}) {
    let activeGreeting = null, visitCount = 0, disposed = false
    let activeName = '', activeRawText = '', activeSeed = 0, activeHour = 0
    let activeCustom = '', observer = null
    const hiddenMarks = new Set()
    function ensureStyle() {
      if (doc.getElementById(styleId)) return
      const style = doc.createElement('style')
      style.id = styleId
      style.textContent = GREETING_CSS
      ;(doc.head || doc.documentElement).appendChild(style)
    }
    function disconnectObserver() {
      observer?.disconnect()
      observer = null
    }
    function restore(removeStyle = false) {
      disconnectObserver()
      if (activeGreeting) {
        activeGreeting.removeAttribute('data-rhine-dew-greeted')
        activeGreeting.removeAttribute('data-rhine-dew-line')
        activeGreeting.removeAttribute('data-rhine-dew-sub')
        activeGreeting.style.removeProperty('--rhine-dew-greet-color')
        activeGreeting = null
      }
      for (const node of hiddenMarks) node.removeAttribute('data-rhine-dew-hide-mark')
      hiddenMarks.clear()
      if (removeStyle) doc.getElementById(styleId)?.remove()
    }
    function refreshColor(pane) {
      if (!activeGreeting) return
      const had = activeGreeting.hasAttribute('data-rhine-dew-greeted')
      if (had) activeGreeting.removeAttribute('data-rhine-dew-greeted')
      const color = readReadableColor(activeGreeting, doc, pane)
      if (had) activeGreeting.setAttribute('data-rhine-dew-greeted', '')
      if (activeGreeting.style.getPropertyValue('--rhine-dew-greet-color') !== color) {
        activeGreeting.style.setProperty('--rhine-dew-greet-color', color)
      }
    }
    function applyLine(name) {
      if (!activeGreeting) return
      activeName = name
      const line = buildMuelsyseLine(activeName, activeHour, activeSeed)
      if (activeGreeting.getAttribute('data-rhine-dew-line') !== line) {
        activeGreeting.setAttribute('data-rhine-dew-line', line)
      }
    }
    function recheckText() {
      if (!activeGreeting || disposed) return
      const rawText = readGreetingText(activeGreeting)
      if (rawText === activeRawText) return
      activeRawText = rawText
      const extracted = extractUserName(rawText)
      const desired = activeCustom || extracted
      if (desired !== activeName) applyLine(desired)
    }
    function hideArchMarks(greeting) {
      const splash = greeting.closest('[data-testid="home-splash-content"]') || greeting.parentElement
      if (!splash) return
      const gRect = greeting.getBoundingClientRect()
      if (!gRect.height) return
      for (const node of [...hiddenMarks]) {
        if (!node.isConnected) hiddenMarks.delete(node)
      }
      const svgs = splash.querySelectorAll('svg')
      for (const svg of svgs) {
        if (hiddenMarks.has(svg)) continue
        if (greeting.contains(svg) || svg.closest('.surface-composer,button,a,rhine-dew-settings,rhine-dew-print,rhine-dew-splash')) continue
        const parent = svg.parentElement
        if (hiddenMarks.has(parent)) continue
        const r = svg.getBoundingClientRect()
        if (r.height >= 24 && r.bottom <= gRect.top + 16) {
          let target = svg
          if (parent && parent !== splash && parent !== greeting.parentElement &&
              !parent.contains(greeting) && parent.querySelectorAll('svg').length === 1 &&
              !parent.querySelector('input,textarea,button,a') && !(parent.textContent || '').trim()) {
            target = parent
          }
          target.setAttribute('data-rhine-dew-hide-mark', '')
          hiddenMarks.add(target)
        }
      }
    }
    function sync(enabled = true, customName = '') {
      if (disposed || !enabled) { restore(false); return }
      const pane = doc.querySelector('[data-main-content-body]')
      const greeting = pane?.querySelector('[data-testid="home-greeting"]')
      if (!greeting) { restore(false); return }
      ensureStyle()
      activeCustom = cleanName(customName).slice(0, 24)
      if (greeting !== activeGreeting) {
        restore(false)
        const rawText = readGreetingText(greeting)
        const color = readReadableColor(greeting, doc, pane)
        const extracted = extractUserName(rawText)
        activeRawText = rawText
        activeSeed = visitCount++
        activeHour = new Date().getHours()
        activeGreeting = greeting
        greeting.style.setProperty('--rhine-dew-greet-color', color)
        greeting.setAttribute('data-rhine-dew-sub', 'RHINE LAB · ECOLOGICAL SECTION // RL-09')
        applyLine(activeCustom || extracted)
        greeting.setAttribute('data-rhine-dew-greeted', '')
        if (typeof globalThis.MutationObserver === 'function') {
          observer = new globalThis.MutationObserver(recheckText)
          observer.observe(greeting, { characterData: true, childList: true, subtree: true })
        }
      } else {
        recheckText()
        const desired = activeCustom || extractUserName(activeRawText)
        const hour = new Date().getHours()
        if (hour !== activeHour || desired !== activeName) {
          activeHour = hour
          applyLine(desired)
        }
        refreshColor(pane)
      }
      hideArchMarks(greeting)
    }
    function dispose() {
      disposed = true
      restore(true)
    }
    return { sync, restore, dispose }
  }

  const api = Object.freeze({
    version: 15,
    DEFAULT_EXT,
    BODY_FONT_PRESETS,
    CODE_FONT_PRESETS,
    PLAN_TIER_OPTIONS,
    TAB_DEFS,
    EXT_CSS,
    normalizeExt,
    createSettingsTabs,
    createReadingSurface,
    hasLocalFont,
    createHomeGreeting,
    readGreetingText,
    isPlausibleName,
    extractUserName,
    buildMuelsyseLine,
    layoutPresets,
    computeOverviewAvoidance,
    quotaIntel,
    quietHours,
    detectPlanTier,
    resolvePlanTier,
    setClips,
    createTurnCompletionController,
    buildHealthCard
  })
  globalThis[EXT_KEY] = api
  return true
})()
