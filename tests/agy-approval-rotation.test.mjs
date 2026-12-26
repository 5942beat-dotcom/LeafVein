import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script, createContext, runInContext } from 'node:vm';

const plugin = new Script(
  readFileSync(new URL('../agy/plugin/dew-agy-ext.js', import.meta.url), 'utf8'),
  { filename: 'dew-agy-ext.js' },
);
const running = { routeKey: 'thread', busy: true, approvalOpen: false, hidden: true, focused: true };
const open = { ...running, approvalOpen: true };
const clips = (...ids) => ids.map(dataUrl => ({ dataUrl }));
const pack = (voice, ...approval) => ({
  voice, approval: clips(...approval), complete: clips(`${voice}-1`, `${voice}-2`),
});
const zh = pack('zh', 'F', 'G', 'I');

function harness(t, initial = zh) {
  let now = 1000;
  const playing = [], toasts = [];
  class Clock extends Date {
    constructor(ms = now) { super(ms); }
    static now() { return now; }
  }
  class Audio {
    constructor(src) { this.src = src; }
    play() {
      this.paused = false;
      playing.push(this);
      return Promise.resolve();
    }
    pause() { this.paused = true; }
  }
  const sandbox = createContext({ Audio, Date: Clock });
  plugin.runInContext(sandbox);
  const api = runInContext("globalThis[Symbol.for('rhine.dew.ext.v1')]", sandbox);
  api.setClips(initial);
  const prefs = { ...api.DEFAULT_EXT, completionEnabled: true, completionSound: true };
  const controller = api.createTurnCompletionController({
    readExt: () => prefs,
    readVoice: () => initial.voice,
    onToast: kind => toasts.push(kind),
  });
  t.after(controller.dispose);

  function complete() {
    controller.tick(running);
    now += 15000;
    controller.tick({ ...running, busy: false });
  }
  function end(id) {
    assert.deepEqual(playing.map(audio => audio.src), [id]);
    const audio = playing.shift();
    assert.equal(audio.paused, false, `${id} was interrupted`);
    audio.onended();
  }
  function idle() {
    assert.deepEqual(playing, []);
    assert.equal(controller.busy(), false);
  }
  return { ...controller, setClips: api.setClips, complete, end, idle, toasts };
}

test('Chinese approvals play F G I F once per newly opened card', t => {
  const h = harness(t);
  assert.deepEqual({ ...h.clipCounts() }, { complete: 2, approval: 3 });
  for (const id of ['F', 'G', 'I', 'F']) {
    h.tick(running);
    h.tick(open);
    h.tick(open);
    h.end(id);
    h.idle();
    h.tick(open);
    h.idle();
  }
  assert.deepEqual(h.toasts, Array(4).fill('approval'));
});

test('an atomic card replacement advances the rotation but content refreshes do not', t => {
  const h = harness(t);
  const first = { ...open, card: {} }, next = { ...open, card: {} };
  h.tick(first);
  h.tick({ ...first });
  h.tick(next);
  h.tick(next);
  h.end('F');
  h.end('G');
  h.idle();
  h.tick({ ...open, card: {} });
  h.end('I');
  assert.deepEqual(h.toasts, Array(3).fill('approval'));
});

test('previews and real approvals and completions advance independent cursors', t => {
  const h = harness(t);
  h.preview('approval');
  h.end('F');
  h.tick(open);
  h.end('F');
  h.preview('approval');
  h.end('G');
  h.preview('complete');
  h.end('zh-1');
  h.complete();
  h.end('zh-1');
  h.tick(open);
  h.end('G');
  h.complete();
  h.end('zh-2');
  h.preview('complete');
  h.end('zh-2');
  h.complete();
  h.end('zh-1');
  h.idle();
});

test('a new approval and a later completion wait for the playing approval to end', t => {
  const h = harness(t);
  h.tick(open);
  h.tick(running);
  h.tick(open);
  h.tick(open);
  h.end('F');
  h.complete();
  h.end('G');
  h.end('zh-1');
  h.idle();
});

for (const voice of ['ja', 'en']) {
  test(`${voice} repeats its single approval and cycles two completion clips`, t => {
    const h = harness(t, pack(voice, `${voice}-only`));
    assert.deepEqual({ ...h.clipCounts() }, { complete: 2, approval: 1 });
    for (const id of [`${voice}-1`, `${voice}-2`, `${voice}-1`]) {
      h.tick(open);
      h.end(`${voice}-only`);
      h.idle();
      h.complete();
      h.end(id);
      h.idle();
    }
  });
}

test('background-only approvals ignore foreground cards without consuming a clip', t => {
  const h = harness(t);
  h.tick({ ...open, hidden: false });
  h.tick(open);
  h.idle();
  assert.deepEqual(h.toasts, []);
  h.tick(running);
  h.tick({ ...open, hidden: false, focused: false });
  h.end('F');
  h.tick(running);
  h.tick(open);
  h.end('G');
  h.idle();
});

test('missing approvals never borrow completion clips or another language', t => {
  const h = harness(t, pack('zh'));
  assert.deepEqual({ ...h.clipCounts() }, { complete: 2, approval: 0 });
  h.tick(open);
  h.idle();
  assert.deepEqual(h.toasts, ['approval']);
  h.preview('approval');
  h.idle();
  h.complete();
  h.end('zh-1');
  h.setClips(pack('ja', 'ja-only'));
  assert.deepEqual({ ...h.clipCounts() }, { complete: 0, approval: 0 });
  h.tick(open);
  h.idle();
  h.tick(running);
  h.setClips(zh);
  h.tick(open);
  h.end('F');
  h.idle();
});
