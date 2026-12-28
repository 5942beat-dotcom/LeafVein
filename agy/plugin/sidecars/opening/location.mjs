// Adapted from LeafVein engine/scripts/location.mjs. MIT, see LICENSE-LeafVein.txt.
// A renderer can request a single foreground consent dialog, never a
// permission grant, arbitrary executable, lookup address or API endpoint.
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';

import {guard as workspace} from './bridge.mjs';
const receiver="globalThis[Symbol.for('rhine.dew.panel.v1')]?.location";
let occupied=false;

function sanitize(result){
  if(['cancelled','denied','timeout','unavailable','notShown'].includes(result?.status))return {status:result.status};
  const {lat10,lon10}=result||{};
  if(result?.status==='ok'&&Number.isInteger(lat10)&&Math.abs(lat10)<=900&&
     Number.isInteger(lon10)&&Math.abs(lon10)<=1800)return {status:'ok',lat10,lon10};
  return {status:'unavailable'};
}

async function showDialog(root,dark,signal,onShown){
  if(process.platform!=='win32')throw Error('Windows only');
  const script=path.resolve(root,'native','LocationDialog.ps1');
  if(!(await fs.lstat(script)).isFile())throw Error('Missing location dialog');
  const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const args=['-NoLogo','-NoProfile','-NonInteractive','-STA','-File',script,'-ReportShown'];
  if(dark)args.push('-Dark');
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const child=spawn(shell,args,{shell:false,windowsHide:true,cwd:path.dirname(script),
      stdio:['ignore','pipe','ignore'],signal,timeout:140000,
      env:Object.fromEntries(Object.entries(process.env).filter(([key])=>
        /^(SystemRoot|SystemDrive|WINDIR|TEMP|TMP|USERPROFILE|APPDATA|LOCALAPPDATA|ProgramData|PATH|ProgramFiles|ProgramFiles\(x86\)|CommonProgramFiles|COMSPEC)$/i.test(key)))});
    // The helper emits a single ASCII readiness line, then a bounded JSON
    // result. Starting PowerShell is not evidence of a visible prompt.
    let output='',ready;
    const startup=setTimeout(()=>child.kill(),6500);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',data=>{
      if(output.length+data.length>512){child.kill();return}
      output+=data;
      if(!ready&&/^shown\r?\n/.test(output)){
        output=output.replace(/^shown\r?\n/,'');
        clearTimeout(startup);
        ready=onShown().catch(()=>false);
        void ready.then(ok=>{if(!ok)child.kill()});
      }
    });
    child.once('error',error=>{clearTimeout(startup);reject(error)});
    child.once('close',async code=>{
      clearTimeout(startup);
      if(!ready||!(await ready))return resolve({status:'notShown'});
      if(code!==0)return resolve({status:'unavailable'});
      try{resolve(JSON.parse(output))}catch{resolve({status:'unavailable'})}
    });
  });
}

export function locationRequest(session,root,show=showDialog){
  let pending=null;
  const cancel=()=>pending?.abort();
  session.ws?.addEventListener('close',cancel,{once:true});
  session.on('Page.frameNavigated',e=>{if(!e.frame?.parentId)cancel()});
  async function request(){
    if(pending||session.closed)return;
    const operation=pending=new AbortController();
    const active=()=>!operation.signal.aborted&&!session.closed;
    let held=false;
    try{
      const ticket=await session.value(workspace+'&&!document.hidden&&document.hasFocus()&&'+
        'navigator.userActivation.isActive&&'+receiver+'?.take()');
      if(!active()||typeof ticket?.id!=='string'||!/^[a-f0-9]{24}$/.test(ticket.id)||typeof ticket.dark!=='boolean')return;
      const reply=data=>session.value(workspace+'&&'+receiver+'?.finish("'+ticket.id+'",'+JSON.stringify(data)+')');
      if(occupied){await reply({status:'busy'});return}
      occupied=held=true;
      // The original picker may have been closed, replaced or navigated
      // between the user gesture and the response from the main document.
      if(await reply({status:'opening'})!==true||!active())return;
      let shown=false;
      const onShown=async()=>{
        if(!active()||shown)return false;
        shown=await reply({status:'waiting'})===true&&active();
        return shown;
      };
      let result;
      try{result=sanitize(await show(root,ticket.dark,operation.signal,onShown))}
      catch{result={status:'unavailable'}}
      if(active())await reply(shown?result:{status:'notShown'});
    }catch{/* Never log location data or replay a gesture after navigation. */}
    finally{
      if(held)occupied=false;
      pending=null;
    }
  }
  return {request,cancel};
}
