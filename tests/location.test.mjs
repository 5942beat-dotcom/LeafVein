import test from 'node:test';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {runInNewContext} from 'node:vm';
import {locationRequest} from '../engine/scripts/location.mjs';

const id='ab'.repeat(12);
function fixture(){
  const results=[],page={
    document:{hidden:false,hasFocus:()=>page.focus},
    navigator:{userActivation:{isActive:true}},
    location:{protocol:'app:',host:'-',pathname:'/index.html'},
    ticket:{id,dark:true},focus:true,active:true
  };
  const location={
    take(){const v=page.ticket;page.ticket=null;return v},
    finish(requestId,value){
      if(requestId!==id||!page.active)return false;
      results.push(structuredClone(value));return true
    }
  };
  page.window={__CODEX_DREAM_SKIN_STATE__:{opening:{location}}};
  page.window.top=page.window;
  const session=new EventEmitter();
  session.ws=new EventTarget();
  session.evaluate=async expr=>runInNewContext(expr,page);
  return {page,session,results};
}

test('only a recent one-use request from a foreground workspace can open a native dialog',async()=>{
  for(const change of [
    f=>f.session.closed=true,f=>f.page.focus=false,f=>f.page.document.hidden=true,
    f=>f.page.location.protocol='https:',f=>f.page.location.host='untrusted',
    f=>f.page.location.pathname='/preview',f=>f.page.window.top={},
    f=>f.page.navigator.userActivation.isActive=false,f=>f.page.ticket=null,
    f=>f.page.ticket.id='path',f=>f.page.ticket.dark='true',f=>f.page.active=false
  ]){
    const f=fixture();change(f);let calls=0;
    await locationRequest(f.session,'fixed',()=>calls++).request();
    assert.equal(calls,0);
  }
});
test('only tenths of degrees reach the same document; no replay or path arguments',async()=>{
  const f=fixture(),calls=[];
  const bridge=locationRequest(f.session,'fixed',async(root,dark,signal)=>{
    calls.push([root,dark,signal.aborted]);
    return {status:'ok',lat10:261,lon10:1193,extra:'redacted'};
  });
  await bridge.request('other.ps1');await bridge.request();
  assert.deepEqual(calls,[['fixed',true,false]]);
  assert.deepEqual(f.results,[{status:'waiting'},{status:'ok',lat10:261,lon10:1193}]);
});
test('refusals, broken providers and invalid coordinates cannot supply a position',async()=>{
  for(const data of [null,{}, {status:'ok',lat10:-901,lon10:10},{status:'ok',lat10:0,lon10:1801},
    {status:'ok',lat10:'39',lon10:4},{status:'ok',lat10:.01,lon10:4},{status:'denied',lat10:0,lon10:0},
    {status:'timeout'},{status:'cancelled'},new Error('unavailable')]){
    const f=fixture();
    await locationRequest(f.session,'fixed',async()=>{if(data instanceof Error)throw data;return data}).request();
    const expected=['denied','timeout','cancelled'].includes(data?.status)?data.status:'unavailable';
    assert.deepEqual(f.results.at(-1),{status:expected});
  }
});
test('a pending dialog is exclusive and stops with the picker, document or connection',async()=>{
  for(const event of ['cancel','navigate','close']){
    const f=fixture(),g=fixture();
    let calls=0,finish,abort;
    const launch=async(root,dark,signal)=>{
      calls++;abort=signal;
      return new Promise(resolve=>finish=resolve);
    };
    const bridge=locationRequest(f.session,'fixed',launch);
    const job=bridge.request();
    await new Promise(r=>setImmediate(r));
    await bridge.request();
    await locationRequest(g.session,'fixed',launch).request();
    assert.deepEqual(g.results,[{status:'busy'}]);
    assert.equal(calls,1);
    f.session.emit('Page.frameNavigated',{frame:{parentId:'main'}});
    assert.equal(abort.aborted,false);
    if(event==='cancel')bridge.cancel();
    if(event==='navigate')f.session.emit('Page.frameNavigated',{frame:{}});
    if(event==='close')f.session.ws.dispatchEvent(new Event('close'));
    assert.equal(abort.aborted,true);
    finish({status:'ok',lat10:261,lon10:1193});
    await job;
    assert.deepEqual(f.results,[{status:'waiting'}]);
  }
});

test('hiding the Windows console still shows the native permission window',{skip:process.platform!=='win32'},()=>{
  const ps=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const file=fileURLToPath(new URL('./location.test.ps1',import.meta.url));
  const child=spawnSync(ps,['-NoLogo','-NoProfile','-NonInteractive','-STA','-File',file,'-HiddenHostProbe'],{
    windowsHide:true,shell:false,stdio:['ignore','pipe','pipe'],timeout:10000,encoding:'utf8',
    env:{...process.env,PSModulePath:'',NODE_OPTIONS:''}
  });
  assert.equal(child.status,0,child.error?.message||child.stderr);
  assert.match(child.stdout,/PASS native consent window/);
});
