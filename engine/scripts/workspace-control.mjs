import { once } from 'node:events';
import { lstat, open, readFile, rename, rm } from 'node:fs/promises';
import { createConnection } from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export const isWorkspaceToken = value => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);

// Both transports accept exactly the same states. Only the local relay encodes
// them as bytes. The existing injected relay interface receives state names.
const states=new Map([
  ['pending',{byte:'P'}],
  ['onboarding',{byte:'L'}],
  ['hidden',{byte:'H'}],
  ['active',{byte:'A'}],
  ['unsaved',{byte:'U'}],
  ['paused',{byte:'S'}],
  ['exited',{byte:'E',closing:true}],
  ['failed',{byte:'F',closing:true}]
]);

function workspaceOwner(directory,launch) {
  if (!isWorkspaceToken(launch)) throw Error('Invalid workspace owner');
  const status=path.join(directory,'status.json');
  const base=status+'.'+launch;
  return {launch,request:path.join(directory,'request.json'),status,temp:base+'.tmp',probe:base+'.probe'};
}

// The verified host reserves one local, single-user endpoint before authorizing
// the launch or publishing a request. Nothing from the wire is used as input.
async function statusRelay(launch,createStream) {
  let socket, current;
  async function connect(id) {
    socket?.destroy();
    current=id;
    const stream=createStream('\\\\.\\pipe\\LeafVein.W1.'+launch+'.'+(id||'start'));
    socket=stream;
    stream.on('error',()=>stream.destroy());
    stream.setTimeout(2000,()=>stream.destroy(Error('Status timeout')));
    await once(stream,'connect');
    stream.setTimeout(0);
    stream.unref();
  }
  await connect('');
  return {
    async send(id,state) {
      if (id!==current) {
        // A cancelled request must not close a running workspace.
        try { await connect(id); } catch { return; }
      }
      if (socket.writable) socket.write(states.get(state).byte);
    },
    close(){socket.destroy();}
  };
}

async function writeReceipt({status,temp},body,last,closing) {
  let moved=false,created=false;
  try {
    const handle=await open(temp,'wx');
    created=true;
    try { await handle.writeFile(body); } finally { await handle.close(); }
    // Windows readers can briefly prevent replacement even with FILE_SHARE_DELETE.
    // Retry only the file operation, for at most 2032 ms in delays.
    for (let wait=16;;wait*=2) {
      try {
        if (last && (closing || wait>16)) {
          const info=await lstat(status);
          if (!info.isFile() || info.size>1024 || (await readFile(status,'utf8'))!==last) return false;
        }
        await rename(temp,status);
        moved=true;
        return true;
      } catch (error) {
        if (process.platform!=='win32' || !['EPERM','EBUSY','EACCES'].includes(error.code) || wait>1024) throw error;
        await delay(wait);
      }
    }
  } finally {
    if (created && !moved) await rm(temp,{force:true}).catch(()=>{});
  }
}

// Keep the original positional interface for the watcher and injected relays.
export function workspaceControl(directory, launch, app, watcher=process.pid, alias=false, relay=null) {
  return createControl(workspaceOwner(directory,launch),app,watcher,alias,relay);
}

function createControl(owner,app,watcher,alias,relay) {
  const {launch,request}=owner;
  let current={id:'',paused:false}, last='', blocked='', checked, reveal, revealUntil;

  // A bounded request can change the theme state of this child only.
  async function readControl() {
    let value, info;
    try {
      // The host replaces request.json atomically. Never combine an old
      // timestamp with a new tray request (or renew an expired request).
      const entry=await lstat(request,{bigint:true});
      if (!entry.isFile() || entry.size>512n) return current;
      const file=await open(request,'r');
      try {
        info=await file.stat({bigint:true});
        if (!info.isFile() || info.dev!==entry.dev || info.ino!==entry.ino || info.size>512n) return current;
        const bytes=Buffer.alloc(513);
        const {bytesRead}=await file.read(bytes,0,bytes.length,0);
        if (bytesRead!==Number(info.size)) return current;
        value=JSON.parse(bytes.toString('utf8',0,bytesRead));
      } finally { await file.close(); }
    } catch (error) {
      // A temporarily unreadable request must not tear down a live child.
      if (['ENOENT','EBUSY','EACCES','EPERM','EIO','EMFILE','ENFILE'].includes(error.code) ||
          error instanceof SyntaxError) return current;
      throw error;
    }
    if (value?.launch!==launch || !isWorkspaceToken(value.id) || current.id===value.id ||
        !['pause','resume','check'].includes(value.action)) return current;
    current={id:value.id,paused:value.action==='check' ? current.paused : value.action==='pause'};
    if (value.action==='resume' && value.fromTray===true) {
      current.fromTray=true;
      // Leave time for the visibility check within the launcher's 11.5s wait.
      // A stalled watcher must not open the window minutes after a click.
      revealUntil=Number(info.mtimeMs)+10000;
    }
    return current;
  }

  async function publish(state) {
    const rule=states.get(state);
    if (!rule) throw Error('Invalid workspace state');
    const body=JSON.stringify({launch,app,watcher,id:current.id,state,...(alias?{alias:true}:{})});
    if (body===last || body===blocked || (rule.closing && !last)) return;
    if (relay) {
      await relay.send(current.id,state);
    } else {
      try {
        if (!await writeReceipt(owner,body,last,rule.closing)) return;
      } catch (error) {
        // After the first receipt, keep the live pipe on storage failure.
        // Leave this request unacknowledged until a fresh receipt is available.
        if (!last || !['ENOSPC','EDQUOT','EIO','EMFILE','ENFILE','EBUSY','EPERM','EACCES','EEXIST','EROFS'].includes(error.code))
          throw error;
        blocked=body;
        return;
      }
    }
    last=body;
    blocked='';
  }

  async function progress(sessions,expectedRevision,setupFailed=false,signInVisible=false,revealWorkspace) {
    const session=current.paused || expectedRevision===null ? null :
      [...sessions.values()].find(item=>!item.closed);
    // A tray request is a single user action. A later poll must never
    // reopen the window after the user has closed it again, even on failure.
    if (current.fromTray) {
      if (reveal?.id !== current.id) {
        reveal={id:current.id,shown:false};
        if (session && Date.now()<=revealUntil) {
          try { reveal.shown=await revealWorkspace(sessions.values())===true; }
          catch { /* Keep the watcher connected. The host reports a failed wake. */ }
        }
      }
      if (!reveal.shown) return publish('hidden');
    }
    if (!session) {
      checked=null;
      return publish(current.paused?'paused':signInVisible && !sessions.size?'onboarding':'pending');
    }
    if (checked?.session===session && checked.id===current.id && checked.revision===expectedRevision) return;
    const revision=expectedRevision===undefined ? '' :
      'window.__CODEX_DREAM_SKIN_STATE__?.revision==='+JSON.stringify(expectedRevision)+' && ';
    // Confirm only the mounted theme and its revision. Do not inspect chat.
    const active=await session.evaluate(
      "window===top && window.__CODEX_DREAM_SKIN_STATE__?.themeId==='leafvein' && "+revision+
      "!!document.getElementById('leafvein-print') && !!document.getElementById('leafvein-layout')?.shadowRoot"
    ).catch(()=>false);
    checked=active===true ? {session,id:current.id,revision:expectedRevision} : null;
    return publish(checked ? (setupFailed && !current.id ? 'unsaved' : 'active') : 'pending');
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

// Probe before spawning, without replacing a previous receipt. The host must
// authorize the relay before the helper connects to its reserved endpoint.
export async function openWorkspaceChannel(directory,launch,parent,{openProbe=open,connect=createConnection}={}) {
  const owner=workspaceOwner(directory,launch);
  let relay,control,child;
  try {
    const handle=await openProbe(owner.probe,'wx');
    try { await handle.writeFile('{}'); }
    finally { try { await handle.close(); } finally { await rm(owner.probe); } }
  } catch (error) {
    if (!parent?.relay || !['EPERM','EACCES','EROFS'].includes(error.code)) throw error;
    await parent.relay();
    relay=await statusRelay(launch,connect);
  }
  return {
    async start(processChild,watcher=process.pid) {
      child=processChild;
      control=createControl(owner,child.pid,watcher,parent?.alias,relay);
      await control.publish('pending');
      return control;
    },
    async finish() {
      if (!await workspaceExited(child)) throw Error('Workspace connection ended');
      await control.publish('exited');
    },
    async fail() {
      if (control) await control.publish('failed').catch(()=>{});
    },
    close(){relay?.close();}
  };
}
