// The signed, bundled CLI exposes the same ChatGPT rate windows as the app.
// Only anonymous measurements leave this module, never the source response.
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import path from "node:path";
import {createHash} from "node:crypto";
import {createReadStream,promises as fs} from "node:fs";

// Only retry a denied launch with a byte-identical desktop CLI.
async function digest(file,signal) {
  signal?.throwIfAborted();
  const hash=createHash("sha256");
  for await(const block of createReadStream(file,{signal,highWaterMark:1024*1024})) hash.update(block);
  return hash.digest("hex");
}
async function desktopCopy(cli,signal) {
  const local=process.env.LOCALAPPDATA;
  if(!local||!path.isAbsolute(local))return;
  const root=path.join(local,"OpenAI","Codex","bin");
  if(!(await fs.lstat(root)).isDirectory())return;
  const original=await fs.lstat(cli,{bigint:true});
  if(!original.isFile())return;
  let expected;
  for(const dir of await fs.readdir(root,{withFileTypes:true})){
    signal?.throwIfAborted();
    if(!dir.isDirectory()||!/^[a-f0-9]{16}$/i.test(dir.name))continue;
    const file=path.join(root,dir.name,"codex.exe");
    const info=await fs.lstat(file,{bigint:true}).catch(()=>null);
    if(!info?.isFile()||info.size!==original.size)continue;
    // Hash the bundled CLI once, only when a candidate could match.
    expected??=await digest(cli,signal);
    try {
      if(await digest(file,signal)!==expected)continue;
      // A desktop update can replace the pathname while the stream is open.
      const current=await fs.lstat(file,{bigint:true});
      if(current.isFile()&&current.dev===info.dev&&current.ino===info.ino&&
         current.size===info.size&&current.mtimeNs===info.mtimeNs)return file;
    } catch {signal?.throwIfAborted()}
  }
}

export function usageSnapshot(reply, at=Date.now()) {
  const buckets=reply?.rateLimitsByLimitId;
  const legacy=reply?.rateLimits;
  const bucket=buckets?.codex ?? (!legacy?.limitId || legacy.limitId==="codex" ? legacy : null);
  const windowFor=minutes=>{
    const item=[bucket?.primary,bucket?.secondary].find(w=>w?.windowDurationMins===minutes);
    if (!Number.isFinite(item?.usedPercent)) return null;
    // Keep the measurement intact for pacing. Round only the visible label.
    const remaining=Math.max(0,Math.min(100,100-item.usedPercent));
    const reset=Number.isSafeInteger(item.resetsAt) && item.resetsAt>0 && item.resetsAt<253402300800 ? item.resetsAt : null;
    return {remaining,reset};
  };
  return {status:bucket?"ready":"unavailable",at,five:windowFor(300),week:windowFor(10080)};
}

export async function readUsage(cli,signal,query=queryUsage) {
  signal?.throwIfAborted();
  try{return await query(cli,signal)}
  catch(error){
    signal?.throwIfAborted();
    if(!["EPERM","EACCES"].includes(error?.code))throw error;
    let copy;
    try{copy=await desktopCopy(cli,signal)}
    catch{ /* A missing directory or unreadable source leaves the original launch error. */ }
    signal?.throwIfAborted();
    if(!copy)throw error;
    return query(copy,signal);
  }
}

function queryUsage(cli,signal) {
  // A fresh stdio connection on each refresh keeps no auxiliary service or auth cache.
  return new Promise((resolve,reject)=>{
    signal?.throwIfAborted();
    const child=spawn(cli,["app-server","--stdio"],{
      cwd:path.dirname(cli),windowsHide:true,stdio:["pipe","pipe","ignore"],shell:false
    });
    let settled=false,initialized=false;
    const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
    const timeout=setTimeout(()=>finish(null),18000);
    const abort=()=>finish(null);
    signal?.addEventListener("abort",abort,{once:true});
    let teardown;
    function finish(value,error){
      if(settled)return;
      settled=true;
      signal?.removeEventListener("abort",abort);
      clearTimeout(timeout);
      lines.close();
      child.stdin.end();
      if(child.pid&&child.exitCode===null)teardown=setTimeout(()=>{if(child.exitCode===null)child.kill()},2000);
      if(value)resolve(value);else reject(error??new Error("Usage not available"));
    }
    // Once a PID exists, a later error must not start a second query.
    child.once("error",error=>finish(null,child.pid?null:error));
    child.once("close",()=>{finish(null);clearTimeout(teardown)});
    child.stdin.on("error",()=>finish(null));
    child.stdout.on("error",()=>finish(null));
    const send=request=>child.stdin.write(JSON.stringify(request)+"\n");
    lines.on("line",line=>{
      if(settled || line.length>1048576)return;
      let message;
      try{message=JSON.parse(line)}catch{return}
      if(!message||typeof message!=="object")return;
      if(message.id===1&&!initialized){
        if(!message.result)return finish(null);
        initialized=true;
        send({method:"initialized",params:{}});
        send({method:"account/rateLimits/read",id:2});
      }else if(message.id===2&&initialized){
        finish(message.result?usageSnapshot(message.result):null);
      }
    });
    send({id:1,method:"initialize",params:{clientInfo:{name:"leafvein_meter",title:"Local usage display",version:"1.0.0"}}});
  });
}

// Reuse the wallpaper watcher's lifecycle and its verified, connected app pages.
// Never accept a command, executable or request parameter from a page.
export function makeUsageMonitor(cli,read=readUsage,report=null) {
  let snapshot=null,nextProbe=0,busy=false,previouslyVisible=false;
  async function check(sessions,now,signal){
    const pages=await Promise.all([...sessions.values()].map(async session=>{
      try{
        const state=await session.evaluate('(()=>{const s=window.__CODEX_DREAM_SKIN_STATE__;if(location.protocol!=="app:"||s?.themeId!=="leafvein"||!s.rl09Usage)return null;return {shown:!document.hidden,at:s.rl09Usage.stamp()}})()');
        if(state&&typeof state.shown==="boolean"&&Number.isFinite(state.at))return {session,...state};
      }catch{ /* The app can dispose of the page during a refresh. */ }
      return null;
    }));
    const live=pages.filter(Boolean);
    if(!live.length||signal?.aborted)return;
    const visible=live.some(p=>p.shown);
    const age=now-(snapshot?.at||0);
    const reset=[snapshot?.five,snapshot?.week].some(w=>w?.reset&&w.reset*1000>snapshot.at&&w.reset*1000<=now);
    const due=age>=180000 || (age>=60000&&(!previouslyVisible||snapshot?.status!=="ready")) || reset;
    previouslyVisible=visible;
    if(!snapshot || (visible&&due)){
      try{snapshot=cli?await read(cli,signal):usageSnapshot(null)}
      catch{snapshot=usageSnapshot(null)}
      if(!signal?.aborted && report)report(Boolean(snapshot.status==='ready'&&(snapshot.five||snapshot.week)));
    }
    for(const {session,at} of live){
      if(signal?.aborted)return;
      if(at===snapshot.at || ![...sessions.values()].includes(session))continue;
      try{
        await session.evaluate('(()=>{const s=window.__CODEX_DREAM_SKIN_STATE__;if(location.protocol==="app:"&&s?.themeId==="leafvein")s.rl09Usage?.paint('+JSON.stringify(snapshot)+')})()');
      }catch{ /* The next check hydrates the replacement page. */ }
    }
  }
  return async function tick(sessions,now=Date.now(),signal){
    if(busy||!sessions.size||now<nextProbe||signal?.aborted)return;
    nextProbe=now+12000;
    busy=true;
    try{await check(sessions,now,signal)}finally{busy=false}
  };
}
