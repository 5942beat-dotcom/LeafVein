// Only fixed movie selections and the native, interactive shortcut chooser
// are available. The signal does not accept paths, shell commands or URLs.
import fs from 'node:fs/promises';
import path from 'node:path';
import {shortcutRequest} from './shortcuts.mjs';

const signalName='__leafVeinOpeningReady';
const bridge='window.__CODEX_DREAM_SKIN_STATE__?.opening';
const kinds=['short','full'];

async function movie(root, mode) {
  if (!kinds.includes(mode)) return null;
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

// Called only after the app surface and the owning browser have been verified.
// The empty signal wakes the sender. Read an outstanding, one-use request
// from the main document, never a filename supplied by the signal's caller.
export async function attachOpening(session, root, transfer, cold = false) {
  let sending=false, queued=false;
  const send=async()=>{
    if (session.closed) return;
    if (sending) {queued=true;return;}
    sending=true;
    let id;
    try {
      const job=await session.evaluate(bridge+'?.take()');
      if (!job || !kinds.includes(job.mode) || typeof job.id!=='string' || !/^[a-f0-9]{24}$/.test(job.id)) return;
      id=job.id;
      const clip=await movie(root,job.mode);
      if (!clip) throw Error('Missing opening');
      await transfer(session,clip,id);
    } catch {
      if (id && !session.closed) await session.evaluate(bridge+'?.fail("'+id+'")').catch(()=>{});
    } finally {
      sending=false;
      if (queued&&!session.closed) {queued=false;void send();}
    }
  };
  const chooseShortcut=shortcutRequest(session,root);
  session.on('Runtime.bindingCalled',event=>{
    if (event.name!==signalName) return;
    if (event.payload==='') void send();
    if (event.payload==='shortcuts') void chooseShortcut();
  });
  await session.send('Runtime.addBinding',{name:signalName});
  // A provisional renderer can be replaced before the verified session owns
  // the target. Only the surviving document should start a movie.
  await session.evaluate(bridge+(cold===true?'?.ready(true)':'?.ready()'));
  void send();
}
