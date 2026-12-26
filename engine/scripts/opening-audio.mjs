// A private stdin pipe to one short-lived Windows audio voice. The page
// controls the current opening's clock and mute switch, never a path or URL.
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

// Use the same finite list for file transfer and the Windows fallback.
export const openingCuts=Object.freeze(['short','full','short-zh','full-zh','short-en','full-en']);

async function launch(root,mode){
  const exe=path.resolve(root,'LeafVein.Audio.exe');
  if(process.platform!=='win32'||!(await fs.lstat(exe)).isFile())throw Error('No audio helper');
  return spawn(exe,[mode],{cwd:root,shell:false,windowsHide:true,stdio:['pipe','pipe','ignore']});
}

export async function followAudio(root,mode,signal,start=launch){
  if(!openingCuts.includes(mode))return;
  let child,timeout;
  try{
    child=await start(root,mode);
    const failed=new Promise((_,reject)=>{
      const stop=()=>reject(Error('Audio unavailable'));
      for(const target of [child,child.stdin,child.stdout])target.once('error',stop);
      child.once('exit',stop);
      timeout=setTimeout(stop,1400);
    });
    const ready=new Promise(resolve=>{
      let text='';
      child.stdout.setEncoding('ascii').on('data',data=>{
        text+=data;
        if(text.length>12||text.includes('\n'))resolve(text.trim()==='ready');
      });
    });
    if(!await Promise.race([ready,failed]))throw Error('Invalid audio response');
    clearTimeout(timeout);
    if(await Promise.race([signal('start'),failed])!==true)return;
    const until=Date.now()+(mode.startsWith('short')?10500:18500);
    while(Date.now()<until){
      // One request in flight. The renderer wakes it immediately for a
      // pause, mute or skip, and periodically to correct clock drift.
      const state=await Promise.race([signal('clock'),failed]);
      if(state==null)return;
      const {ms,gain}=state;
      if(!Number.isInteger(ms)||ms<0||ms>16000||
         !Number.isInteger(gain)||gain<0||gain>100)throw Error('Invalid playback state');
      const data=Buffer.allocUnsafe(3);
      data.writeUInt16LE(ms);data[2]=gain;
      if(!child.stdin.write(data))throw Error('Audio not consuming updates');
    }
    throw Error('Opening timeout');
  }catch{
    // Keep the film and the manual speaker control usable on Windows
    // editions without a decoder or an active playback device.
    child?.stdin.destroy();
    try{await signal('failed')}catch{}
  }finally{
    clearTimeout(timeout);
    child?.stdin.end();
  }
}
