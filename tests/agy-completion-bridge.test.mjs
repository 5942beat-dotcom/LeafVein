import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_COMPLETION_PREFS, normalizeCompletionPrefs, createClipSelector,
  buildChimeDescriptor, createCompletionBridge,
} from '../agy/completion-bridge.js';

const complete = { type: 'complete', elapsedMs: 15000, background: true, at: 0 };
const approval = { type: 'approval', elapsedMs: 1, background: true, at: 42 };

function harness(options = {}) {
  const notifications = [], clips = [], chimes = [];
  const bridge = createCompletionBridge({
    prefs: { enabled: true, sound: true },
    onNotify: status => notifications.push(status),
    onPlayClip: (...args) => clips.push(args),
    onPlayChime: descriptor => chimes.push(descriptor),
    ...options,
  });
  return { bridge, notifications, clips, chimes };
}

test('preferences are opt-in and invalid values revert to safe defaults', () => {
  const defaults = { enabled: false, minDurationSec: 15, backgroundOnly: true, sound: false, volume: 30 };
  assert.deepEqual(DEFAULT_COMPLETION_PREFS, defaults);
  assert.ok(Object.isFrozen(DEFAULT_COMPLETION_PREFS));
  for (const raw of [null, undefined, 'yes', {}, {
    enabled: 1, minDurationSec: '60', backgroundOnly: 0, sound: 'true', volume: '0',
  }]) assert.deepEqual(normalizeCompletionPrefs(raw), defaults);
  for (const volume of [-1, 101, 12.5, NaN, Infinity]) {
    assert.deepEqual(normalizeCompletionPrefs({ volume, minDurationSec: 45 }), defaults);
  }
  for (const minDurationSec of [15, 30, 60]) {
    for (const volume of [0, 45, 100]) {
      const prefs = { enabled: true, minDurationSec, backgroundOnly: false, sound: true, volume };
      assert.deepEqual(normalizeCompletionPrefs(prefs), prefs);
    }
  }
});

test('clip pools cycle independently without immediate repeats, even across wraparound', () => {
  const a = { name: 'complete-a.wav' }, b = { name: 'complete-b.ogg' };
  const select = createClipSelector({ complete: [a, null, a, b], approval: ['x', 'y', 'z'] }, () => 0.5);
  assert.equal(select('complete'), b);
  assert.equal(select('approval'), 'y');
  assert.equal(select('complete'), a);
  assert.equal(select('complete'), b);
  assert.deepEqual(Array.from({ length: 4 }, () => select('approval')), ['z', 'x', 'y', 'z']);
});

test('approval shares the completion cursor when missing; empty and single pools are safe', () => {
  const select = createClipSelector({ complete: ['a', 'b'], approval: [] }, () => 0);
  assert.equal(select('complete'), 'a');
  assert.equal(select('approval'), 'b');
  assert.equal(select('complete'), 'a');
  assert.equal(select('unknown'), null);
  const one = createClipSelector({ complete: 'invalid', approval: ['only'] });
  assert.equal(one('complete'), null);
  assert.equal(one('approval'), 'only');
  assert.equal(one('approval'), 'only');
  assert.equal(createClipSelector()('approval'), null);
});

test('singleton pools never need randomness, including duplicates and approval fallback', () => {
  const clip = { name: 'only.wav' };
  const select = createClipSelector({ complete: [null, clip, clip] }, () => assert.fail('unexpected draw'));
  for (let i = 0; i < 100; i++) {
    assert.equal(select('complete'), clip);
    assert.equal(select('approval'), clip);
  }
});

test('unknown events leave the exact last status and playback untouched', () => {
  const { bridge, notifications, clips, chimes } = harness({ selector: () => 'local' });
  const previous = bridge.handleEvent(complete);
  for (const type of [undefined, null, false, 0, {}, Symbol('approval'), 'constructor', '__proto__', 'COMPLETE']) {
    assert.equal(bridge.handleEvent({ type, get background() { assert.fail('read unrelated metadata'); } }), null);
    assert.equal(bridge.getLastStatus(), previous);
  }
  assert.deepEqual(notifications, [previous]);
  assert.deepEqual(clips, [['local', 30, 'complete']]);
  assert.deepEqual(chimes, []);
});

test('completion waits for the configured threshold, approval is immediate, and status is metadata only', () => {
  const { bridge, notifications, chimes } = harness({ prefs: {} });
  assert.equal(bridge.getLastStatus(), null);
  assert.equal(bridge.handleEvent(complete), null);
  bridge.updatePrefs({ enabled: true, minDurationSec: 30 });
  for (const elapsedMs of [undefined, -1, '30000', NaN, Infinity, 29999]) {
    assert.equal(bridge.handleEvent({ ...complete, elapsedMs }), null);
  }
  const status = bridge.handleEvent({ ...complete, elapsedMs: 30000, get text() { assert.fail('read text'); } });
  assert.deepEqual(status, { kind: 'complete', elapsedMs: 30000, background: true, at: 0 });
  assert.equal(bridge.getLastStatus(), status);
  bridge.handleEvent(approval);
  const waiting = { kind: 'approval', elapsedMs: null, background: true, at: 42 };
  assert.deepEqual(notifications, [status, waiting]);
  assert.equal(bridge.handleEvent({ ...complete, type: 'start' }), null);
  assert.equal(bridge.handleEvent(null), null);
  assert.deepEqual(bridge.getLastStatus(), waiting);
  assert.deepEqual(chimes, []);
});

test('backgroundOnly requires an explicit true for both kinds until updated', () => {
  const { bridge, notifications, chimes } = harness();
  for (const event of [complete, approval]) {
    for (const background of [false, undefined, 'true']) bridge.handleEvent({ ...event, background });
  }
  assert.deepEqual(notifications, []);
  assert.deepEqual(chimes, []);
  bridge.updatePrefs({ backgroundOnly: false });
  bridge.handleEvent({ ...complete, background: false });
  assert.equal(notifications.length, 1);
  assert.equal(chimes.length, 1);
});

test('quiet hours, snooze or focus block alerts and previews until lifted', () => {
  let blocked = true;
  const { bridge, notifications, clips, chimes } = harness({
    isBlocked: () => blocked, selector: createClipSelector({ complete: ['a', 'b'] }, () => 0),
  });
  bridge.handleEvent(complete);
  bridge.handleEvent(approval);
  assert.equal(bridge.preview(), false);
  assert.equal(bridge.getLastStatus(), null);
  assert.deepEqual([notifications, clips, chimes], [[], [], []]);
  blocked = false;
  bridge.handleEvent(approval);
  assert.deepEqual(clips, [['a', 30, 'approval']]);
  assert.equal(notifications.length, 1);
});

test('volume zero and sound off keep visual alerts without consuming clips or playing chimes', () => {
  let selections = 0;
  const { bridge, notifications, clips, chimes } = harness({ selector: () => ++selections });
  bridge.updatePrefs({ volume: 0 });
  bridge.handleEvent(complete);
  assert.equal(bridge.preview(), false);
  bridge.updatePrefs({ sound: false, volume: 100 });
  bridge.handleEvent(approval);
  assert.equal(bridge.preview('approval'), false);
  assert.equal(notifications.length, 2);
  assert.equal(selections, 0);
  assert.deepEqual([clips, chimes], [[], []]);
});

test('empty packs use the soft Studio chime with volume-scaled gain', () => {
  for (const volume of [0, -1, NaN]) assert.equal(buildChimeDescriptor('complete', volume), null);
  const { bridge, chimes, clips } = harness({ selector: createClipSelector({}) });
  bridge.updatePrefs({ volume: 50 });
  bridge.handleEvent(approval);
  assert.deepEqual(clips, []);
  assert.deepEqual(chimes, [buildChimeDescriptor('approval', 50)]);
  assert.equal(chimes[0].kind, 'approval');
  assert.equal(chimes[0].gain, 0.0275);
  assert.deepEqual(chimes[0].notes.map(n => [n.type, n.frequency, n.offset]), [
    ['sine', 740, 0], ['sine', 1110, 0.035], ['sine', 1480, 0.07],
  ]);
});

test('unavailable or failed clip playback falls back exactly once', async () => {
  for (const onPlayClip of [undefined, () => false, () => { throw Error('decode'); },
    async () => false, async () => { throw Error('play'); }]) {
    const { bridge, chimes } = harness({ selector: () => 'local', onPlayClip });
    bridge.handleEvent(complete);
    await Promise.resolve();
    assert.deepEqual(chimes, [buildChimeDescriptor('complete', 30)]);
  }
});

test('false and delayed rejection each chime once for approval without duplicate notifications', async () => {
  const pending = Promise.withResolvers();
  let attempts = 0;
  const { bridge, notifications, chimes } = harness({
    selector: createClipSelector({ complete: ['local'] }),
    onPlayClip: () => ++attempts === 1 ? false : pending.promise,
  });
  const tone = buildChimeDescriptor('approval', 30);
  bridge.handleEvent(approval);
  assert.deepEqual(chimes, [tone]);
  const status = bridge.handleEvent(approval);
  assert.deepEqual(chimes, [tone]);
  pending.reject(Error('unavailable'));
  await Promise.resolve();
  assert.deepEqual(chimes, [tone, tone]);
  assert.equal(attempts, 2);
  assert.equal(notifications.length, 2);
  assert.equal(bridge.getLastStatus(), status);
});

for (const action of ['block', 'dispose']) {
  test(`onNotify can ${action} the bridge before audio starts`, () => {
    let blocked = false, notified = 0;
    const { bridge, clips, chimes } = harness({
      isBlocked: () => blocked,
      selector: () => 'local',
      onNotify() {
        notified++;
        if (action === 'dispose') bridge.dispose();
        else blocked = true;
      },
    });
    bridge.handleEvent(complete);
    assert.equal(notified, 1);
    assert.deepEqual([clips, chimes], [[], []]);
  });
}

test('changing preferences inside the selector cancels stale audio', () => {
  let selections = 0;
  const { bridge, notifications, clips, chimes } = harness({
    selector() {
      selections++;
      bridge.updatePrefs({ volume: 75 });
      return 'local';
    },
  });
  bridge.handleEvent(complete);
  assert.equal(notifications.length, 1);
  assert.equal(selections, 1);
  assert.deepEqual([clips, chimes], [[], []]);
});

test('a failed clip cannot chime after synchronously disposing or muting the bridge', () => {
  for (const stop of [b => b.dispose(), b => b.updatePrefs({ volume: 0 })]) {
    const { bridge, chimes } = harness({
      selector: () => 'local',
      onPlayClip() { stop(bridge); return false; },
    });
    bridge.handleEvent(complete);
    assert.deepEqual(chimes, []);
  }
});

test('failed chime output does not lose the visual notification or leak a rejection', async () => {
  for (const onPlayChime of [() => { throw Error('no audio'); }, async () => { throw Error('no audio'); }]) {
    const { bridge, notifications } = harness({
      selector: () => 'local', onPlayClip: async () => false, onPlayChime,
    });
    const status = bridge.handleEvent(complete);
    await Promise.resolve();
    assert.deepEqual(notifications, [status]);
    assert.equal(bridge.getLastStatus(), status);
  }
});

test('preview plays the requested audio without enabling notifications or changing status', () => {
  const { bridge, notifications, clips, chimes } = harness({
    prefs: { sound: true, volume: 75 }, selector: createClipSelector({ approval: ['local'] }),
  });
  assert.equal(bridge.preview('approval'), true);
  assert.equal(bridge.preview(), true);
  assert.equal(bridge.preview('unknown'), false);
  assert.deepEqual(clips, [['local', 75, 'approval']]);
  assert.deepEqual(chimes, [buildChimeDescriptor('complete', 75)]);
  assert.equal(bridge.handleEvent(complete), null);
  assert.equal(bridge.getLastStatus(), null);
  assert.deepEqual(notifications, []);
});

test('late clip failures cannot interrupt newer playback or bypass a mute or block', async () => {
  let blocked = false;
  const { bridge, chimes } = harness({
    selector: () => 'local', onPlayClip: async () => false, isBlocked: () => blocked,
  });
  bridge.handleEvent(complete);
  bridge.handleEvent(approval);
  await Promise.resolve();
  assert.deepEqual(chimes.map(c => c.kind), ['approval']);
  bridge.preview();
  blocked = true;
  await Promise.resolve();
  blocked = false;
  bridge.preview();
  bridge.updatePrefs({ volume: 0 });
  await Promise.resolve();
  assert.equal(chimes.length, 1);
});

test('handleEvent after dispose does not read inputs or invoke host callbacks', () => {
  const unexpected = () => assert.fail('access after disposal');
  const bridge = createCompletionBridge({
    prefs: { enabled: true, sound: true }, isBlocked: unexpected, onNotify: unexpected,
    selector: unexpected, onPlayClip: unexpected, onPlayChime: unexpected,
  });
  bridge.dispose();
  for (const event of [undefined, null, complete, approval, { get type() { unexpected(); } }]) {
    assert.equal(bridge.handleEvent(event), null);
  }
  assert.equal(bridge.getLastStatus(), null);
});

test('dispose clears status, cancels pending fallback and permanently disables callbacks', async () => {
  const { bridge, notifications, chimes } = harness({
    selector: () => 'local', onPlayClip: async () => { throw Error('failed'); },
  });
  bridge.handleEvent(complete);
  bridge.dispose();
  bridge.dispose();
  bridge.updatePrefs({ enabled: true, sound: true });
  assert.equal(bridge.preview(), false);
  assert.equal(bridge.handleEvent(approval), null);
  await Promise.resolve();
  assert.equal(bridge.getLastStatus(), null);
  assert.equal(notifications.length, 1);
  assert.deepEqual(chimes, []);
});
