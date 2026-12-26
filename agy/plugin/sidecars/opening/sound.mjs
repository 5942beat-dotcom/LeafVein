// Only handle a denied autoplay, while the video element is muted.
// No additional host volume/mute changes. EOF and a 1.8 s native watchdog
// release the short-lived process even if the sidecar goes away.
import {spawn} from 'node:child_process'
import {delay,root,openingMediaVoice} from './bridge.mjs'
import path from 'node:path'
const film="globalThis[Symbol.for('rhine.dew.v1')]"
function helper(mode,voice){
  if(!['short','full'].includes(mode)||!['ja','zh','en'].includes(voice))throw Error('unknown sound')
  return spawn(path.join(root,'native','DewAudio.exe'),[mode,voice],{stdio:['pipe','pipe','ignore'],windowsHide:true,shell:false})
}
export function stopAudio(entry){
  entry.audioKey=null
  entry.endNative?.()
}
export async function audioFallback(entry,selection,start=helper){
  const voice=openingMediaVoice(selection.voice)
  if(!voice||!['short','full'].includes(selection.mode))return
  const {link}=entry
  const token=entry.audioKey
  const state=()=>link.value(film+'?.soundState()')
  const switchTrack=enable=>link.value(film+'?.setNative('+enable+')')
  let child,driving=false,failed=false
  const end=()=>{
    if(entry.endNative===end)delete entry.endNative
    if(child&&!child.stdin.destroyed&&!child.stdin.writableEnded)child.stdin.end(Buffer.from([0,0,0]))
  }
  try{
    // Allow 8 s for the first frame, 3 s for the ring and 1 s of slack.
    let preparationPolls=0,playbackPolls=0
    for(;;){
      if(token!==entry.audioKey)return
      const p=await state()
      if(token!==entry.audioKey||!p?.active||p.mode!==selection.mode||p.direct)return
      if(p.preparing===true){
        if(++preparationPolls>120)return
      }else{
        // M can be toggled during the ring. Honor the final choice at play.
        if(p.muted??selection.muted)return
        if(p.forced&&p.elementMuted)break
        if(++playbackPolls===24)return
      }
      await delay(100)
    }
    // Recheck in the renderer: Esc or M may have arrived since the last sample.
    driving=!!await switchTrack(true)
    if(!driving||token!==entry.audioKey)return
    child=start(selection.mode,voice)
    entry.endNative=end
    const ready=await new Promise(done=>{
      const timer=setTimeout(()=>done(false),1800)
      const finish=ok=>{clearTimeout(timer);done(ok)}
      child.on('error',()=>{failed=true;finish(false)})
      child.stdin.on('error',()=>{failed=true;finish(false)})
      child.once('exit',()=>{failed=true;finish(false)})
      let reply=''
      const read=buf=>{
        reply+=buf.toString()
        if('ready'.startsWith(reply)&&reply.length<5)return
        child.stdout.off('data',read)
        finish(reply.trim()==='ready')
      }
      child.stdout.on('data',read)
    })
    if(!ready||entry.audioKey!==token)return
    for(let n=0;n<265&&!failed&&entry.audioKey===token;n++){
      const p=await state()
      if(!p?.active||!p.native||!p.elementMuted||p.mode!==selection.mode||entry.audioKey!==token)break
      const ms=Math.round(p.time*1000)
      if(!Number.isInteger(ms)||ms<0||ms>16000)break
      const gain=p.muted||p.paused?0:selection.volume
      if(!Number.isInteger(gain)||gain<0||gain>100)break
      child.stdin.write(Buffer.from([ms&255,ms>>8,gain]))
      await delay(72)
    }
  }catch{}finally{
    end()
    if(driving&&entry.audioKey===token)await switchTrack(false).catch(()=>{})
  }
}
