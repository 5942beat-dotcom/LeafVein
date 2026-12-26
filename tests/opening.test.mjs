import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import {openingModes,attachOpening,sendOpening} from '../engine/scripts/opening.mjs';
import {transferVideoToSession} from '../engine/scripts/injector.mjs';

const id='1a'.repeat(12);
async function fixture(t){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'leafvein-test-'));
  const root=path.join(dir,'engine'),movies=path.join(dir,'cinema');
  await fs.mkdir(movies);
  const short=path.join(movies,'short.mp4'),full=path.join(movies,'full.mp4');
  const bytes=Buffer.alloc(560000,33);bytes.write('ftyp',4);
  await fs.writeFile(short,bytes);
  await fs.writeFile(full,'not a film');
  t.after(async()=>{
    await fs.rm(short,{force:true});await fs.rm(full,{force:true});
    await fs.rmdir(movies);await fs.rmdir(dir);
  });
  const session=new EventEmitter();
  const signal=()=>session.emit('Runtime.bindingCalled',{name:'__leafVeinOpeningReady',payload:''});
  let request=null;
  const opening={
    ready(cold=false){session.emit('ready',cold)},
    take(){const next=request;request=null;return next},
    fail(n){session.emit('fail',n)},
    receiver(n){return n===id?session.target:null}
  };
  session.send=async(name,arg)=>{
    assert.equal(name,'Runtime.addBinding');assert.equal(arg.name,'__leafVeinOpeningReady');
  };
  session.evaluate=async expr=>vm.runInNewContext(expr,{window:{__CODEX_DREAM_SKIN_STATE__:{opening}}});
  return {session,root,bytes,short,request:(mode,token=id)=>{request={id:token,mode};signal()}};
}
test('only fixed, bounded MP4 choices are advertised',async t=>{
  const f=await fixture(t);
  assert.deepEqual(await openingModes(f.root),['short']);
  await fs.truncate(f.short,48*1024*1024+1);
  assert.deepEqual(await openingModes(f.root),[]);
});
test('a cold transfer survives adoption and does not need a desktop binding',async t=>{
  const f=await fixture(t),parts=[],document={},window={};
  let taken=false,bound=false;
  const slot=Symbol.for('leafvein.arrival.v1');
  const receiver={
    beginMedia(meta){return meta.size===f.bytes.length},
    appendMedia(s,position){
      assert.equal(position,Buffer.concat(parts).length);
      parts.push(Buffer.from(s,'base64'));
      if(parts.length===1){
        window.__CODEX_DREAM_SKIN_STATE__={opening};
        delete document[slot];
      }
      return true;
    },
    commitMedia(){return true}
  };
  const opening={
    take(){if(taken)return null;taken=true;return {id,mode:'short'}},
    receiver:token=>token===id?receiver:null,
    ready(){},fail(){throw Error('unexpected failure')}
  };
  document[slot]={movie:{bridge:opening}};
  f.session.evaluate=async expr=>vm.runInNewContext(expr,{document,window});
  f.session.send=async()=>{bound=true};
  await sendOpening(f.session,f.root,transferVideoToSession,true);
  assert.equal(bound,false);
  assert.deepEqual(Buffer.concat(parts),f.bytes);
  await attachOpening(f.session,f.root,transferVideoToSession,true);
  await new Promise(r=>setImmediate(r));
  assert.equal(bound,true);
  assert.equal(parts.length,2);
});
test('only a cold, opted-in film may request the desktop audio path',async t=>{
  for(const [cold,sound,allowed] of [[true,true,true],[true,false,false],[false,true,false],[true,'yes',false]]){
    const f=await fixture(t),calls=[];
    const opening={take:()=>({id,mode:'short',sound}),receiver:n=>n===id?{
      beginMedia(){return true},appendMedia(){return true},
      commitMedia(flag=false){calls.push(flag);return true}
    }:null};
    f.session.evaluate=async expr=>vm.runInNewContext(expr,{window:{__CODEX_DREAM_SKIN_STATE__:{opening}}});
    await sendOpening(f.session,f.root,transferVideoToSession,false,cold);
    assert.deepEqual(calls,[allowed]);
  }
});
test('only an explicit cold launch allows the saved landing choice',async t=>{
  for(const [option,expected] of [[undefined,false],['true',false],[true,true]]){
    const {session,root}=await fixture(t);
    const ready=once(session,'ready');
    await attachOpening(session,root,async()=>assert.fail('unexpected film'),option);
    assert.deepEqual(await ready,[expected]);
  }
});
test('the verified session wakes the surviving page and sends just its chosen cut',async t=>{
  const f=await fixture(t),parts=[];
  f.session.target={
    beginMedia(meta){assert.equal(meta.mime,'video/mp4');assert.equal(meta.size,f.bytes.length);return true},
    appendMedia(s,position){
      assert.equal(position,Buffer.concat(parts).length);
      parts.push(Buffer.from(s,'base64'));return true
    },
    commitMedia(){f.session.emit('complete');return true}
  };
  const ready=once(f.session,'ready');
  await attachOpening(f.session,f.root,transferVideoToSession);
  assert.deepEqual(await ready,[false]);
  assert.equal(parts.length,0);
  const complete=once(f.session,'complete');
  f.request('short');
  await complete;
  assert.equal(parts.length,2);
  assert.deepEqual(Buffer.concat(parts),f.bytes);
});
test('reject unknown selections, invalid tokens and removed files, then allow replay',async t=>{
  const f=await fixture(t);
  const calls=[];
  await attachOpening(f.session,f.root,async (_session,clip,n)=>{
    calls.push(clip.mediaPath);f.session.emit('sent',n);
  });
  for(const args of [['../short.mp4'],['short','untrusted'],['toString']]){
    f.request(...args);await new Promise(r=>setImmediate(r));
  }
  await fs.unlink(f.short);
  const failed=once(f.session,'fail');
  f.request('short');
  assert.deepEqual(await failed,[id]);
  assert.deepEqual(calls,[]);
  await fs.writeFile(f.short,f.bytes);
  const sent=once(f.session,'sent');
  f.request('short');
  assert.deepEqual(await sent,[id]);assert.deepEqual(calls,[f.short]);
});

test('language-specific openings transfer only the requested cut, even if missing',async t=>{
  const f=await fixture(t);
  for(const cut of ['short-zh','full-zh','short-en','full-en']){
    const file=path.join(path.dirname(f.short),cut+'.mp4');
    await fs.writeFile(file,f.bytes);
    const sent=[];
    const client={evaluate:async()=>({mode:cut,id})};
    try{
      await sendOpening(client,f.root,async(_session,clip)=>{sent.push(clip.mediaPath)});
      assert.deepEqual(sent,[file]);
    }finally{await fs.unlink(file)}
    await sendOpening(client,f.root,async()=>sent.push('missing'));
    assert.deepEqual(sent,[file]);
  }
  for(const mode of ['short-ja','full-fr','short-en/../short','short-zh.mp4',{},['short']]){
    const client={evaluate:async()=>({mode,id})};
    const sent=[];
    await sendOpening(client,f.root,async()=>sent.push(mode));
    assert.deepEqual(sent,[]);
  }
});
