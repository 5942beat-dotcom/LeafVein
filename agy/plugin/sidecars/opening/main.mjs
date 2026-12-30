import fs from 'node:fs'
import {locationRequest} from './location.mjs'
import {audioFallback,stopAudio} from './sound.mjs'
import {stock,importFromPanel,customBytes,encodedLimit} from './import.mjs'
import path from 'node:path'
import {Link,root,data,read,guard,kind,settings,panelSelection,store,delay,endpoints,openingFile,forPanel,effectsOnly,releaseBuild} from './bridge.mjs'
import {usageReader} from './usage.mjs'

const previewOnly = process.argv.includes('--verify-once')
const version = JSON.parse(read('plugin.json')).version
// On a sidecar-only reload the running AGY supervisor can retain its old argv.
// During a legacy reload, both installed manifests must agree on the new release.
if(process.argv[2]&&!previewOnly&&process.argv[2]!==version){
  const installed=JSON.parse(read('sidecars/opening/sidecar.json'))
  if(!['1.4.6','1.4.7','1.0.0','1.0.1'].includes(process.argv[2])||version!=='1.0.2'||installed.command!=='node'||
    JSON.stringify(installed.args)!==JSON.stringify(['--no-warnings','main.mjs',version]))
    throw Error('Mismatched plugin version')
}
const binding = '__rhineDewEvent1'
const panel = "globalThis[Symbol.for('rhine.dew.panel.v1')]"
const extKey = "globalThis[Symbol.for('rhine.dew.ext.v1')]"
const film = "globalThis[Symbol.for('rhine.dew.v1')]"
const paper = "globalThis[Symbol.for('rhine.dew.print.v1')]"
const unpaint = "globalThis[Symbol.for('rhine.dew.loading.v1')]?.();document.getElementById('rhinelab-dew-loading')?.remove();document.getElementById('rhinelab-dew-loading-css')?.remove();true"
const source = {ext:read('dew-agy-ext.js'),panel:read('panel.js'),layer:read('loading.js'),movie:read('renderer.js'),print:read('wallpaper.js')}
// Prefer local language-specific overrides independently for each event.
// Unlabelled user clips predate language selection and belong to Japanese.
function loadCompletionClips(voice){
  const out={voice,complete:[],approval:[]}
  if(!['ja','zh','en'].includes(voice)||effectsOnly)return out
  const sources=[[data,voice],[root,voice]]
  if(voice==='ja')sources.splice(1,0,[data,''])
  for(const [base,language] of sources){
    const needed=['complete','approval'].filter(k=>!out[k].length)
    if(!needed.length)break
    let dir=base,names
    try{
      for(const segment of ['', 'audio', 'completion', language]){
        dir=path.join(dir,segment)
        const st=fs.lstatSync(dir)
        if(!st.isDirectory()||st.isSymbolicLink())throw Error('unsafe audio path')
      }
      if(base===root){
        names=['complete-01.mp3','complete-02.mp3','approval-01.mp3']
        if(language==='zh')names.push('approval-02.mp3','approval-03.mp3')
      }else names=fs.readdirSync(dir).sort((a,b)=>a.localeCompare(b))
    }catch{continue}
    for(const name of names){
      const match=/^(complete|approval)[^\\/:*?"<>|\x00-\x1f]*\.(mp3|wav|ogg)$/i.exec(name)
      if(!match)continue
      const category=match[1].toLowerCase()
      if(!needed.includes(category)||out[category].length>=8)continue
      const file=path.join(dir,name)
      let buf
      try{
        const st=fs.lstatSync(file)
        if(!st.isFile()||st.isSymbolicLink()||st.size<=12||st.size>512*1024)continue
        buf=fs.readFileSync(file)
        if(buf.length!==st.size)continue
      }catch{continue}
      const ext=match[2].toLowerCase()
      const valid=(ext==='mp3'&&(buf.toString('latin1',0,3)==='ID3'||(buf[0]===0xff&&(buf[1]&0xe0)===0xe0)))||
        (ext==='wav'&&buf.toString('latin1',0,4)==='RIFF'&&buf.toString('latin1',8,12)==='WAVE')||
        (ext==='ogg'&&buf.toString('latin1',0,4)==='OggS')
      if(!valid)continue
      const mime=ext==='mp3'?'audio/mpeg':ext==='wav'?'audio/wav':'audio/ogg'
      out[category].push({name,dataUrl:'data:'+mime+';base64,'+buf.toString('base64')})
    }
  }
  return out
}
const pages = new Map()
let browser, stopping=false, options=settings(),initialHub=true
// Only the selected language crosses the bridge. Send an empty selection
// too, so a missing pack can never reuse the previous language's recordings.
let completionClips=loadCompletionClips(options.voice)
const installClips=()=>extKey+'?.setClips?.('+JSON.stringify(completionClips)+');'
const quota=usageReader(data,(sample,refreshAt)=>{
  if(stopping||previewOnly||!options.quota)return
  for(const e of pages.values()){
    if(e.kind!=='hub'||!e.bound||e.retired||!e.link||e.link.closed)continue
    void e.link.value('('+guard+') && '+panel+'?.usage?.('+JSON.stringify({...sample,refreshAt})+')').catch(()=>{})
  }
})
let image=null
if(options.custom)try{image=customBytes()}catch{options=stock(options)}
const report=(phase,details={})=>{
  const status={version,pid:process.pid,at:new Date().toISOString(),phase,...details}
  if(previewOnly) console.log(JSON.stringify(status))
  else try{store('status',status)}catch{console.error('Could not save opening status')}
}
const reportHost=phase=>report(phase,{enabled:options.enabled,mode:options.mode,voice:options.voice,
  complete:completionClips.complete.length,approval:completionClips.approval.length})
async function release(entry){
  entry.retired=true
  entry.location?.cancel()
  stopAudio(entry)
  clearInterval(entry.heartbeat)
  const link=entry.link
  if(!link)return
  try{
    if(entry.kind==='hub'){
      await link.value(panel+'?.dispose();delete '+extKey+';delete globalThis.'+binding)
      await link.send('Runtime.removeBinding',{name:binding})
    }else await link.value(unpaint)
  }catch{}
  link.close()
}
function followSound(entry,selection){
  stopAudio(entry)
  entry.audioKey=Symbol()
  void audioFallback(entry,selection)
}
async function play(entry,selection,automatic){
  const link=entry.link
  if(entry.busy||stopping)return
  entry.busy=true
  let objectId
  try{
    if(!selection.enabled||!await link.value('('+guard+') && !'+film+'?.status().active')||selection.voice!==options.voice)return
    const trace=selection.mode==='trace'
    const media=trace?null:openingFile(selection.voice,selection.mode)
    if(!media){
      if(!trace&&!automatic){
        await link.value(panel+'?.openingUnavailable()')
        report('opening-unavailable',{mode:selection.mode,voice:selection.voice})
        return
      }
      // With wallpaper enabled its first visible layout already draws the rings.
      if(!automatic||!selection.wallpaper){
        const shown=await link.value(paper+'?.reveal()')
        if(!shown)await link.value(panel+'?.trace()')
      }
      report('trace',{automatic,missing:!trace})
      return
    }
    const {file,size}=media
    const response=await link.send('Runtime.evaluate',{expression:source.movie,objectGroup:'dew-film'})
    objectId=response.result?.objectId
    if(!objectId||selection.voice!==options.voice||!await link.call(objectId,'begin',selection.mode,selection.muted,size,
      {frame:selection.frame,live:selection.live,volume:selection.volume,automatic}))return
    const bytes=fs.readFileSync(file)
    if(bytes.length!==size)throw Error('size')
    const block=384*1024
    for(let pos=0;pos<size;pos+=block){
      if(selection.voice!==options.voice||entry.retired)return
      const end=Math.min(size,pos+block)
      const count=await link.call(objectId,'chunk',bytes.toString('base64',pos,end))
      if(count===-1)return // Esc or click while buffering
      if(count!==end)throw Error('stream')
    }
    if(selection.voice!==options.voice||!await link.call(objectId,'play'))throw Error('play')
    if(selection.voice!==options.voice)return
    followSound(entry,selection)
    report('play-requested',{automatic,mode:selection.mode,voice:selection.voice})
  }catch{
    if(objectId)await link.call(objectId,'stop','stream-error').catch(()=>{})
    report('play-failed')
  }finally{
    if(objectId)await link.send('Runtime.releaseObjectGroup',{objectGroup:'dew-film'}).catch(()=>{})
    entry.busy=false
  }
}
async function wallpaper(entry,reset=false){
  const link=entry.link
  // Reconcile the newest request after any decode already in progress.
  // Rapid toggles need just one queued refresh per window.
  if(reset){entry.refresh=true;entry.failed=false}
  if(stopping||entry.installing||entry.failed)return
  entry.installing=true
  const refresh=entry.refresh
  entry.refresh=false
  let group=false
  try{
    if(!await link.value(guard))return
    if(refresh||!options.wallpaper)await link.value(paper+'?.dispose()')
    if(!options.wallpaper||entry.refresh)return
    group=true
    const response=await link.send('Runtime.evaluate',{expression:source.print,objectGroup:'dew-print'})
    const {objectId}=response.result
    const images=options.custom&&image?[image,null]:['day','night'].map(name=>fs.readFileSync(path.join(root,'assets',name+'.png'),'base64'))
    if(!objectId||!await link.call(objectId,'install',...images))throw Error('print')
    await link.value(panel+'?.refresh()')
  }catch{
    if(!entry.refresh){entry.failed=true;report('wallpaper-unavailable')}
  }finally{
    if(group)await link.send('Runtime.releaseObjectGroup',{objectGroup:'dew-print'}).catch(()=>{})
    entry.installing=false
    if(entry.refresh&&link.ws.readyState===1)void wallpaper(entry)
  }
}
async function paint(entry){
  if(stopping||entry.retired||entry.link.closed)return
  if(!options.enabled){await entry.link.value(unpaint);return}
  const response=await entry.link.value(source.layer)
  if(response?.painted)report('native-logo')
}
function publish(selected,replaceImage=false,origin,revision){
  const changed=options.wallpaper!==selected.wallpaper
  const quotaChanged=options.quota!==selected.quota
  const voiceChanged=options.voice!==selected.voice
  options=selected
  if(voiceChanged)completionClips=loadCompletionClips(options.voice)
  const payload=(voiceChanged?installClips():'')+panel+'?.update('+JSON.stringify(forPanel(options))
  if(quotaChanged&&!options.quota)quota.clear()
  for(const current of pages.values()){
    if(!current.link||current.retired)continue
    if(current.kind==='loading')void paint(current).catch(()=>{})
    else {
      if(voiceChanged)stopAudio(current)
      const stopPrevious=voiceChanged?film+'?.stop("voice-changed");':''
      const reply=current!==origin?'':replaceImage?',undefined,true':revision!==undefined?','+revision:''
      void current.link.value(stopPrevious+payload+reply+')').then(()=>{
        if(changed||replaceImage)void wallpaper(current,true)
        if(quotaChanged&&options.quota&&!previewOnly)void quota.request()
      }).catch(()=>{})
    }
  }
  report('saved',{mode:options.mode,wallpaper:options.wallpaper})
}
async function receiveImage(link){
  // A single 10 MiB PNG becomes ~14 MiB when base64 encoded. Keep the
  // temporary string in its renderer and fetch it in bounded responses.
  const group='dew-upload'
  try{
    const {result}=await link.send('Runtime.evaluate',{expression:panel+'?.takeImage()',objectGroup:group})
    if(!result?.objectId)throw Error('no image')
    const pieces=[]
    let total=0
    const block=512*1024
    for(let pos=0;pos<encodedLimit;pos+=block){
      const part=await link.call(result.objectId,'readPart',pos,block)
      if(!Number.isInteger(part?.total)||part.total<1||part.total>encodedLimit||part.total%4||
         (pos&&total!==part.total)||typeof part.text!=='string'||part.text.length!==Math.min(block,part.total-pos))throw Error('image part')
      total=part.total
      pieces.push(part.text)
      if(pos+part.text.length===total)return pieces.join('')
    }
    throw Error('incomplete transfer')
  }finally{
    await link.send('Runtime.releaseObjectGroup',{objectGroup:group}).catch(()=>{})
  }
}
async function onAction(entry,event){
  if(stopping||event.name!==binding||typeof event.payload!=='string'||event.payload.length>4096)return
  let msg
  try{msg=JSON.parse(event.payload)}catch{return}
  if(msg?.action==='opening-ended'){
    if(entry.bound&&!entry.retired&&Object.keys(msg).length===1)stopAudio(entry)
    return
  }
  if(msg?.action==='usage'||msg?.action==='usage-open'){
    if(!previewOnly&&options.quota&&Object.keys(msg).length===1&&entry.bound&&!entry.retired&&
        await entry.link.value('('+guard+') && !document.hidden').catch(()=>false))
      void quota.request(msg.action==='usage')
    return
  }
  if(msg?.action==='location'||msg?.action==='location-cancel'){
    if(Object.keys(msg).length!==1||!entry.location||previewOnly)return
    if(msg.action==='location')await entry.location.request()
    else entry.location.cancel()
    return
  }
  if(msg?.action==='import'||msg?.action==='restore'){
    if(entry.updating)return
    entry.updating=true
    try{
      if(msg.action==='import'){
        const encoded=await receiveImage(entry.link)
        const selected=importFromPanel(encoded,options)
        image=encoded;publish(selected,true,entry)
      }else if(options.custom){
        const selected=stock(options)
        store('settings',selected)
        image=null;publish(selected,true,entry)
      }
    }catch{await entry.link.value(panel+'?.failed(true)').catch(()=>{})}
    finally{entry.updating=false}
    return
  }
  if(msg?.action==='preview'){
    const selected=panelSelection(msg,options)
    if(selected)void play(entry,selected,false)
    return
  }
  if(msg?.action!=='save')return
  const revision=Number.isSafeInteger(msg.saveRevision)&&msg.saveRevision>0?msg.saveRevision:undefined
  try{
    const selected=panelSelection(msg,options,entry.savedRevision)
    if(!selected)throw Error('invalid settings')
    store('settings',selected)
    entry.savedRevision=revision
    publish(selected,false,entry,revision)
  }catch{
    report('preferences-error')
    const reply=revision===undefined?'':','+revision
    await entry.link.value(panel+'?.update('+JSON.stringify(forPanel(options))+reply+')!==false&&'+panel+'?.failed(false)').catch(()=>{})
  }
}
async function attachHub(entry){
  const link=entry.link
  // A build that only knew the home URL detached its panel on entering
  // a chat but left a cached player. Replace either stale part on upgrade.
  if(!entry.recovering&&await link.value('('+guard+') && (!!'+panel+' || !!'+film+' || !!'+extKey+') && !'+film+'?.status().active').catch(()=>false)){
    await link.value(panel+'?.dispose();delete '+extKey+';delete '+film)
  }
  if(!previewOnly)entry.location=locationRequest(link,root)
  link.on('Runtime.bindingCalled',event=>onAction(entry,event))
  // Start at the first visible paint of a new main document. A live install
  // on an old document, a sidecar reconnect and ordinary refocus stay quiet.
  let checking=false
  const check=async()=>{
    if(checking||stopping)return
    checking=true
    try{
      const state=await link.value('('+guard+') && !!document.documentElement && ({age:performance.now(),visible:!document.hidden,reduced:matchMedia("(prefers-reduced-motion: reduce)").matches,bound:typeof globalThis.'+binding+'==="function",extReady:'+extKey+'?.version===15,installed:!!'+panel+',printed:!!'+paper+',started:!!globalThis[Symbol.for("rhine.dew.boot.v1")]})')
      if(!state)return
      // A renderer reload can replace the JS global while preserving the same
      // target and CDP session. Recover the binding before resuming the UI.
      if(!entry.bound||!state.bound){
        if(entry.bound){
          await link.send('Runtime.removeBinding',{name:binding}).catch(()=>{})
          entry.bound=false
        }
        await link.send('Runtime.addBinding',{name:binding})
        if(!await link.value('typeof globalThis.'+binding+'==="function"'))return
        entry.bound=true
      }
      if(!state.extReady&&state.installed){
        // Defer replacement of an older mounted panel until its movie ends.
        if(await link.value('!!'+film+'?.status()?.active'))return
        await link.value(panel+'?.dispose()')
        state.installed=state.printed=false
      }
      if(!state.installed){
        entry.savedRevision=0
        if(!await link.value(source.ext))return
        if(!await link.value(installClips()+'('+source.panel+')('+JSON.stringify(forPanel(options))+')'))return
        entry.usageStarted=false
        entry.failed=false
        reportHost('ready')
      }else {
        if(entry.recovering){
          // An interrupted transfer cannot continue on a new JS handle.
          // A complete buffer can still play. Apply the current language before
          // resuming sound so a disconnected page cannot restart an old voice.
          const {voice}=options
          const state=await link.value('if('+film+'?.status()?.phase==="loading")'+film+'?.stop("transfer-closed");'+
            installClips()+panel+'?.update('+JSON.stringify(forPanel(options))+');'+
            film+'?.setNative(false);'+film+'?.soundState()')
          if(state?.active&&!state.direct&&voice===options.voice&&!entry.retired)
            followSound(entry,{mode:state.mode,volume:state.volume,muted:state.muted,voice})
        }
        await link.value(panel+'?.ping();'+paper+'?.sync()')
      }
      if(!previewOnly&&options.quota&&state.visible&&(!entry.usageStarted||entry.recovering)){
        entry.usageStarted=true
        void quota.request()
      }
      entry.recovering=false
      if(options.wallpaper&&!state.printed)void wallpaper(entry)
      if(state.started){initialHub=false;return}
      const eligible=!previewOnly&&state.age<20000
      if(eligible&&!state.visible)return
      const claimed=await link.value('(()=>{const k=Symbol.for("rhine.dew.boot.v1");if(globalThis[k])return false;globalThis[k]=true;return true})()')
      if(eligible&&claimed&&initialHub&&options.landing==='new')await link.value(panel+'?.newChat()')
      initialHub=false
      if(eligible&&claimed&&options.enabled&&!state.reduced)void play(entry,options,true)
    }catch{}finally{checking=false}
  }
  link.on('Page.domContentEventFired',check)
  link.on('Page.loadEventFired',check)
  await link.send('Page.enable')
  entry.heartbeat=setInterval(check,4000)
  await check()
  for(const ms of [90,220,380,650,1100,1800]){
    if(stopping||link.ws.readyState!==1)break
    if(await link.value('!!globalThis[Symbol.for("rhine.dew.boot.v1")]').catch(()=>false))break
    await delay(ms);await check()
  }
}
function discover(port,info,attempt=0){
  const type=kind(info),id=info.targetId
  let previous=pages.get(id)
  if(previous&&previous.kind===type)return
  if(previous){
    pages.delete(id)
    void release(previous)
  }
  if(!type||!id||stopping)return
  const entry={kind:type,recovering:attempt>0}
  pages.set(id,entry)
  ;(async()=>{
    for(const ms of [0,150,600]){
      if(ms)await delay(ms)
      if(pages.get(id)!==entry||stopping)return
      try{entry.link=await Link.open(port,'/devtools/page/'+id);break}catch{}
    }
    if(!entry.link){if(pages.get(id)===entry)pages.delete(id);return}
    if(pages.get(id)!==entry||stopping){entry.link.close();return}
    const link=entry.link,attachedAt=Date.now()
    link.once('closed',()=>{
      clearInterval(entry.heartbeat)
      stopAudio(entry)
      entry.retired=true
      if(pages.get(id)!==entry)return
      // A page socket can close while the window and browser session live
      // on. Confirm that exact page still exists before reconnecting. Limit
      // a burst to two attempts, reset after 20 s of a healthy connection.
      const count=Date.now()-attachedAt>20000?0:attempt
      if(stopping||count>=2||browser?.ws.readyState!==1){pages.delete(id);return}
      // Keep this entry until reconnection so title changes cannot turn it
      // into a fresh attachment with no knowledge of the interrupted page.
      void delay(count?650:180).then(async()=>{
        if(stopping||pages.get(id)!==entry||browser?.ws.readyState!==1)return
        const {targetInfo}=await browser.send('Target.getTargetInfo',{targetId:id})
        if(!stopping&&pages.get(id)===entry&&targetInfo?.targetId===id&&kind(targetInfo)===type){
          pages.delete(id)
          discover(port,targetInfo,count+1)
        }
      }).catch(()=>{}).finally(()=>{if(pages.get(id)===entry)pages.delete(id)})
    })
    if(type==='loading'){
      link.on('Page.domContentEventFired',()=>void paint(entry).catch(()=>{}))
      await link.send('Page.enable')
      await paint(entry)
    }else await attachHub(entry)
  })().catch(()=>{report('attach-failed');entry.link?.close()})
}
async function shutdown(){
  if(stopping)return
  stopping=true
  quota.clear()
  await Promise.allSettled([...pages.values()].map(release))
  pages.clear()
  browser?.close()
  process.exit(0)
}
process.once('SIGTERM',shutdown)
process.once('SIGINT',shutdown)
if(previewOnly)setTimeout(shutdown,80000).unref()
for(let attempt=0;attempt<12&&!stopping;attempt++){
  try{
    const {port,route}=endpoints()
    browser=await Link.open(port,route)
    const closed=new Promise(done=>browser.once('closed',done))
    // A tray-only host has no panel yet. Replace stale PID/version information
    // as soon as the real host connects, reserving 'ready' for a mounted panel.
    if(!previewOnly)reportHost('connected')
    for(const event of ['Target.targetCreated','Target.targetInfoChanged'])
      browser.on(event,({targetInfo})=>discover(port,targetInfo))
    browser.on('Target.targetDestroyed',({targetId})=>{
      clearInterval(pages.get(targetId)?.heartbeat)
      pages.get(targetId)?.link?.close()
      pages.delete(targetId)
    })
    await browser.send('Target.setDiscoverTargets',{discover:true,filter:[{type:'page'}]})
    await closed
    await shutdown()
  }catch{
    browser?.close()
    if(attempt===0)report('waiting-for-app')
    await delay(Math.min(4000,250*(attempt+1)))
  }
}
if(!stopping){
  report('endpoint-unavailable')
  // A plain AGY launch cannot acquire the missing switch after startup.
  // The packaged sidecar stops cleanly for this session, and real failures still restart.
  process.exitCode=releaseBuild&&!previewOnly?0:1
}
