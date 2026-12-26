// This is only a request to show an interactive chooser. Window code
// cannot choose a link, supply arguments, or answer the native confirmation.
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

let dialogOpen=false;
async function launch(root,opened,original){
  if(process.platform!=='win32')throw Error('Windows only');
  const script=path.resolve(root,'ShortcutDialog.ps1');
  if(!(await fs.lstat(script)).isFile())throw Error('Missing dialog');
  const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  await new Promise((resolve,reject)=>{
    const child=spawn(shell,['-NoLogo','-NoProfile','-NonInteractive','-STA','-File',script,...(original?['-Original']:[])],{
      windowsHide:true,shell:false,stdio:'ignore',cwd:path.dirname(script),
      env:{...process.env,PSModulePath:'',NODE_OPTIONS:'',LEAFVEIN_USAGE_CLI:''}
    });
    child.once('error',reject);
    child.once('spawn',opened);
    child.once('exit',code=>code===0?resolve():reject(Error('Dialog failed')));
  });
}

export function shortcutRequest(session,root,open=launch){
  const ui='window.__CODEX_DREAM_SKIN_STATE__?.opening';
  let checking=false;
  const report=value=>{
    if(!session.closed)void session.evaluate(ui+'?.shortcutDone('+value+')').catch(()=>{});
  };
  return async()=>{
    if(session.closed||checking)return;
    checking=true;
    try{
      const valid=await session.evaluate("location.protocol==='app:'&&window===window.top&&!document.hidden&&"+
        "document.hasFocus()&&navigator.userActivation.isActive&&"+ui+'?.takeShortcut()');
      if(valid!==true||session.closed)return;
      if(dialogOpen){report('false');return}
      dialogOpen=true;
      try{
        await open(root,()=>report('"open"'),session.nativeProfile===true);
        report('true');
      }catch{report('false')}
      finally{dialogOpen=false}
    }catch{/* A navigated or disconnected document cannot request a dialog. */}
    finally{checking=false}
  };
}
