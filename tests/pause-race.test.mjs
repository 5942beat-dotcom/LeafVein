import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {runWatch} from '../engine/scripts/injector.mjs';
import {WorkspacePipe} from '../engine/scripts/workspace-pipe.mjs';
import {workspaceControl} from '../engine/scripts/workspace-session.mjs';

// Exercise the real watcher, request reader, receipts and session lifecycle.
// Only the child CDP peer and the receipt relay are simulated.
async function watch(t, pages, actions, interrupt) {
  const folder = await mkdtemp(path.join(tmpdir(), 'LeafVein pause '));
  t.after(() => rm(folder, {recursive:true, force:true}));
  await writeFile(path.join(folder, 'theme.json'), JSON.stringify({
    schemaVersion:1, id:'pause-fixture', image:'pixel.png'
  }));
  await writeFile(path.join(folder, 'pixel.png'), Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'));

  const child = new EventEmitter();
  const input = new PassThrough(), output = new PassThrough();
  child.stdio = [null, null, null, input, output];
  const pipe = new WorkspacePipe(child);
  t.after(() => pipe.close());
  const targets = new Map(pages.map(targetId => [targetId, {
    targetId, type:'page', url:'app://-/index.html'
  }]));
  const calls = Object.fromEntries(pages.map(id => [id, []]));
  const receipts = [];
  let round = -1, pausing = false;
  const launch = 'ab'.repeat(16);
  const control = workspaceControl(folder, launch, 101, 202, false, {
    send(id, state) {
      assert.equal(pipe.closed, false, 'receipt requires the original live pipe');
      receipts.push([round, state]);
      if (round === actions.length) pipe.close();
    }
  });
  const reply = message => output.write(JSON.stringify(message) + '\0');
  input.on('data', frame => {
    const {id, method, params, sessionId} = JSON.parse(frame.toString().slice(0, -1));
    const ok = result => reply({id, sessionId, result});
    if (method === 'Browser.getVersion') return ok({protocolVersion:'1.3'});
    if (method === 'Target.getTargets') return ok({targetInfos:[...targets.values()]});
    if (method === 'Target.attachToTarget') return ok({sessionId:params.targetId});
    if (method === 'Target.getTargetInfo') return ok({targetInfo:targets.get(params.targetId)});
    if (method === 'Target.detachFromTarget') {
      calls[params.sessionId].push(`${round}:detach`);
      return ok({});
    }
    if (method === 'Page.addScriptToEvaluateOnNewDocument') {
      calls[sessionId].push(`${round}:hook`);
      return ok({identifier:`script-${sessionId}`});
    }
    let step;
    if (method === 'Page.removeScriptToEvaluateOnNewDocument') {
      step = params.identifier === `script-${sessionId}` ? 'unhook' : 'wrong-hook';
    } else if (method === 'Runtime.evaluate') {
      if (!pausing) {
        const value = params.expression.includes('return surface;')
          ? {codex:true, onboarding:false, excludedPetSurface:false} : true;
        return ok({result:{value}});
      }
      step = params.expression.includes('const hasAttributes') ? 'verify' : 'clean';
    } else return ok({});

    calls[sessionId].push(`${round}:${step}`);
    const outcome = interrupt(round, sessionId, step);
    if (outcome === 'detach') {
      targets.delete(sessionId);
      // Detach while the individual command is still outstanding.
      return reply({method:'Target.detachedFromTarget', params:{sessionId}});
    }
    if (outcome === 'gone') targets.delete(sessionId);
    if (outcome === 'gone' || outcome === 'error') {
      // The same error can come from a live page or precede its disappearance.
      return reply({id, sessionId, error:{code:-32000, message:'Workspace closed'}});
    }
    return ok(method === 'Runtime.evaluate' ? {result:{value:outcome !== 'false'}} : {});
  });
  await pipe.ready();
  await runWatch({themeDir:folder}, {
    ...control,
    pipe,
    async readControl() {
      round += 1;
      if (round > actions.length) throw Error('Missing final workspace receipt');
      const action = actions[round - 1];
      // A null action leaves the same request in place for another watch tick.
      if (action) {
        await writeFile(path.join(folder, 'request.json'), JSON.stringify({
          launch, id:round.toString(16).padStart(32, '0'), action
        }));
      }
      const command = await control.readControl();
      pausing = command.paused;
      return command;
    }
  });
  return {calls, receipts};
}

test('Restore survives page detach during hook removal and verification, then resumes the remaining page',
  {timeout:15000}, async t => {
    const {calls, receipts} = await watch(t, ['early', 'late', 'main'], ['pause', 'resume'],
      (_, page, step) => {
        if (page === 'early' && step === 'unhook') return 'detach';
        if (page === 'late' && step === 'verify') return 'detach';
      });
    assert.deepEqual(receipts, [[0,'active'], [1,'paused'], [2,'active']]);
    assert.deepEqual(calls.early, ['0:hook', '1:unhook']);
    assert.deepEqual(calls.late, ['0:hook', '1:unhook', '1:clean', '1:verify']);
    assert.deepEqual(calls.main, ['0:hook', '1:unhook', '1:clean', '1:verify', '1:detach', '2:hook']);
  });

test('Restore waits for a fresh target listing when a page disappears without a detach event',
  {timeout:15000}, async t => {
    const {calls, receipts} = await watch(t, ['gone', 'main'], ['pause', null],
      (_, page, step) => page === 'gone' && step === 'clean' ? 'gone' : undefined);
    assert.deepEqual(receipts, [[0,'active'], [1,'pending'], [2,'paused']]);
    assert.deepEqual(calls.gone, ['0:hook', '1:unhook', '1:clean', '2:detach']);
    assert.deepEqual(calls.main, ['0:hook', '1:unhook', '1:clean', '1:verify', '1:detach']);
  });

test('live cleanup errors and failed verification retain only unfinished sessions for a bounded retry and a fresh Restore',
  {timeout:15000}, async t => {
    const {calls, receipts} = await watch(t, ['hook', 'evaluation', 'dirty', 'main'],
      ['pause', null, null, 'pause'], (round, page, step) => {
        if (round >= 4) return;
        if (page === 'hook' && step === 'unhook') return 'error';
        if (page === 'evaluation' && step === 'clean') return 'error';
        if (page === 'dirty' && step === 'verify') return 'false';
      });
    assert.deepEqual(receipts, [[0,'active'], [1,'pending'], [4,'paused']]);
    assert.deepEqual(calls.hook, ['0:hook', '1:unhook', '2:unhook', '4:unhook', '4:clean', '4:verify', '4:detach']);
    assert.deepEqual(calls.evaluation, ['0:hook', '1:unhook', '1:clean', '2:clean', '4:clean', '4:verify', '4:detach']);
    assert.deepEqual(calls.dirty, ['0:hook', '1:unhook', '1:clean', '1:verify', '2:clean', '2:verify',
      '4:clean', '4:verify', '4:detach']);
    assert.deepEqual(calls.main, ['0:hook', '1:unhook', '1:clean', '1:verify', '1:detach']);
  });

test('resume after an unverified Restore reinstalls the removed hook on the retained session',
  {timeout:15000}, async t => {
    const {calls, receipts} = await watch(t, ['main'], ['pause', 'resume'],
      (_, page, step) => step === 'verify' ? 'false' : undefined);
    assert.deepEqual(receipts, [[0,'active'], [1,'pending'], [2,'active']]);
    assert.deepEqual(calls.main, ['0:hook', '1:unhook', '1:clean', '1:verify', '2:hook']);
  });
