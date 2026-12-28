// SPDX-License-Identifier: MIT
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

export function isPlausibleName(raw) {
  return Boolean(plausibleName(raw));
}

export function readGreetingText(node) {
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

export function extractUserName(rawText) {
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

const DEFAULT_POOLS = Object.freeze({
  morning: ['{who}，早安。今天想先从哪一项开始？'],
  afternoon: ['{who}，午后好。接下来需要我协助什么？'],
  evening: ['{who}，晚上好。今晚想先推进哪一件事？'],
  night: ['{who}，夜深了。先解决哪一件，然后早点休息吧。']
});

export function formatDoctorGreeting(name, { hour = 9, seed = 0, pools = DEFAULT_POOLS } = {}) {
  const cleaned = cleanName(name);
  const who = cleaned ? `Dr. ${cleaned}` : 'Doctor';
  const bucket = hour >= 5 && hour < 12 ? 'morning'
    : hour >= 12 && hour < 18 ? 'afternoon'
    : hour >= 18 && hour < 23 ? 'evening'
    : 'night';
  const list = Array.isArray(pools?.[bucket]) && pools[bucket].length ? pools[bucket] : DEFAULT_POOLS[bucket];
  const tpl = list[Math.abs(seed) % list.length];
  return typeof tpl === 'function' ? tpl(who) : String(tpl).replaceAll('{who}', who);
}

const DEFAULT_CSS = [
  '[data-lv-agy-hide-mark]{display:none!important}',
  '[data-lv-agy-greeted]{font-size:0!important;line-height:0!important;color:transparent!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:9px!important;text-align:center!important}',
  '[data-lv-agy-greeted]>*{display:none!important}',
  '[data-lv-agy-greeted]::before{content:attr(data-lv-agy-sub);font:600 10.5px/1.2 Consolas,monospace;letter-spacing:.18em;color:var(--lv-agy-greet-color);opacity:.56}',
  '[data-lv-agy-greeted]::after{content:attr(data-lv-agy-line);font:500 clamp(20px,2.1vw,26px)/1.45 "Segoe UI","Microsoft YaHei UI",system-ui,sans-serif;color:var(--lv-agy-greet-color)}'
].join('\n');

export function createHomeGreeting({
  doc = globalThis.document,
  styleId = 'lv-agy-greeting-css',
  eyebrow = 'LEAFVEIN · WORKSPACE',
  pools = DEFAULT_POOLS,
  now = () => new Date(),
  Observer = globalThis.MutationObserver
} = {}) {
  let activeGreeting = null;
  let activeName = null;
  let activeCustom = '';
  let activeSeed = 0;
  let activeHour = 9;
  let visitCount = 0;
  let disposed = false;
  let observer = null;
  const hiddenMarks = new Set();

  function ensureStyle() {
    if (!doc?.getElementById || doc.getElementById(styleId)) return;
    const style = doc.createElement('style');
    style.id = styleId;
    style.textContent = DEFAULT_CSS;
    (doc.head || doc.documentElement)?.appendChild?.(style);
  }

  function disconnectObserver() {
    observer?.disconnect?.();
    observer = null;
  }

  function restore(removeStyle = false) {
    disconnectObserver();
    activeName = null;
    activeCustom = '';
    if (activeGreeting) {
      activeGreeting.removeAttribute('data-lv-agy-greeted');
      activeGreeting.removeAttribute('data-lv-agy-line');
      activeGreeting.removeAttribute('data-lv-agy-sub');
      activeGreeting.style?.removeProperty?.('--lv-agy-greet-color');
      activeGreeting = null;
    }
    for (const node of hiddenMarks) node.removeAttribute('data-lv-agy-hide-mark');
    hiddenMarks.clear();
    if (removeStyle) doc?.getElementById?.(styleId)?.remove?.();
  }

  function recheckText() {
    if (!activeGreeting || disposed) return;
    const name = activeCustom || extractUserName(readGreetingText(activeGreeting));
    const hour = now().getHours();
    if (name === activeName && hour === activeHour) return;
    activeHour = hour;
    const line = formatDoctorGreeting(name, { hour: activeHour, seed: activeSeed, pools });
    if (activeGreeting.getAttribute('data-lv-agy-line') !== line) {
      activeGreeting.setAttribute('data-lv-agy-line', line);
    }
    activeName = name;
  }

  function sync(enabled = true, customName = '') {
    if (disposed || !enabled) {
      restore(false);
      return;
    }
    const pane = doc?.querySelector?.('[data-main-content-body]');
    const greeting = pane?.querySelector?.('[data-testid="home-greeting"]');
    if (!greeting) {
      restore(false);
      return;
    }
    ensureStyle();
    if (greeting !== activeGreeting) {
      restore(false);
      activeSeed = visitCount++;
      activeGreeting = greeting;
      greeting.setAttribute('data-lv-agy-sub', eyebrow);
      greeting.setAttribute('data-lv-agy-greeted', '');
      if (typeof Observer === 'function') {
        observer = new Observer(recheckText);
        observer.observe(greeting, { characterData: true, childList: true, subtree: true });
      }
    }
    activeCustom = cleanName(customName).slice(0, 24);
    recheckText();
  }

  function dispose() {
    disposed = true;
    restore(true);
  }

  return { sync, restore, dispose };
}
