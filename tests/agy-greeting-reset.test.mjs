import assert from 'node:assert/strict';
import test from 'node:test';
import { createHomeGreeting } from '../agy/home-greeting.js';

function greeting(text) {
  const attrs = new Map();
  return {
    nodeType: 1,
    tagName: 'H1',
    childNodes: [{ nodeType: 3, nodeValue: text }],
    getAttribute: k => attrs.get(k) ?? null,
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: k => attrs.delete(k)
  };
}

function setup(t) {
  let current = greeting('欢迎回来，林默。');
  let notify;
  const pane = { querySelector: sel => sel === '[data-testid="home-greeting"]' ? current : null };
  const doc = { querySelector: sel => sel === '[data-main-content-body]' ? pane : null };
  class FakeObserver {
    constructor(cb) { notify = cb; }
    observe() {}
    disconnect() { notify = null; }
  }
  const ctrl = createHomeGreeting({ doc, Observer: FakeObserver });
  t.after(() => ctrl.dispose());
  const line = () => current.getAttribute('data-lv-agy-line');
  ctrl.sync(true);
  assert.match(line(), /^Dr\. 林默，/);
  return {
    line,
    sync: ctrl.sync,
    replace(text) { current = greeting(text); },
    update(text) {
      current.childNodes[0].nodeValue = text;
      notify();
    }
  };
}

test('a nameless replacement greeting forgets the previous name', t => {
  const { replace, sync, line } = setup(t);
  replace('很高兴见到您。');
  sync(true);
  assert.match(line(), /^Doctor，/);
});

test('an async text update without a name resets the greeting immediately', t => {
  const { update, sync, line } = setup(t);
  update('很高兴见到您。');
  assert.match(line(), /^Doctor，/);
  sync(true);
  assert.match(line(), /^Doctor，/);
});

test('custom name survives nameless text and node changes until cleared', t => {
  const { replace, update, sync, line } = setup(t);
  sync(true, '阿泽');
  update('很高兴见到您。');
  assert.match(line(), /^Dr\. 阿泽，/);
  replace('很高兴见到您。');
  sync(true, '阿泽');
  assert.match(line(), /^Dr\. 阿泽，/);
  sync(true, '');
  assert.match(line(), /^Doctor，/);
});
