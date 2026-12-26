import test from 'node:test';
import assert from 'node:assert/strict';
import { createTurnWatcher } from '../agy/turn-watcher.js';
import { createCompletionBridge } from '../agy/completion-bridge.js';

for (const phase of ['initial', 'running']) {
  for (const [visibility, hidden, focused, background] of [
    ['foreground', false, true, false],
    ['hidden', true, true, true],
    ['unfocused', false, false, true],
  ]) {
    test(`${phase} approval in ${visibility} respects background-only defaults and deduplicates`, () => {
      let at = 1000;
      const watcher = createTurnWatcher({ now: () => at });
      const notifications = [];
      const bridge = createCompletionBridge({
        prefs: { enabled: true },
        onNotify: status => notifications.push(status),
      });
      function update(snapshot) {
        const events = watcher.update(snapshot);
        for (const event of events) bridge.handleEvent(event);
        return events;
      }

      const turn = { routeKey: 'thread-a', busy: true };
      if (phase === 'running') {
        assert.deepEqual(update({ ...turn, approvalOpen: false, hidden: !background, focused: true }), []);
      }
      at = 2000;
      const open = { ...turn, approvalOpen: true, hidden, focused };
      const events = update(open);
      assert.equal(events.length, 1);
      assert.equal(events[0].type, 'approval');
      assert.equal(events[0].background, background);
      const expected = background ? [{ kind: 'approval', elapsedMs: null, background, at }] : [];
      assert.deepEqual(notifications, expected);
      at = 3000;
      assert.deepEqual(update(open), []);
      assert.deepEqual(notifications, expected);
      assert.deepEqual(bridge.getLastStatus(), expected[0] ?? null);
    });
  }
}
