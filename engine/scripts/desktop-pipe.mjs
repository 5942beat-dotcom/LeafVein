import {spawn} from 'node:child_process';
import path from 'node:path';
import {desktopEnvironment,nativePath} from './desktop-actions.mjs';

const verdicts=new Set(['applied','already','declined','deferred','unsupported','failed']);

// One fixed tool, one operation per child. No user input or window remains
// open while the receiving mailbox is locked. A timeout never retries a save.
export function desktopPipe(root,scope,line,receive,create=spawn,executable=nativePath){
  return runPipe(root,scope,line,receive,create,executable,false);
}

export function preferencePipe(root,scope,line,receive,signal,create=spawn,executable=nativePath){
  return runPipe(root,scope,line,receive,create,executable,true,signal);
}

function runPipe(root,scope,line,receive,create,executable,bundle,signal){
  const limit=bundle?4096:1024;
  if(signal?.aborted||!['workspace','isolated'].includes(scope)||typeof line!=='string'||
     !/^[ -~]+$/.test(line)||line.length>limit)
    throw Error('Invalid transfer');
  const exe=executable(root);
  return new Promise((resolve,reject)=>{
    const child=create(exe,[bundle?'--preferences':'--opening-transfer',scope],{
      cwd:path.dirname(exe),stdio:['pipe','pipe','ignore'],shell:false,windowsHide:true,
      env:desktopEnvironment('transfer')
    });
    let buffer='',called=false,finished=false,reply=null,sent=false;
    const timer=setTimeout(fail,bundle&&/^watch(?: |$)/.test(line)?65000:6500);
    signal?.addEventListener('abort',fail,{once:true});
    function finish(){
      finished=true;clearTimeout(timer);signal?.removeEventListener('abort',fail);
    }
    function fail(){
      if(finished)return;
      finish();
      child.stdin.destroy();
      // Only this dedicated short-lived tool may be stopped.
      if(child.exitCode===null)child.kill();
      reject(Error('Transfer unavailable'));
    }
    function write(value){
      if(finished||child.stdin.destroyed)return;
      child.stdin.end(value+'\n');
      sent=true;
    }
    child.once('error',fail);
    child.stdin.on('error',fail);
    child.stdout.on('error',fail);
    child.stdout.on('data',data=>{
      if(finished)return;
      buffer+=data.toString('utf8');
      if(buffer.length>limit+32||/[^\r\n -~]/.test(buffer))return fail();
      for(let end;(end=buffer.indexOf('\n'))>=0;){
        const part=buffer.slice(0,end).replace(/\r$/,'');
        buffer=buffer.slice(end+1);
        if(!part||part.length>limit||/[\r\n]/.test(part)||reply!==null)return fail();
        if(part==='ready'){
          if(called||!receive)return fail();
          called=true;
          Promise.resolve().then(()=>finished?'failed':receive()).then(
            status=>write(verdicts.has(status)?status:'failed'),()=>write('failed'));
        }else{
          if(called&&!sent)return fail();
          reply=part;
        }
      }
    });
    child.once('close',code=>{
      if(finished)return;
      if(code!==0||buffer||!reply || (receive&&!verdicts.has(reply)))return fail();
      finish();resolve(reply);
    });
    if(receive)child.stdin.write(line+'\n');
    else write(line);
  });
}
