// Only fixed movie selections and native, interactive dialogs are available.
// The signal does not accept paths, shell commands or URLs.
import fs from 'node:fs/promises';
import path from 'node:path';
import {openingExchange} from './opening-exchange.mjs';
import {preferenceWatch} from './preference-watch.mjs';
import {desktopActions,openingSound} from './desktop-actions.mjs';
import {shortcutRequest} from './shortcuts.mjs';
import {locationRequest} from './location.mjs';
import {followAudio,openingCuts} from './opening-audio.mjs';

const signalName='__leafVeinOpeningReady';
const bridge='window.__CODEX_DREAM_SKIN_STATE__?.opening';
const arrival='document[Symbol.for("leafvein.arrival.v1")]?.movie?.bridge';
const kinds=['short','full'];

async function movie(root, mode) {
  if (!openingCuts.includes(mode)) return null;
  const dir=path.resolve(root,'..','cinema');
  const filename=path.join(dir,mode+'.mp4');
  let handle;
  try {
    if (!(await fs.lstat(dir)).isDirectory()) return null;
    const file=await fs.lstat(filename);
    if (!file.isFile()||file.size<64||file.size>48*1024*1024) return null;
    handle=await fs.open(filename,'r');
    const header=Buffer.alloc(12);
    if ((await handle.read(header,0,12,0)).bytesRead!==12 || header.toString('ascii',4,8)!=='ftyp') return null;
    return {mediaType:'video',mediaMime:'video/mp4',mediaPath:filename,mediaSize:file.size};
  } catch { return null; }
  finally { await handle?.close(); }
}

export async function openingModes(root) {
  const files=await Promise.all(kinds.map(mode=>movie(root,mode)));
  return kinds.filter((mode,i)=>files[i]);
}

// The initial document gets only a single fixed cut. Its receiver moves
// with the same player into the workspace, even half way through a chunk.
export function openingBridge(early=false) {
  return early?'('+arrival+' ?? '+bridge+')':bridge;
}

export async function sendOpening(session,root,transfer,early=false,cold=early) {
  let id;
  try {
    const job=await session.evaluate((early?arrival:bridge)+'?.take()');
    if (!job || !openingCuts.includes(job.mode) || typeof job.id!=='string' || !/^[a-f0-9]{24}$/.test(job.id)) return;
    id=job.id;
    const clip=await movie(root,job.mode);
    if (!clip || session.closed) throw Error('Missing opening');
    const audible=cold===true&&job.sound===true;
    if(cold===true)openingSound(audible?'requested':'muted');
    const result=await transfer(session,clip,id,early,audible);
    if(audible&&result?.needsAudio===true&&!session.closed){
      const signal=action=>session.evaluate(openingBridge(early)+'?.audio("'+id+'","'+action+'")');
      void followAudio(root,job.mode,action=>{
        if(action==='failed')openingSound('failed');
        return signal(action);
      });
    }
    return true;
  } catch {
    if (id && !session.closed) await session.evaluate(openingBridge(early)+'?.fail("'+id+'")').catch(()=>{});
  }
}

// Called only after the app surface and the owning browser have been verified.
// The empty signal wakes the sender. Read an outstanding, one-use request
// from the main document, never a filename supplied by the signal's caller.
export async function attachOpening(session, root, transfer, cold = false, exchange = null) {
  let sending=false, queued=false, first=cold===true;
  const send=async()=>{
    if (session.closed) return;
    if (sending) {queued=true;return;}
    sending=true;
    try {
      if(await sendOpening(session,root,transfer,false,first))first=false;
    } finally {
      sending=false;
      if (queued&&!session.closed) {queued=false;void send();}
    }
  };
  const native=desktopActions(session,root);
  const inbox=exchange?openingExchange(session,root,exchange.scope):null;
  const preferences=exchange?(exchange.receiver??=preferenceWatch(root,exchange.scope)).attach(session,inbox):null;
  const chooseShortcut=shortcutRequest(session,root);
  const location=locationRequest(session,root);
  session.on('Runtime.bindingCalled',event=>{
    if (event.name!==signalName) return;
    if (event.payload==='') void send();
    if(inbox&&event.payload==='copy-decision')void inbox(event.payload);
    if(preferences&&typeof event.payload==='string'&&event.payload.startsWith('preferences-'))void preferences(event.payload);
    if (['diagnostics','updates','migration'].includes(event.payload)) void native(event.payload);
    if (event.payload==='shortcuts') void chooseShortcut();
    if (event.payload==='location') void location.request();
    if (event.payload==='location-cancel') location.cancel();
  });
  await session.send('Runtime.addBinding',{name:signalName});
  // The early player has already claimed its one-use request. A replaced
  // document or an already-mounted workspace can still use the normal path.
  await session.evaluate(bridge+(cold===true?'?.ready(true)':'?.ready()'));
  void send();
  if(inbox&&exchange.pending){
    // Defer while a film or native modal is active. No background polling or
    // write takes place while waiting for the first real workspace.
    let attempts=0;
    const revisit=async()=>{
      if(session.closed||!exchange.pending)return;
      const status=await reviewAvailable(exchange,inbox);
      if(status==='busy'&&++attempts<24)setTimeout(revisit,1000).unref();
    };
    setTimeout(revisit,450).unref();
  }
}

// Several workspace windows can mount at once. A busy page must yield to
// the next eligible one, but a visible preview owns the prompt for this run.
export async function reviewAvailable(exchange,inbox) {
  if(!exchange.pending)return 'none';
  if(exchange.checking)return 'busy';
  exchange.checking=true;
  try {
    const outcome=await inbox('auto');
    if(outcome==='review'||outcome==='none')exchange.pending=false;
    return outcome;
  } finally {exchange.checking=false}
}
