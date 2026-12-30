// Only an already verified workspace can request these native tools.
// A renderer never supplies a path, command line or environment variable.
import {spawn} from 'node:child_process';
import {lstatSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const engine=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const flags=new Map([['diagnostics','--diagnostics'],['updates','--updates'],['migration','--migration']]);
const ui='window.__CODEX_DREAM_SKIN_STATE__?.opening';
export const workspace=String.raw`window===window.top&&location.protocol==='app:'&&
  ((location.host==='-'&&location.pathname==='/index.html')||
   (location.host==='codex'&&(location.pathname==='/'||location.pathname==='/index.html')))&&
  (!location.search||!/^\/avatar-overlay(?:\/|$)/.test(new URLSearchParams(location.search).get('initialRoute')||''))`;

let dialogOpen=false, completed=0;

// Only finite outcomes from local components. No quota readings, media,
// device names, workspace values or page data cross this boundary.
const recent={};
export function usageResult(available){recent.usage=available===true?'ready':'empty'}
export function openingSound(result){
  if(['muted','failed','requested'].includes(result))recent.audio=result;
}
export function desktopEnvironment(action){
  const env=Object.create(null);
  for(const name of ['SystemRoot','WINDIR','SystemDrive','TEMP','TMP','USERPROFILE',
    'APPDATA','LOCALAPPDATA','ProgramData','ProgramFiles','ProgramFiles(x86)','ProgramW6432']){
    const value=process.env[name];
    if(value!==undefined)env[name]=value;
  }
  // Prevent Node from implicitly copying these into an explicitly supplied env.
  // Undefined entries are omitted from the child environment block.
  env.NODE_V8_COVERAGE=undefined;
  env.NODE_OPTIONS=undefined;
  const run=process.env.LEAFVEIN_RUN_ID;
  if(typeof run==='string'&&/^[a-f0-9]{32}$/.test(run))env.LEAFVEIN_RUN_ID=run;
  if(action==='diagnostics'){
    if(recent.usage==='empty')env.LEAFVEIN_EMPTY_USAGE='1';
    if(recent.audio==='muted'||recent.audio==='failed')env.LEAFVEIN_OPENING_AUDIO=recent.audio;
  }
  return env;
}

export function nativePath(root){
  if(process.platform!=='win32'||root!==engine||path.basename(root).toLowerCase()!=='engine'){
    throw Error('Invalid desktop engine');
  }
  const dir=path.dirname(root), exe=path.join(dir,'LeafVein.exe');
  // Keep the local metadata checks and spawn in the same event-loop turn.
  const base=lstatSync(root),parent=lstatSync(dir);
  if(base.isSymbolicLink()||!base.isDirectory())throw Error('Invalid desktop root');
  if(parent.isSymbolicLink()||!parent.isDirectory())throw Error('Invalid desktop directory');
  const file=lstatSync(exe);
  if(file.isSymbolicLink()||!file.isFile()||file.nlink!==1)throw Error('Invalid desktop executable');
  return exe;
}

function launch(root,action,opened){
  const exe=nativePath(root),dir=path.dirname(exe);
  return new Promise((resolve,reject)=>{
    const child=spawn(exe,[flags.get(action)],{
      cwd:dir,shell:false,stdio:'ignore',detached:action==='updates',env:desktopEnvironment(action)
    });
    child.once('error',reject);
    child.once('spawn',opened);
    child.once('exit',code=>code===0?resolve():reject(Error('Desktop tool failed')));
    // Restart waits for this helper to exit after the workspace closes.
    // The dialog must survive the Windows helper, and must not keep its
    // event loop alive. Exit feedback is still delivered while connected.
    if(action==='updates')child.unref();
  });
}

export function desktopActions(session,root,open=launch){
  let checking=false, navigation=0;
  session.on?.('Page.frameNavigated',event=>{if(!event.frame?.parentId)navigation++});
  return async function(action){
    if(!flags.has(action)||session.closed||checking)return;
    checking=true;
    const documentId=navigation, before=completed;
    const current=()=>!session.closed&&navigation===documentId;
    const key=JSON.stringify(action);
    const report=async status=>{
      if(!current())return;
      try{
        await session.evaluate(`${workspace}&&void ${ui}?.desktopDone(${key},"${status}")`);
      }catch{/* A disconnected or replaced document cannot receive status. */}
    };
    try{
      // Check inside the document too: both transports await returned promises.
      const valid=await session.evaluate(`${workspace}&&document.hidden===false&&
        document.hasFocus()===true&&navigator.userActivation.isActive===true&&
        ${ui}?.takeDesktop(${key})===true`);
      if(valid!==true||!current())return;
      // Another session may have opened AND finished while validation awaited.
      if(dialogOpen||before!==completed){await report('failed');return}
      dialogOpen=true;
      let announced,result;
      try{
        await open(root,action,()=>{if(!result)announced??=report('open')});
        result='done';
      }catch{result='failed'}
      finally{dialogOpen=false;completed++}
      if(announced)await announced;
      await report(result);
    }catch{/* Never retry a missing or disconnected document's click. */}
    finally{checking=false}
  };
}
