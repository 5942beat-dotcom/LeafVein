import test from 'node:test';
import assert from 'node:assert/strict';
import { createCompletionBridge } from '../agy/completion-bridge.js';

test('background approvals pause when quiet hours begin and resume on the next event', () => {
  let blocked = false;
  const notifications = [], chimes = [];
  const bridge = createCompletionBridge({
    prefs: { enabled: true, backgroundOnly: true, sound: true },
    isBlocked: () => blocked,
    onNotify: status => notifications.push(status),
    onPlayChime: tone => chimes.push(tone.kind),
  });
  const approve = at => bridge.handleEvent({ type: 'approval', background: true, at });

  const first = approve(1);
  assert.equal(first.at, 1);
  assert.deepEqual(notifications, [first]);
  assert.deepEqual(chimes, ['approval']);

  blocked = true;
  assert.equal(approve(2), null);
  assert.equal(bridge.getLastStatus(), first);
  assert.deepEqual(notifications, [first]);
  assert.deepEqual(chimes, ['approval']);

  blocked = false;
  const next = approve(3);
  assert.equal(next.at, 3);
  assert.equal(bridge.getLastStatus(), next);
  assert.deepEqual(notifications, [first, next]);
  assert.deepEqual(chimes, ['approval', 'approval']);
});
