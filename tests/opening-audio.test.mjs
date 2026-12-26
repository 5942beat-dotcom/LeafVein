import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {followAudio} from '../engine/scripts/opening-audio.mjs';

function fixture(commands,ready='ready\r\n'){
  const calls=[],packets=[],opens=[];
  const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough()});
  child.stdin.on('data',b=>packets.push([b.readUInt16LE(0),b[2]]));
  const start=async(root,cut)=>{
    opens.push([root,cut]);
    setImmediate(()=>child.stdout.write(ready));
    return child;
  };
  const signal=async action=>{
    calls.push(action);
    if(action==='start')return true;
    if(action==='clock')return commands.shift()??null;
  };
  return {calls,packets,opens,start,signal,child};
}

test('desktop audio consumes a bounded millisecond clock and per-clip gain until release',async()=>{
  for(const cut of ['short','full','short-zh','full-zh','short-en','full-en']){
    const f=fixture([{ms:0,gain:40},{ms:873,gain:0},{ms:1733,gain:40}]);
    await followAudio('root',cut,f.signal,f.start);
    assert.deepEqual(f.opens,[['root',cut]]);
    assert.deepEqual(f.calls,['start','clock','clock','clock','clock']);
    assert.deepEqual(f.packets,[[0,40],[873,0],[1733,40]]);
    assert.ok(f.child.stdin.writableEnded);
  }
});
test('do not start an arbitrary clip or play an opening skipped during preparation',async()=>{
  const f=fixture([]);
  await followAudio('root','../short',f.signal,f.start);
  assert.deepEqual(f.opens,[]);
  await followAudio('root','short',async op=>{f.calls.push(op);return null},f.start);
  assert.deepEqual(f.calls,['start']);
  assert.deepEqual(f.packets,[]);
  assert.ok(f.child.stdin.writableEnded);
});
test('bad audio data, launch errors and helper loss return control to the speaker button',async()=>{
  for(const state of [{ms:-1,gain:30},{ms:16001,gain:30},{ms:1,gain:101},{ms:12,gain:'50'}]){
    const f=fixture([state]);
    await followAudio('root','short',f.signal,f.start);
    assert.deepEqual(f.calls,['start','clock','failed']);
    assert.deepEqual(f.packets,[]);
  }
  const f=fixture([]);
  await followAudio('root','short',f.signal,async()=>{throw Error('Unavailable')});
  assert.deepEqual(f.calls,['failed']);
  const h=fixture([]);
  await followAudio('root','short',async op=>{
    if(op!=='clock')return h.signal(op);
    h.child.emit('exit',1);
    return new Promise(()=>{});
  },h.start);
  assert.deepEqual(h.calls,['start','failed']);
  assert.equal(h.child.stdin.destroyed,true);
});
