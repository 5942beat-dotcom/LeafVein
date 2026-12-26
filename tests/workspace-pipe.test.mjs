import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {WorkspacePipe} from '../engine/scripts/workspace-pipe.mjs';

const workspace = {type:'page',url:'app://-/index.html?initialRoute=%2F',targetId:'THEME'};

function fixture(t, current = workspace, states = []) {
  const process=new EventEmitter(), input=new PassThrough(), output=new PassThrough();
  process.stdio=[null,null,null,input,output];
  const pipe=new WorkspacePipe(process);
  const requests=[];
  t.after(()=>pipe.close());
  const reply=data=>{
    const bytes=Buffer.from(JSON.stringify(data)+'\0');
    const n=bytes.indexOf('晨');
    if(n<0)output.write(bytes);
    else {output.write(bytes.subarray(0,n+1)); output.write(bytes.subarray(n+1));}
  };
  input.on('data',data=>{
    const q=JSON.parse(data.toString().slice(0,-1));
    requests.push(q);
    const {id,sessionId}=q;
    if (q.method==='Runtime.evaluate' && q.params.expression==='pending')return;
    if (q.method==='Runtime.evaluate' && q.params.expression==='err') {
      reply({id,sessionId,error:{code:-32000,message:'private data'}});
      return;
    }
    const responses={
      'Browser.getVersion':{protocolVersion:'1.3'},
      'Target.getTargets':{targetInfos:[
        workspace, {...workspace,targetId:'PET',url:'app://-/index.html?initialRoute=%2Favatar-overlay%2Fwidget'},
        {...workspace,targetId:'FOREIGN',url:'https://example.org/'},
        {...workspace,targetId:'EDITOR',url:'app://-/other.html'},
        {...workspace,targetId:'SPOOF',url:'app://-/index.html.evil'},
        {...workspace,targetId:'FRAME',type:'iframe'},
        {...workspace,targetId:'x/@'}
      ]},
      'Target.attachToTarget':{sessionId:'PRIVATE'},
      'Target.getTargetInfo':{targetInfo:current},
      'Runtime.evaluate':{result:{value:q.params.expression==='sample'?'晨露':(q.method==='Runtime.evaluate' ? states.shift() ?? true : true)}}
    };
    reply({id,sessionId,result:responses[q.method]||{}});
  });
  return {process,pipe,requests,reply};
}

test('native scope excludes browsers, tools, pet, subframes and changed targets',async t=>{
  const {pipe,requests}=fixture(t,{...workspace,url:'https://example.org/'});
  await pipe.ready();
  const items=await pipe.listAppTargets();
  assert.deepEqual(items.map(v=>v.id),['THEME']);
  await assert.rejects(pipe.connectTarget({...items[0],url:'app://-/index.html?initialRoute=/avatar-overlay'}));
  await assert.rejects(pipe.connectTarget(items[0]),/changed/);
  assert.equal(requests.filter(m=>m.method==='Target.attachToTarget').length,1);
  assert.equal(requests.some(m=>m.method==='Runtime.evaluate'),false);
  assert.equal(requests.at(-1).method,'Target.detachFromTarget');
});

test('native pipe handles split unicode, limits errors and drops unrelated session events',async t=>{
  const {pipe,requests,reply}=fixture(t);
  const session=await pipe.connectTarget((await pipe.listAppTargets())[0]);
  assert.equal(await session.evaluate('sample'),'晨露');
  await assert.rejects(session.evaluate('err'),error=>error.cdpCode===-32000&&!error.message.includes('private data'));
  const received=[];
  session.on('Runtime.bindingCalled',e=>received.push(e.payload));
  reply({method:'Runtime.bindingCalled',sessionId:'OTHER',params:{payload:'ignored'}});
  reply({method:'Runtime.bindingCalled',sessionId:'PRIVATE',params:{payload:'on'}});
  assert.deepEqual(received,['on']);
  const pending=session.evaluate('pending');
  reply({id:requests.at(-1).id,sessionId:'OTHER',result:{result:{value:true}}});
  reply({method:'Target.detachedFromTarget',params:{sessionId:'PRIVATE'}});
  await assert.rejects(pending,/closed/);
  assert.equal(session.closed,true);
  assert.equal(pipe.closed,false);
  assert.equal(requests.some(q=>q.method==='Runtime.enable'),false);
});

test('native tray exit cancels the watch and never sends a close command to the app',async t=>{
  const {pipe,process,requests}=fixture(t);
  const session=await pipe.connectTarget((await pipe.listAppTargets())[0]);
  const pending=session.evaluate('pending');
  process.emit('exit',0);
  await assert.rejects(pending);
  assert.ok(pipe.signal.aborted && session.closed);
  assert.ok(!requests.some(q=>q.method==='Browser.close'||q.method==='Page.close'));
});

test('first page waits for a pending document but rejects a different document immediately',async t=>{
  const a=fixture(t,workspace,['pending',true]);
  const session=await a.pipe.connectTarget((await a.pipe.listAppTargets())[0]);
  assert.ok(!session.closed);
  assert.notEqual(session.nativeProfile,true,'public shortcuts continue through the launcher mode selector');
  assert.equal(a.requests.filter(r=>r.method==='Runtime.evaluate').length,2);
  const b=fixture(t,workspace,[false,true]);
  await assert.rejects(b.pipe.connectTarget((await b.pipe.listAppTargets())[0]),/Not a workspace/);
  assert.equal(b.requests.filter(r=>r.method==='Runtime.evaluate').length,1);
  assert.equal(b.requests.at(-1).method,'Target.detachFromTarget');
});
