"use strict";
// A short-lived parent for the isolated watcher. The binary, script, port,
// profile and log names are fixed. Only the already verified browser token
// and the cold-start flag are accepted. Report process identity, never logs.
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');

function launch(args,env,create=spawn){
  const home=env.LEAFVEIN_LOG_DIR;
  if(!home || home!==path.join(env.LOCALAPPDATA,'LeafVein') ||
      ![1,2].includes(args.length) || !/^[a-zA-Z0-9._-]{1,200}$/.test(args[0]) ||
      (args.length===2 && args[1]!=='--cold-opening')) throw Error('Invalid watcher input');
  const childEnv={...env};
  delete childEnv.LEAFVEIN_LOG_DIR;
  const handles=[];
  let logs='OK';
  const options=[path.join(__dirname,'injector.mjs'),'--watch','--port','9437','--browser-id',
    args[0],'--theme-dir',path.join(home,'active'),...args.slice(1)];
  try {
    try {
      for(const file of ['skin.log','error.log']){
        const target=path.join(home,file);
        const prior=fs.lstatSync(target,{throwIfNoEntry:false});
        if(prior && (!prior.isFile() || prior.isSymbolicLink() || prior.nlink!==1)) throw Error();
        // Open before truncating. Do not damage data via a link or a hardlink.
        const fd=fs.openSync(target,prior?'r+':'wx');
        handles.push(fd);
        const checked=fs.fstatSync(fd);
        if(!checked.isFile() || checked.nlink!==1 || (prior && (checked.ino!==prior.ino || checked.dev!==prior.dev))) throw Error();
      }
      // If either log cannot be opened or verified, preserve both previous logs.
      for(const fd of handles)fs.ftruncateSync(fd,0);
    } catch (error) {
      logs=['EPERM','EACCES','EROFS','EBUSY','ENOSPC','EIO'].includes(error?.code)?error.code:'UNAVAILABLE';
    }
    const stdio=logs==='OK'?['ignore',...handles]:'ignore';
    return {child:create(process.execPath,options,{env:childEnv,detached:true,windowsHide:true,stdio}),logs};
  } finally {
    for(const fd of handles) try{fs.closeSync(fd)}catch{}
  }
}

if(require.main===module){
  try {
    const {child,logs}=launch(process.argv.slice(2),process.env);
    child.once('error',()=>{process.exitCode=1});
    child.once('spawn',()=>{child.unref();process.stdout.write(JSON.stringify({pid:child.pid,logs}));});
  } catch {process.exitCode=1}
}
module.exports={launch};
