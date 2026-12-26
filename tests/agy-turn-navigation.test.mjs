import test from 'node:test';
import assert from 'node:assert/strict';
import {createTurnWatcher} from '../agy/turn-watcher.js';

test('switching between busy routes restarts timing and completes only the new turn',()=>{
  let at=1000;
  const watcher=createTurnWatcher({now:()=>at});
  assert.deepEqual(watcher.update({routeKey:'thread-a',busy:true}),[]);
  at=31000;
  assert.deepEqual(watcher.update({routeKey:'thread-b',busy:true}),[]);
  assert.equal(watcher.getState(),'running');
  at=46000;
  assert.deepEqual(watcher.update({routeKey:'thread-b',busy:false}),[{
    type:'complete',routeKey:'thread-b',elapsedMs:15000,at:46000,background:false
  }]);
  assert.equal(watcher.getState(),'idle');
});
