import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChimeDescriptor, createCompletionBridge } from '../agy/completion-bridge.js';

for (const outcome of ['success', 'false', 'rejection']) {
  test(`late completion rejection leaves approval playback intact after ${outcome}`, async () => {
    const pending = { complete: Promise.withResolvers(), approval: Promise.withResolvers() };
    const clips = [], chimes = [], notifications = [];
    const bridge = createCompletionBridge({
      prefs: { enabled: true, sound: true },
      selector: kind => kind,
      onPlayClip(clip) {
        clips.push(clip);
        return pending[clip].promise;
      },
      onPlayChime: tone => chimes.push(tone),
      onNotify: status => notifications.push(status),
    });

    const first = bridge.handleEvent({ type: 'complete', elapsedMs: 15000, background: true, at: 1 });
    const latest = bridge.handleEvent({ type: 'approval', background: true, at: 2 });
    assert.deepEqual(clips, ['complete', 'approval']);
    assert.deepEqual(chimes, []);

    if (outcome === 'rejection') pending.approval.reject(Error('approval failed'));
    else pending.approval.resolve(outcome === 'success');
    await Promise.resolve();
    const expected = outcome === 'success' ? [] : [buildChimeDescriptor('approval', 30)];
    assert.deepEqual(chimes, expected);

    pending.complete.reject(Error('late completion failure'));
    await Promise.resolve();
    assert.deepEqual(chimes, expected);
    assert.deepEqual(clips, ['complete', 'approval']);
    assert.deepEqual(notifications, [first, latest]);
    assert.equal(bridge.getLastStatus(), latest);
  });
}
