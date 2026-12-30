// Standard launcher. The application chooses its own data root. No credentials,
// profile files, identifiers, existing browser sessions or stored presets enter here.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { getSystemErrorName } from 'node:util';
import { lstat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isWorkspaceToken, openWorkspaceChannel } from './workspace-control.mjs';

export { workspaceControl, workspaceExited } from './workspace-control.mjs';

const target = /^[a-z]:\\(?:Program Files\\)?WindowsApps\\OpenAI\.Codex_\d+\.\d+\.\d+\.\d+_x64__2p2nqsd0c76g0\\app\\ChatGPT\.exe$/i;

// The parent has already matched the Store manifest and signature.
// Never forward command-line options, debugger settings or a profile override.
export function workspaceLaunch(args, inherited) {
  const [executable, launch] = args;
  if (args.length !== 2 || !target.test(executable) || !isWorkspaceToken(launch)) throw Error('Invalid application');
  const env = {};
  for (const [key,value] of Object.entries(inherited)) {
    if (/^CODEX_ELECTRON_USER_DATA_PATH$/i.test(key) && value) throw Error('Custom data directory');
    if (!/^(?:LEAFVEIN_|DREAMSKIN_|CODEX_DREAM_SKIN_|CODEX_APP_TOOLS_PIPE_PATH$|ELECTRON_|NODE_OPTIONS$|NODE_USE_ENV_PROXY$)/i.test(key)) env[key]=value;
  }
  return {executable, launch, args:['--remote-debugging-pipe'], options:{
    cwd:path.win32.dirname(executable), env, shell:false, stdio:['ignore','ignore','ignore','pipe','pipe']
  }};
}

export async function runWorkspace(runtime,spawnChild,watch,parent) {
  let stage='LV-W-INIT', child, channel;
  try {
    if (runtime.platform!=='win32' || !path.isAbsolute(runtime.env.LOCALAPPDATA || '')) throw Error('Unsupported environment');
    const spec=workspaceLaunch(runtime.argv.slice(2),runtime.env);
    const home=path.join(runtime.env.LOCALAPPDATA,'LeafVein');
    const folder=path.join(home,'workspace-v1');
    if (!(await lstat(folder)).isDirectory()) throw Error('Invalid workspace folder');
    const {WorkspacePipe}=await import('./workspace-pipe.mjs');
    const runWatch=watch ?? (await import('./injector.mjs')).runWatch;

    await parent?.prepare?.();
    stage='LV-W-STORAGE';
    channel=await openWorkspaceChannel(folder,spec.launch,parent);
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
      const control=await channel.start(child,runtime.pid);

      stage='LV-W-WATCH';
      await runWatch({themeDir:path.join(home,'active'),coldOpening:true},{pipe,...control});
      await channel.finish();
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
    if (stage==='LV-W-STORAGE') {
      if (['EPERM','EACCES','EEXIST','EROFS','ENOSPC','EIO','EBUSY'].includes(error?.code)) stage+=' '+error.code;
      runtime.exitCode=0x4c57;
    }
    runtime.stderr.write(stage+'\n');
    await channel?.fail();
  } finally { channel?.close(); }
}

if (path.resolve(process.argv[1] || '')===fileURLToPath(import.meta.url)) {
  // Watcher diagnostics may contain target IDs or application data.
  console.log=console.info=console.warn=console.error=()=>{};
  await runWorkspace(process,spawn);
}
