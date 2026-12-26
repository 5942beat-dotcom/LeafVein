// Standard launcher. The application chooses its own data root. No credentials,
// profile files, identifiers, existing browser sessions or stored presets enter here.
import { spawn } from 'node:child_process';
import { readFile, lstat, writeFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WorkspacePipe } from './workspace-pipe.mjs';
import { runWatch } from './injector.mjs';

const token = value => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
const target = /^[a-z]:\\(?:Program Files\\)?WindowsApps\\OpenAI\.Codex_\d+\.\d+\.\d+\.\d+_x64__2p2nqsd0c76g0\\app\\ChatGPT\.exe$/i;

// The PowerShell parent has already matched the Store manifest and signature.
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
export function workspaceControl(directory, launch, app, watcher=process.pid) {
  const request=path.join(directory,'request.json');
  const status=path.join(directory,'status.json');
  let current={id:'',paused:false}, last='', checked='', checkedSession;
  async function readControl() {
    let info, value;
    try {
      info=await lstat(request);
      if (!info.isFile() || info.size>512) return current;
      value=JSON.parse(await readFile(request,'utf8'));
    } catch (e) {
      if (e.code==='ENOENT' || e instanceof SyntaxError) return current;
      throw e;
    }
    if (value?.launch!==launch || !token(value.id) || current.id===value.id ||
        !['pause','resume','check'].includes(value.action)) return current;
    current={id:value.id, paused:value.action==='check' ? current.paused : value.action==='pause'};
    return current;
  }
  async function publish(state) {
    const body=JSON.stringify({launch,app,watcher,id:current.id,state});
    if (body===last) return;
    // A replacement launcher may already own the directory when a slow
    // previous client finally exits. Its shutdown must not erase the new ACK.
    if (state==='exited' || state==='failed') {
      if (!last) return;
      const info=await lstat(status);
      if (!info.isFile() || info.size>1024 || (await readFile(status,'utf8'))!==last) return;
    }
    const temp=status+'.'+launch+'.tmp';
    await writeFile(temp,body,{flag:'wx'});
    try {await rename(temp,status);}
    catch(err){await rm(temp,{force:true});throw err;}
    last=body;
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

async function start() {
  if (process.platform!=='win32' || !path.isAbsolute(process.env.LOCALAPPDATA || '')) throw Error('Unsupported environment');
  const spec=workspaceLaunch(process.argv.slice(2),process.env);
  const home=path.join(process.env.LOCALAPPDATA,'LeafVein');
  const folder=path.join(home,'workspace-v1');
  if (!(await lstat(folder)).isDirectory()) throw Error('Invalid workspace folder');
  // The standard watcher normally prints target IDs and diagnostic strings.
  // This entry records only the small, fixed status object above.
  console.log=console.info=console.warn=console.error=()=>{};
  const child=spawn(spec.executable,spec.args,spec.options);
  const pipe=new WorkspacePipe(child);
  const control=workspaceControl(folder,spec.launch,child.pid);
  try {
    await pipe.ready();
    await control.publish('pending');
    await runWatch({themeDir:path.join(home,'active'),coldOpening:true},{pipe,...control});
    if (!await workspaceExited(child)) throw Error('Workspace connection ended');
    await control.publish('exited');
  } catch {
    await control.publish('failed').catch(()=>{});
    process.exitCode=1;
  } finally {
    pipe.close();
    child.unref();
  }
}

if (path.resolve(process.argv[1] || '')===fileURLToPath(import.meta.url)) {
  start().catch(()=>{process.stderr.write('Workspace launch unavailable.\n');process.exitCode=1;});
}
