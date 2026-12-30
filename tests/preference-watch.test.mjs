import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settled} from 'node:timers/promises';
import {runInNewContext} from 'node:vm';
import {preferenceWatch} from '../engine/scripts/preference-watch.mjs';

const request=i=>({schema:2,id:i.toString(16).padStart(32,'0'),kind:'copy',
  target:{host:'codex',scope:'workspace',edition:'voice'},changes:{volume:17}});

function workspace(t,settledReply,outbox){
  t.mock.timers.enable({apis:['setTimeout']});
  const queue=[],sessions=new Map(),seen=[],actions=[],frames=new Map();
  const controller=preferenceWatch('fixture','workspace',async(_root,_scope,line,apply)=>{
    const [op,arg]=line.split(' ');
    if(op==='send'||op==='status')return outbox(op,JSON.parse(arg));
    if(op==='settled')return settledReply(arg.split(','));
    if(op==='apply'){
      const id=JSON.parse(arg).id;
      const index=queue.findIndex(row=>row.id===id);
      assert.notEqual(index,-1);
      const result=await apply();
      if(['declined','applied','already'].includes(result))queue.splice(index,1);
      actions.push([id,result]);
      return result;
    }
    assert.ok(op==='watch'||op==='pending');
    const skip=arg?.split(',')??[];
    assert.ok(skip.length<=64);
    const value=queue.find(entry=>!skip.includes(entry.id));
    return value?JSON.stringify(value):'none';
  });
  t.after(()=>controller.close());
  function attach(name,overrides={}){
    let preview=null;
    const view={
      canReviewPreferences:()=>true,checkPreferences:()=>true,recoverPreferences:()=>true,
      preferencesPreview(row){preview=row;seen.push([name,row.id]);return 'review'},
      takePreferences:()=>({type:'review',accepted:false,id:preview.id}),
      commitPreferences:()=> 'declined',
      preferencesDone(){},preferencesReport(){},...overrides
    };
    const window={__CODEX_DREAM_SKIN_STATE__:{opening:view}};
    window.top=window;
    const context={window,location:new URL('app://-/index.html'),URLSearchParams};
    const session={
      closed:false,on(event,cb){if(event==='Page.frameNavigated')frames.set(name,cb)},
      async evaluate(js){
        await settled();
        if(session.closed)throw Error('closed');
        return runInNewContext(js,context);
      }
    };
    sessions.set(name,session);
    const handle=controller.attach(session);
    return {
      handle,
      close(id=preview.id){
        return handle('preferences-closed:'+id);
      },
      drop(){session.closed=true;sessions.delete(name);controller.prune(sessions,false)},
      reload(){frames.get(name)({frame:{}})}
    };
  }
  async function tick(){
    for(let n=0;n<4;n++)await settled();
    t.mock.timers.tick(2000);
    for(let n=0;n<8;n++)await settled();
  }
  return {queue,attach,tick,seen,actions};
}

function sender(t,transport){
  const events=[];
  const changes={volume:28};
  const {attach}=workspace(t,null,transport);
  const a=attach('A',{
    preferencesEdition:()=>'voice',openPreferences:()=>'review',
    takePreferences:()=>({type:'send',target:{host:'agy',scope:'daily',edition:'voice'},changes}),
    preferencesDone:(status,receipt)=>events.push([status,receipt??null])
  });
  return {events,changes,open:()=>a.handle('preferences-send'),send:()=>a.handle('preferences-submit')};
}

test('a lost send reply is checked once without posting another copy',async t=>{
  const ops=[];
  const s=sender(t,(op,packet)=>{
    ops.push([op,packet.id]);
    if(op==='send')throw Error('reply lost');
    return 'deferred';
  });
  await s.open();await s.send();
  assert.deepEqual(ops,[['send',ops[0][1]],['status',ops[0][1]]]);
  assert.deepEqual(s.events,[['sent',null]]);
});

test('retrying an uncertain send reuses its ID only for the same open selection',async t=>{
  const ids=[];
  const s=sender(t,(op,packet)=>{
    if(op==='status')return 'none';
    ids.push(packet.id);
    if(ids.length===2)return 'declined';
    throw Error('unavailable');
  });
  await s.open();await s.send();await s.send();
  assert.equal(ids[1],ids[0]);
  assert.deepEqual(s.events,[['failed',null],['sent','declined']]);
  await s.open();await s.send();
  assert.notEqual(ids[2],ids[0]);
  s.changes.volume=37;
  await s.send();
  assert.notEqual(ids[3],ids[2]);
});

test('a valid reply needs no additional status process',async t=>{
  const ops=[];
  const s=sender(t,(op,packet)=>{ops.push(op);return JSON.stringify(packet)});
  await s.open();await s.send();
  assert.deepEqual(ops,['send']);
  assert.deepEqual(s.events,[['sent',null]]);
});

test('Later reaches the host before the window closes and does not hide the next request',async t=>{
  const {queue,attach,seen,actions,tick}=workspace(t);
  const a=attach('A');attach('B');
  queue.push(request(1),request(2));
  await tick();
  assert.deepEqual(seen,[['A',request(1).id]]);
  const closed=a.close();
  a.drop();
  await closed;
  await tick();
  assert.deepEqual(seen,[['A',request(1).id],['B',request(2).id]]);
  assert.equal(queue.length,2);
  assert.deepEqual(actions,[]);
});

test('closed event from a different window or request cannot dismiss an active preview',async t=>{
  const {queue,attach,seen,tick}=workspace(t);
  const a=attach('A'),b=attach('B');
  queue.push(request(1),request(2));
  await tick();
  await b.close(request(1).id);
  await a.close(request(2).id);
  await tick();
  assert.equal(seen.length,1);
  a.reload();
  await tick();
  assert.deepEqual(seen,[['A',request(1).id],['B',request(1).id]]);
});

test('manual decisions release all deferred slots and automatic delivery continues',async t=>{
  const {queue,attach,seen,actions,tick}=workspace(t);
  const a=attach('A');
  for(let i=1;i<=64;i++){
    const row=request(i);
    queue.push(row);
    await tick();
    assert.equal(seen.at(-1)[1],row.id);
    await a.close();
    await a.handle('preferences-check');
    assert.equal(seen.length,i*2);
    await a.handle('preferences-submit');
    await a.close();
    assert.deepEqual(actions.at(-1),[row.id,'declined']);
  }
  assert.equal(queue.length,0);
  queue.push(request(65));
  await tick();
  assert.deepEqual(seen.at(-1),['A',request(65).id]);
});

test('64 deferrals keep watching, releasing only a receipt confirmed in a different window',async t=>{
  const queries=[];
  let response='none';
  const {queue,attach,seen,tick}=workspace(t,ids=>{queries.push(ids);return response});
  const a=attach('A');
  for(let i=1;i<=64;i++){
    queue.push(request(i));
    await tick();
    assert.equal(seen.at(-1)[1],request(i).id);
    await a.close();
  }
  await tick();
  assert.equal(queries.length,0);
  queue.splice(32,1);
  queue.push(request(65));
  response=request(33).id+','+request(95).id;
  await tick();
  assert.equal(queries.length,1);
  assert.equal(seen.length,64);
  response=request(33).id;
  t.mock.timers.tick(60000);await tick();
  assert.equal(queries[1].length,64);
  assert.deepEqual(seen.at(-1),['A',request(65).id]);
  await a.close();
  await tick();
  assert.equal(seen.length,65);
  assert.equal(queries.length,2);
});
