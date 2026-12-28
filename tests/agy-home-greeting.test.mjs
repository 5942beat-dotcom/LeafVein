import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractUserName,
  isPlausibleName,
  readGreetingText,
  formatDoctorGreeting,
  createHomeGreeting
} from '../agy/home-greeting.js';

test('extractUserName handles Zh, En, Ja, multi-word, trailing, and Dr.-prefixed greetings', () => {
  const cases = [
    ['早上好，小明。', '小明'],
    ['嗨，Alice！今天想做点什么？', 'Alice'],
    ['欢迎回来，John Doe。', 'John Doe'],
    ['小明，很高兴见到您。接下来做什么？', '小明'],
    ['What should we build today, Alice?', 'Alice'],
    ['Good to see you again, Bob!', 'Bob'],
    ['Welcome back, Dr. Carol.', 'Carol'],
    ['Welcome back, Dr Carol.', 'Carol'],
    ['Hello, Dr.Carol!', 'Carol'],
    ['Good morning, Drew!', 'Drew'],
    ['Welcome back, Drake.', 'Drake'],
    ['Drake, welcome back!', 'Drake'],
    ['What should we build today, Drew?', 'Drew'],
    ['おかえりなさい、アリスさん。', 'アリス'],
    ['\u200B欢迎回来，林默！', '林默'],
    ['很高兴见到您。接下来做什么？', ''],
    ['Hey there, what should we build today?', ''],
    ['Welcome back. Where should we pick up?', ''],
    ['早上好，今天想做点什么？', '']
  ];
  for (const [input, expected] of cases) {
    assert.equal(extractUserName(input), expected, `Failed for: ${input}`);
  }
});

test('English greetings without names fall back to Doctor', () => {
  for (const greeting of ['Good to see you again', 'Nice to see you again', 'Welcome back to Antigravity']) {
    for (const ending of ['', '!', '.', '。', '?']) {
      const name = extractUserName(greeting + ending);
      assert.equal(name, '');
      assert.match(formatDoctorGreeting(name), /^Doctor，/);
    }
    assert.equal(extractUserName(greeting + ', Drew Smith!'), 'Drew Smith');
  }
  assert.equal(extractUserName('Good to see you, Ada!'), 'Ada');
  assert.equal(extractUserName('Welcome back, Drake!'), 'Drake');
  assert.equal(extractUserName('Hello, Again!'), 'Again');
});

test('isPlausibleName rejects greeting phrases, clauses, and overly long strings', () => {
  assert.equal(isPlausibleName('Alice'), true);
  assert.equal(isPlausibleName('John Doe'), true);
  assert.equal(isPlausibleName('Dr. Bob'), true);
  assert.equal(isPlausibleName('欢迎回来'), false);
  assert.equal(isPlausibleName('what should we build'), false);
  assert.equal(isPlausibleName('One Two Three Four'), false);
  assert.equal(isPlausibleName('A'.repeat(25)), false);
});

test('readGreetingText ignores svg title/desc and scripts', () => {
  const node = {
    nodeType: 1,
    tagName: 'H1',
    childNodes: [
      { nodeType: 1, tagName: 'SVG', childNodes: [{ nodeType: 1, tagName: 'TITLE', childNodes: [{ nodeType: 3, nodeValue: 'Antigravity' }] }] },
      { nodeType: 1, tagName: 'SPAN', childNodes: [{ nodeType: 3, nodeValue: '欢迎回来，小明。' }] },
      { nodeType: 1, tagName: 'SCRIPT', childNodes: [{ nodeType: 3, nodeValue: 'ignored' }] }
    ]
  };
  assert.equal(readGreetingText(node), '欢迎回来，小明。');
  assert.equal(extractUserName(readGreetingText(node)), '小明');
});

test('formatDoctorGreeting adds Dr. prefix or falls back cleanly to Doctor', () => {
  assert.equal(formatDoctorGreeting('小明', { hour: 9 }), 'Dr. 小明，早安。今天想先从哪一项开始？');
  assert.equal(formatDoctorGreeting('Dr. 小明', { hour: 9 }), 'Dr. 小明，早安。今天想先从哪一项开始？');
  assert.equal(formatDoctorGreeting('', { hour: 9 }), 'Doctor，早安。今天想先从哪一项开始？');
});

test('formatDoctorGreeting preserves Dr-initial names and normalizes titles in custom greetings', () => {
  const options = { hour: 9, pools: { morning: ['Hello, {who}!'] } };
  assert.equal(formatDoctorGreeting('Drew', options), 'Hello, Dr. Drew!');
  assert.equal(formatDoctorGreeting('Drake', options), 'Hello, Dr. Drake!');
  assert.equal(formatDoctorGreeting('Dr Drew', options), 'Hello, Dr. Drew!');
  assert.equal(formatDoctorGreeting('Dr. Drake', options), 'Hello, Dr. Drake!');
  assert.equal(formatDoctorGreeting('', options), 'Hello, Doctor!');
});

test('createHomeGreeting updates on async text hydration, honors custom name, and cleans up', () => {
  let removedStyle = false;
  let observerCb = null;
  let disconnected = false;
  const attrs = new Map();
  const styles = new Map();
  const greeting = {
    nodeType: 1,
    tagName: 'H1',
    childNodes: [{ nodeType: 3, nodeValue: '很高兴见到您。' }],
    getAttribute: k => attrs.get(k) ?? null,
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: k => attrs.delete(k),
    hasAttribute: k => attrs.has(k),
    style: { removeProperty: k => styles.delete(k) }
  };
  const pane = { querySelector: sel => sel === '[data-testid="home-greeting"]' ? greeting : null };
  const doc = {
    getElementById: id => id === 'lv-agy-greeting-css' ? { remove: () => { removedStyle = true; } } : null,
    querySelector: sel => sel === '[data-main-content-body]' ? pane : null,
    createElement: () => ({ id: '', textContent: '' }),
    head: { appendChild: () => {} },
    documentElement: { appendChild: () => {} }
  };
  class FakeObserver {
    constructor(cb) { observerCb = cb; }
    observe() {}
    disconnect() { disconnected = true; }
  }

  let hour = 9;
  const ctrl = createHomeGreeting({ doc, now: () => new Date(2026, 0, 1, hour, 0), Observer: FakeObserver });
  ctrl.sync(true, '');
  assert.ok(attrs.get('data-lv-agy-line').startsWith('Doctor，'));

  // Async hydration fires MutationObserver immediately
  greeting.childNodes[0].nodeValue = '欢迎回来，林默。';
  observerCb();
  assert.ok(attrs.get('data-lv-agy-line').startsWith('Dr. 林默，'));

  // Custom call-sign overrides extracted name
  ctrl.sync(true, '阿泽');
  assert.ok(attrs.get('data-lv-agy-line').startsWith('Dr. 阿泽，'));

  const morning = attrs.get('data-lv-agy-line');
  hour = 21;
  ctrl.sync(true, '阿泽');
  assert.notEqual(attrs.get('data-lv-agy-line'), morning);
  hour = 9;
  ctrl.sync(true, '阿泽');
  assert.equal(attrs.get('data-lv-agy-line'), morning);

  // Turning off restores cleanly
  ctrl.sync(false);
  assert.equal(attrs.has('data-lv-agy-greeted'), false);
  assert.equal(disconnected, true);

  // Re-enable remembers last extracted name when custom is cleared
  ctrl.sync(true, '');
  assert.ok(attrs.get('data-lv-agy-line').startsWith('Dr. 林默，'));

  ctrl.dispose();
  assert.equal(removedStyle, true);
  assert.equal(attrs.size, 0);
});
