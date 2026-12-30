// Private child of the compiled workspace entry. The executable and the two
// inherited streams still come from workspaceLaunch, never from a request.
import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runWorkspace} from './workspace-session.mjs';

export function aliasOptions(executable,options,local) {
  if (!path.win32.isAbsolute(local) || !/^[a-z]:\\/i.test(local)) throw Error('Invalid alias folder');
  return {
    file:path.win32.join(local,'Microsoft','WindowsApps','chatgpt-desktop.exe'),
    options:{...options,argv0:executable}
  };
}

// Do not send even a handshake to an unverified process. The launcher
// verifies image, session, owner, creation times and (on alias launch) App ID.
function exchange(message,expected,input,output,timeout,final) {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(fail,timeout);
    function finish(ok) {
      clearTimeout(timer);
      input.removeListener('data',receive);
      input.removeListener('end',fail);
      input.removeListener('error',fail);
      input.removeListener('close',fail);
      if (final || !ok) input.destroy(); else input.pause();
      if (ok) resolve(); else reject(Error('Unconfirmed workspace'));
    }
    function fail(){finish(false);}
    function receive(bytes){finish(bytes.length===1 && bytes[0]===expected);}
    input.once('error',fail);
    input.once('end',fail);
    input.once('close',fail);
    input.once('data',receive);
    input.resume();
    output.write(message+'\n');
  });
}

// A launcher that has already timed out must not leave a slow-loading
// watcher free to create a second client on a later attempt.
export function confirmStart(input,output,timeout=12000) {
  return exchange('READY',0x47,input,output,timeout,false);
}

export function confirmChild(pid,input,output,timeout=12000) {
  if (!Number.isSafeInteger(pid) || pid<=0) throw Error('No child');
  return exchange(String(pid),0x59,input,output,timeout,true);
}

if (path.resolve(process.argv[1]||'')===fileURLToPath(import.meta.url)) {
  console.log=console.info=console.warn=console.error=()=>{};
  // Match the mode bound to the verified watcher's command line. A normal
  // launch must never inherit compatibility UI or quota from another process.
  delete process.env.LEAFVEIN_WORKSPACE_LIMITED;
  if (process.argv.at(-1)==='--limited') {
    process.argv.pop();
    delete process.env.LEAFVEIN_USAGE_CLI;
    process.env.LEAFVEIN_WORKSPACE_LIMITED='1';
  }
  const alias=process.argv.length===5 && process.argv[4]==='--store-alias';
  if (alias) process.argv.pop();
  const create=(exe,args,options)=>{
    if (!alias) return spawn(exe,args,options);
    const via=aliasOptions(exe,options,process.env.LOCALAPPDATA);
    return spawn(via.file,args,via.options);
  };
  // After the launcher has received the ACK it is free to close its pipes.
  process.stdout.on('error',()=>{});
  process.stderr.on('error',()=>{});
  try {
    await runWorkspace(process,create,undefined,{
      alias,prepare:()=>confirmStart(process.stdin,process.stdout),
      relay:()=>exchange('RELAY',0x52,process.stdin,process.stdout,12000,false),
      confirm:pid=>confirmChild(pid,process.stdin,process.stdout)
    });
  } finally {
    // A pre-spawn refusal has no child confirmation to close this pipe.
    // Release it so the parent can read EOF and the precise exit code.
    process.stdin.destroy();
  }
}
