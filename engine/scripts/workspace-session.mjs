// Standard launcher. The application chooses its own data root. No credentials,
// profile files, identifiers, existing browser sessions or stored presets enter here.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { getSystemErrorName } from 'node:util';
import { readFile, lstat, open, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const token = value => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
const target = /^[a-z]:\\(?:Program Files\\)?WindowsApps\\OpenAI\.Codex_\d+\.\d+\.\d+\.\d+_x64__2p2nqsd0c76g0\\app\\ChatGPT\.exe$/i;

// The parent has already matched the Store manifest and signature.
// Never forward command-line options, debugger settings or a profile override.
export function workspaceLaunch(args, inherited) {
  const [executable, launch] = args;
  if (args.length !== 2 || !target.test(executable) || !token(launch)) throw Error('Invalid application');
  const env = {};
  for (const [key,value] of Object.entries(inherited)) {
    if (/^CODEX_ELECTRON_USER_DATA_PATH$/i.test(key) && value) throw Error('Custom data directory');
    if (!/^(?:LEAFVEIN_|DREAMSKIN_|CODEX_DREAM_SKIN_|CODEX_APP_TOOLS_PIPE_PATH$|ELECTRON_|NODE_OPTIONS$|NODE_USE_ENV_PROXY$)/i.test(key)) env[key]=value;
  }
  return {executable, launch, args:['--remote-debugging-pipe'], options:{
    cwd:path.win32.dirname(executable), env, shell:false, stdio:['ignore','ignore','ignore','pipe','pipe']
  }};
}

// One fixed, bounded request file under the launcher's own cache. A request
// can only change the theme state of this one child, never supply a target.
export function workspaceControl(directory, launch, app, watcher=process.pid, alias=false) {
  const request=path.join(directory,'request.json');
  const status=path.join(directory,'status.json');
  let current={id:'',paused:false}, last='', blocked='', checked='', checkedSession;
  async function readControl() {
    let info, value;
    try {
      info=await lstat(request);
      if (!info.isFile() || info.size>512) return current;
      value=JSON.parse(await readFile(request,'utf8'));
    } catch (e) {
      // A temporarily unreadable request must not tear down a live child.
      if (['ENOENT','EBUSY','EACCES','EPERM','EIO','EMFILE','ENFILE'].includes(e.code) ||
          e instanceof SyntaxError) return current;
      throw e;
    }
    if (value?.launch!==launch || !token(value.id) || current.id===value.id ||
        !['pause','resume','check'].includes(value.action)) return current;
    current={id:value.id, paused:value.action==='check' ? current.paused : value.action==='pause'};
    return current;
  }
  async function publish(state) {
    const body=JSON.stringify({launch,app,watcher,id:current.id,state,...(alias?{alias:true}:{})});
    if (body===last || body===blocked) return;
    const closing=state==='exited' || state==='failed';
    if (closing && !last) return;
    const temp=status+'.'+launch+'.tmp';
    let moved=false,created=false;
    try {
      const handle=await open(temp,'wx');
      created=true;
      try { await handle.writeFile(body); } finally { await handle.close(); }
      // Even a reader with FILE_SHARE_DELETE can briefly prevent replacement on
      // Windows. Retry only the file operation, for at most 2032 ms in delays.
      for (let wait=16;;wait*=2) {
        try {
          if (last && (closing || wait>16)) {
            const info=await lstat(status);
            if (!info.isFile() || info.size>1024 || (await readFile(status,'utf8'))!==last) return;
          }
          await rename(temp,status);
          moved=true;
          last=body;
          blocked='';
          return;
        } catch (error) {
          if (process.platform!=='win32' || !['EPERM','EBUSY','EACCES'].includes(error.code)) throw error;
          if (wait>1024) {
            if (!last) throw error;
            // Closing a live Electron pipe can close the window. Leave this
            // request unacknowledged. A fresh request can resume publication.
            blocked=body;
            return;
          }
          await delay(wait);
        }
      }
    } catch (error) {
      // After the first receipt, preserve the existing pipe on a storage
      // failure. Never claim a new receipt or delete an unowned temp file.
      if (!last || !['ENOSPC','EDQUOT','EIO','EMFILE','ENFILE','EBUSY','EPERM','EACCES','EEXIST','EROFS'].includes(error.code))
        throw error;
      blocked=body;
    } finally {
      if (created && !moved) await rm(temp,{force:true}).catch(()=>{});
    }
  }
  async function progress(sessions) {
    if (current.paused) {
      checkedSession=null;
      return publish('paused');
    }
    const session=[...sessions.values()].find(item=>!item.closed);
    if (!session) {
      checkedSession=null;
      return publish('pending');
    }
    if (checkedSession===session && checked===current.id) return;
    // Report a mounted theme, not just a working transport. Do not inspect chat.
    const active=await session.evaluate(
      "window===top && window.__CODEX_DREAM_SKIN_STATE__?.themeId==='leafvein' && "+
      "!!document.getElementById('leafvein-print') && !!document.getElementById('leafvein-layout')?.shadowRoot"
    ).catch(()=>false);
    if (active===true) {
      checked=current.id;
      checkedSession=session;
      return publish('active');
    }
    checkedSession=null;
    return publish('pending');
  }
  return {readControl,publish,progress};
}

// On Windows the pipe can close before the child-process exit event. Give
// only this child a bounded grace period. A broken pipe alone is not a quit.
export function workspaceExited(child, timeout=2200) {
  if (child.exitCode!==null || child.signalCode!==null) return Promise.resolve(child.exitCode===0);
  return new Promise(resolve=>{
    function done(code) {
      clearTimeout(timer);
      child.removeListener('exit',done);
      resolve(code===0);
    }
    const timer=setTimeout(()=>done(child.exitCode),timeout);
    child.once('exit',done);
  });
}

export async function runWorkspace(runtime,spawnChild,watch,parent) {
  let stage='LV-W-INIT', child, control;
  try {
    if (runtime.platform!=='win32' || !path.isAbsolute(runtime.env.LOCALAPPDATA || '')) throw Error('Unsupported environment');
    const spec=workspaceLaunch(runtime.argv.slice(2),runtime.env);
    const home=path.join(runtime.env.LOCALAPPDATA,'LeafVein');
    const folder=path.join(home,'workspace-v1');
    if (!(await lstat(folder)).isDirectory()) throw Error('Invalid workspace folder');
    const {WorkspacePipe}=await import('./workspace-pipe.mjs');
    const runWatch=watch ?? (await import('./injector.mjs')).runWatch;

    await parent?.prepare?.();
    stage='LV-W-SPAWN';
    child=spawnChild(spec.executable,spec.args,spec.options);
    let pipe;
    try {
      // A failed spawn can emit error without ever providing stdio.
      await once(child,'spawn');
      stage='LV-W-HANDSHAKE';
      pipe=new WorkspacePipe(child);
      if (parent) {
        stage='LV-W-OWNER';
        await parent.confirm(child.pid);
        stage='LV-W-HANDSHAKE';
      }
      await pipe.ready();

      stage='LV-W-STATUS';
      control=workspaceControl(folder,spec.launch,child.pid,runtime.pid,parent?.alias);
      await control.publish('pending');

      stage='LV-W-WATCH';
      await runWatch({themeDir:path.join(home,'active'),coldOpening:true},{pipe,...control});
      if (!await workspaceExited(child)) throw Error('Workspace connection ended');
      await control.publish('exited');
    } finally {
      try {pipe?.close();}
      finally {child.unref();}
    }
  } catch (error) {
    // A missing reply alone cannot tell us whether the child exited.
    if (stage==='LV-W-HANDSHAKE') {
      if (error?.code==='ETIMEDOUT') stage='LV-W-TIMEOUT';
      else if (child.exitCode!=null || child.signalCode!=null) stage='LV-W-EXIT';
    }
    runtime.exitCode=1;
    // Windows normalizes several native errors to the same libuv code.
    // Record only known labels and a matching number, never error.message or paths.
    if (stage==='LV-W-SPAWN' && ['EPERM','EACCES','ENOENT'].includes(error?.code)) {
      const {code,errno}=error;
      stage+=' '+code;
      if (Number.isInteger(errno) && errno<0 && errno>=-4095 && getSystemErrorName(errno)===code) {
        stage+=' uv='+errno;
      }
      // Private signal to Workspace.ps1. This is not a Win32 error number.
      if (!child?.pid && (code==='EPERM' || code==='EACCES')) runtime.exitCode=0x4c56;
    }
    runtime.stderr.write(stage+'\n');
    if (control) await control.publish('failed').catch(()=>{});
  }
}

if (path.resolve(process.argv[1] || '')===fileURLToPath(import.meta.url)) {
  // Watcher diagnostics may contain target IDs or application data.
  console.log=console.info=console.warn=console.error=()=>{};
  await runWorkspace(process,spawn);
}
