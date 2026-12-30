import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewAvailable} from '../engine/scripts/opening.mjs';

test('simultaneous workspaces share one preview and yield if the first cannot display it',async()=>{
  const mailbox={pending:true};
  let resume;
  const busy=reviewAvailable(mailbox,()=>new Promise(done=>{resume=done}));
  assert.equal(await reviewAvailable(mailbox,()=>assert.fail('duplicate check')),'busy');
  resume('busy');
  assert.equal(await busy,'busy');
  assert.equal(await reviewAvailable(mailbox,async action=>{assert.equal(action,'auto');return 'review'}),'review');
  assert.equal(await reviewAvailable(mailbox,()=>assert.fail('preview already offered')),'none');
});
