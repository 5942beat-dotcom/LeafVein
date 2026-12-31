// Usage: node opening-buffer.mjs <installed-or-staged-directory> <empty-output> <playwright-core path> [baseline]
// A private offline Chromium profile and local MP4 files. No app session, device output or native process.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';

const [base,out,modules,comparison]=process.argv.slice(2);
const {chromium}=createRequire(import.meta.url)(modules||'playwright');
const engine=path.join(base,'engine');
const manifest=await fs.readFile(path.join(base,'LeafVein.build.json'),'utf8').catch(error=>{
  if(error.code!=='ENOENT')throw error;
  return '{}';
});
const effects=JSON.parse(manifest.replace(/^\uFEFF/,'')).edition==='effects';
const load=name=>import(pathToFileURL(path.join(engine,'scripts',name+'.mjs')));
const {loadArrival}=await load('print');
const {transferVideoToSession}=await load('injector');
const early=await loadArrival(engine);
const pageUrl=pathToFileURL(path.join(out,'surface.html')).href;
await fs.mkdir(out);
await fs.writeFile(path.join(out,'surface.html'),'<!doctype html><meta charset="utf-8"><body></body>');
const browser=await chromium.launch({args:['--mute-audio','--autoplay-policy=document-user-activation-required']});
const suite={base,chromium:browser.version(),start:new Date().toISOString(),cases:[]};
const save=async()=>fs.writeFile(path.join(out,'report.json'),JSON.stringify(suite,null,2));
const appLocation={protocol:'app:',host:'-',pathname:'/index.html',search:''};

async function run(name,mode,voice,{sound=false,delay=false,late=false,stop=false,mute=false,shots=false}={}){
  // The effects package only ships unsuffixed clips.
  if(effects)voice='ja';
  const c=await browser.newContext({offline:true,viewport:{width:920,height:620},reducedMotion:'no-preference'});
  const p=await c.newPage();
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const conn=await c.newCDPSession(p);
  const read=async expression=>{
    const response=await conn.send('Runtime.evaluate',{expression,userGesture:false,awaitPromise:true,returnByValue:true});
    if(response.exceptionDetails)throw Error(response.exceptionDetails.exception?.description||response.exceptionDetails.text);
    return response.result.value;
  };
  const wait=async expr=>{
    const deadline=performance.now()+9000;
    while(!await read(expr)){
      if(performance.now()>deadline)throw Error('Timeout '+expr);
      await sleep(20);
    }
  };
  const report={name,mode,voice,sound,delay,late,stop,mute,errors};
  suite.cases.push(report);
  try{
    await p.goto(pageUrl);
    await read('localStorage.setItem("leafvein.startup.v1",'+JSON.stringify(JSON.stringify({mode,sound,volume:37}))+
      ');localStorage.setItem("leafvein.voice.v1",'+JSON.stringify(voice)+');true');
    const begin='window.started=performance.now();(location=>'+early+')('+JSON.stringify(appLocation)+')';
    assert.equal(await read(begin),true);
    const ticket=await read('window.slot=document[Symbol.for("leafvein.arrival.v1")];window.bridge=slot.movie.bridge;bridge.take()');
    assert.equal(ticket.mode,mode+(voice==='ja'?'':'-'+voice));
    assert.equal(ticket.sound,sound);
    await read('('+function(){
      const root=slot.host.shadowRoot;
      const modal=root.querySelector('#lv-cinema'),v=modal.querySelector('video');
      const dial=modal.querySelector('.film-dial'),circle=dial.querySelector('circle'),txt=modal.querySelector('.film-percent');
      window.probe={frames:[],events:[]};
      const record=event=>({at:Math.round(performance.now()-started),value:parseInt(txt.textContent),ms:Math.round(v.currentTime*1000),
        remaining:parseFloat(getComputedStyle(circle).strokeDashoffset),state:v.readyState,paused:v.paused,event});
      const play=v.play.bind(v);
      v.play=()=>{
        probe.sweep??=getComputedStyle(dial.querySelector('.film-search')).strokeDashoffset;
        probe.events.push(record('requested'));
        return play();
      };
      for(const n of ['play','loadeddata','canplay','playing','seeking','ended','error'])v.addEventListener(n,()=>probe.events.push(record(n)));
      const sample=()=>{
        if(!modal.open)return;
        const f=record('tick');
        if(probe.frames.at(-1)?.value!==f.value)probe.frames.push(f);
        if(!probe.ready&&f.state>=2)probe.ready=f;
        if(f.value===100&&f.remaining<.1&&!probe.closed)probe.closed=f;
        if(modal.hasAttribute('data-playing')){probe.visible=record('visible');return}
        requestAnimationFrame(sample);
      };
      window.film=v;
      window.plate=modal;
      requestAnimationFrame(sample);
    }.toString()+')()');
    const mediaPath=path.join(base,'cinema',ticket.mode+'.mp4');
    const mediaSize=(await fs.stat(mediaPath)).size;
    const releaseAt=late?6960:delay?3450:0;
    const holdFrom=mediaSize*(late ? .93 : .37);
    let gate,released;
    const session={evaluate:async expr=>{
      // Both in-flight chunks wait on one barrier. Polling CDP once per subsequent
      // chunk would slow the transfer itself and can even reverse delivery order.
      if(releaseAt&&expr.includes('?.appendMedia(')&&Number(expr.slice(expr.lastIndexOf(',')+1).split(')')[0])>=holdFrom){
        gate??=wait('performance.now()-started>='+releaseAt).then(()=>{released=performance.now()});
        await gate;
      }
      if(releaseAt&&expr.includes('?.commitMedia(')){
        assert.ok(released!=null,'transfer did not reach the delayed range');
        report.afterReleaseToCommitMs=Math.round(performance.now()-released);
      }
      return read(expr);
    }};
    const transfer=transferVideoToSession(session,{mediaPath,mediaSize,mediaMime:'video/mp4',mediaType:'video'},ticket.id,true,sound)
      .catch(e=>({rejected:e.message}));
    if(shots){
      for(const ms of [780,1690,2880]){
        await wait('performance.now()-started>='+ms);
        await p.screenshot({path:path.join(out,name+'-'+ms+'.png')});
      }
    }
    if(delay){
      await wait('performance.now()-started>3100');
      report.stalled=await read('[probe.frames.at(-1).value,film.currentTime,film.paused,probe.events.length]');
      assert.ok(report.stalled[0]>25&&report.stalled[0]<45,JSON.stringify(report.stalled));
      assert.deepEqual(report.stalled.slice(1),[0,true,0]);
      await p.setViewportSize({width:1100,height:570});
    }
    if(stop||mute){
      await wait('film.readyState>=2');
      assert.equal(await read('film.paused&&film.currentTime===0'),true);
      if(stop==='hide')await read("window.dispatchEvent(new PageTransitionEvent('pagehide'))");
      else await p.keyboard.press(stop?'Escape':'m');
    }
    report.transfer=await transfer;
    if(stop){
      assert.ok(report.transfer.rejected);
      await wait('performance.now()-started>3160');
      assert.equal(await read('!plate.open&&!film.isConnected&&!film.hasAttribute("src")&&!bridge.take()&&!document[Symbol.for("leafvein.arrival.v1")]'),true);
      assert.equal(await read('probe.events.filter(e=>e.event==="requested").length'),0);
    }else{
      assert.equal(report.transfer.bytes,mediaSize,JSON.stringify(report.transfer));
      if(sound&&!mute){
        if(late)await sleep(1120); // A valid audio helper response inside its 1400 ms budget.
        assert.equal(report.transfer.needsAudio,true);
        assert.equal(await read('film.paused&&film.currentTime===0'),true);
        assert.equal(await read('bridge.audio('+JSON.stringify(ticket.id)+',"start")'),true);
      }
      await wait('!!probe.visible');
      const data=await read('probe');
      const start=data.events.find(e=>e.event==='requested');
      assert.equal(await read('film.muted'),true);
      assert.equal(data.events.filter(e=>e.event==='playing').length,1);
      assert.ok(!data.events.some(e=>e.event==='seeking'||e.event==='error'));
      if(comparison!=='baseline'){
        assert.ok(data.frames.length>35&&data.frames.every((f,i)=>i===0||data.frames[i-1].value<f.value));
        assert.ok(data.frames.every(f=>f.value===100||f.ms===0&&f.paused));
        assert.ok(data.closed&&data.closed.at>=2780&&start.at-data.closed.at>=130,JSON.stringify({closed:data.closed,start}));
        assert.equal(parseFloat(data.sweep),-100);
        assert.ok(start.state>=2&&start.value===100&&start.remaining===0&&start.ms===0);
        const limit=late?9550:delay?5300:4400;
        assert.ok(start.at>=2940&&data.visible.at<limit,JSON.stringify({
          requested:start.at,visible:data.visible.at,limit,ready:data.ready.at,closed:data.closed.at,
          afterReleaseToCommitMs:report.afterReleaseToCommitMs
        }));
        assert.ok(data.ready.at<start.at);
        if(!delay&&!late)assert.ok(data.ready.at<2600);
        assert.ok(data.frames.every(f=>Math.abs((100-f.remaining)-f.value)<1.01));
        assert.ok(data.visible.ms<125);
        if(mute)assert.ok(!report.transfer.needsAudio);
      }
      await p.keyboard.press('Escape');
      assert.equal(await read('!plate.open&&!film.isConnected&&!film.hasAttribute("src")'),true);
    }
    assert.deepEqual(errors,[]);
    report.ok=true;
  }finally{
    Object.assign(report,await read('probe'));
    await c.close();
    console.log(name,report.ok,report.ready?.at,report.closed?.at,report.visible?.at,report.events.find(e=>e.event==='requested'),report.stalled);
    await save();
  }
}
try{
  await run('fast','short','ja',{shots:comparison!=='baseline'});
  if(comparison!=='baseline'){
    await run('delayed','full','en',{delay:true});
    await run('skip-while-decoded','short','zh',{sound:true,stop:true});
    await run('hide-while-decoded','short','en',{sound:true,stop:'hide'});
    await run('mute-while-decoded','full','zh',{sound:true,mute:true});
    await run('native-ready','short','en',{sound:true});
    await run('late-audio','short','ja',{sound:true,late:true});
  }
  suite.passed=true;
}finally{
  suite.end=new Date().toISOString();
  await save();
  await browser.close();
}
