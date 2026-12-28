import fs from 'node:fs'
import path from 'node:path'
import {EventEmitter} from 'node:events'
import {fileURLToPath} from 'node:url'
import {leafLayoutModel,knownCity} from './layout-model.mjs'
const layoutModel=leafLayoutModel()

export const effectsOnly=false /*__DEW_FX__*/
export const releaseBuild=false /*__DEW_RELEASE__*/
export const root = fileURLToPath(new URL('../..',import.meta.url))
export const data = process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR ||
  path.join(process.env.USERPROFILE,'.gemini','antigravity','sidecar_data','rhinelab-dew','opening','data')
export const delay=ms=>new Promise(r=>setTimeout(r,ms))
export const read=name=>fs.readFileSync(path.join(root,name),'utf8').trim().replace(/;$/,'')
const voices=['ja','zh','en']
// Both the sidecar and DewAudio use 'ja' for films directly under media/.
export function openingMediaVoice(voice){
  if(!voices.includes(voice))return null
  return effectsOnly?'ja':voice
}
// The panel selects an enum, never a path. Match the Windows audio helper's 48 MiB bound.
export function openingFile(requestedVoice,mode){
  const voice=openingMediaVoice(requestedVoice)
  if(!voice||!['short','full'].includes(mode))return null
  try{
    let dir=root
    for(const segment of voice==='ja'?['media']:['media',voice]){
      dir=path.join(dir,segment)
      const d=fs.lstatSync(dir)
      if(!d.isDirectory()||d.isSymbolicLink())return null
    }
    const file=path.join(dir,mode+'.mp4')
    const st=fs.lstatSync(file)
    if(!st.isFile()||st.isSymbolicLink()||st.size<64||st.size>48*1024*1024)return null
    const fd=fs.openSync(file,'r')
    try{
      const hdr=Buffer.alloc(8)
      if(fs.readSync(fd,hdr,0,hdr.length,0)!==8||hdr.toString('ascii',4)!=='ftyp')return null
    }finally{fs.closeSync(fd)}
    return {file,size:st.size}
  }catch{return null}
}
export function forPanel(options){
  const openingReady={}
  for(const voice of voices)openingReady[voice]={
    short:!!openingFile(voice,'short'),full:!!openingFile(voice,'full')}
  return {...options,openingReady}
}
// AGY 2.43 changes the URL in place when switching conversations. Keep
// the existing workspace on both routes. Never retain conversation IDs.
export const workspacePath=/^\/(?:c\/[0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}\/?)?$/
export const guard=String.raw`window===top && location.protocol==='http:' && ['127.0.0.1','localhost'].includes(location.hostname) && !!location.port && ${workspacePath}.test(location.pathname) && !!window.electronNative && !!window.nativeNotifications && !!window.nativeStorage && !!window.extensions`
export function endpoints(){
  // Use only the existing AGY endpoint, never a user-supplied address or another app.
  const [port,route]=fs.readFileSync(path.join(process.env.APPDATA,'Antigravity','DevToolsActivePort'),'utf8').trim().split(/\r?\n/)
  if(!/^\d{2,5}$/.test(port)||+port>65535||!/^\/devtools\/browser\/[0-9a-f-]{36}$/i.test(route)) throw Error('endpoint')
  return {port,route}
}
export function kind(info){
  if(info.type!=='page')return ''
  if(info.url.startsWith('data:text/html;charset=utf-8,') && info.url.includes('logo-pulse'))return 'loading'
  try{
    const u=new URL(info.url)
    if(u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)&&u.port&&workspacePath.test(u.pathname))return 'hub'
  }catch{}
  return ''
}
export class Link extends EventEmitter{
  constructor(socket){super();this.ws=socket;this.pending=new Map;this.seq=0
    socket.onmessage=e=>{
      let msg;try{msg=JSON.parse(e.data)}catch{return}
      if(!msg.id){if(msg.method)this.emit(msg.method,msg.params);return}
      const item=this.pending.get(msg.id)
      if(!item)return
      this.pending.delete(msg.id);clearTimeout(item.timer)
      if(msg.error||msg.result?.exceptionDetails)item.fail(Error('command'))
      else item.ok(msg.result)
    }
    socket.onclose=()=>{
      for(const item of this.pending.values()){clearTimeout(item.timer);item.fail(Error('closed'))}
      this.pending.clear();this.emit('closed')
    }
    socket.onerror=()=>socket.close()
  }
  static async open(port,route){
    if(!/^\d+$/.test(port)||!/^\/devtools\/(browser|page)\/[0-9a-f-]+$/i.test(route))throw Error('address')
    const ws=new WebSocket('ws://127.0.0.1:'+port+route)
    await new Promise((ok,fail)=>{
      const timer=setTimeout(()=>{ws.close();fail(Error('timeout'))},2000)
      ws.onopen=()=>{clearTimeout(timer);ok()};ws.onerror=()=>{clearTimeout(timer);fail(Error('open'))}
    })
    return new Link(ws)
  }
  get closed(){return this.ws.readyState!==1}
  close(){this.ws.close()}
  send(method,params={}){
    if(this.ws.readyState!==1)return Promise.reject(Error('closed'))
    const id=++this.seq
    return new Promise((ok,fail)=>{
      const timer=setTimeout(()=>{this.pending.delete(id);fail(Error('timeout'))},4500)
      this.pending.set(id,{ok,fail,timer})
      this.ws.send(JSON.stringify({id,method,params}))
    })
  }
  async value(expression){
    const r=await this.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
    return r.result?.value
  }
  async call(objectId,method,...values){
    if(!['begin','chunk','play','stop','status','install','readPart'].includes(method))throw Error('operation')
    const r=await this.send('Runtime.callFunctionOn',{objectId,functionDeclaration:'function(...a){return this.'+method+'(...a)}',arguments:values.map(value=>({value})),returnByValue:true,awaitPromise:true})
    return r.result?.value
  }
}
function placeValue(value){
  if(typeof value==='string'&&knownCity(value))return value
  if(value?.source==='device'&&Number.isInteger(value.lat10)&&Math.abs(value.lat10)<=900&&
     Number.isInteger(value.lon10)&&Math.abs(value.lon10)<=1800)
    return {source:'device',lat10:value.lat10,lon10:value.lon10}
  if(Array.isArray(value)&&value.length===2&&value.every(Number.isFinite)&&Math.abs(value[0])<=90&&Math.abs(value[1])<=180)
    return value.map(n=>Number(n.toFixed(2)))
  return null
}
const DEFAULT_EXT=Object.freeze({
  bodyFont:'default',codeFont:'default',fontScale:100,chatBacking:0,codeBacking:0,
  completionEnabled:false,completionMinSec:15,completionBackgroundOnly:true,completionSound:false,completionVolume:30,
  quietHoursEnabled:false,quietHoursStart:1320,quietHoursEnd:480,
  overviewAvoidance:'avoid',planTier:'auto',muelsyseGreeting:true,greetingName:'',activeTab:'workspace'
})
const EXT_BODY_FONTS=['default','yahei','noto','wenkai','pingfang']
const EXT_CODE_FONTS=['default','cascadia','jetbrains','sarasa']
const EXT_PLAN_TIERS=['auto','free','pro','ultra','team']
const extClampStep5=(v,lo,hi,fb)=>Number.isFinite(v)?Math.round(Math.max(lo,Math.min(hi,v))/5)*5:fb
export function normalizeExt(raw){
  const src=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{}
  const pick=(k,list,fb)=>{const v=Object.getOwnPropertyDescriptor(src,k)?.value;return typeof v==='string'&&list.includes(v)?v:fb}
  const bool=(k,fb)=>{const v=Object.getOwnPropertyDescriptor(src,k)?.value;return typeof v==='boolean'?v:fb}
  const intRange=(k,lo,hi,fb)=>{const v=Object.getOwnPropertyDescriptor(src,k)?.value;return Number.isInteger(v)&&v>=lo&&v<=hi?v:fb}
  const minSec=Object.getOwnPropertyDescriptor(src,'completionMinSec')?.value
  return {
    bodyFont:pick('bodyFont',EXT_BODY_FONTS,DEFAULT_EXT.bodyFont),
    codeFont:pick('codeFont',EXT_CODE_FONTS,DEFAULT_EXT.codeFont),
    fontScale:extClampStep5(Object.getOwnPropertyDescriptor(src,'fontScale')?.value,90,125,DEFAULT_EXT.fontScale),
    chatBacking:extClampStep5(Object.getOwnPropertyDescriptor(src,'chatBacking')?.value,0,100,DEFAULT_EXT.chatBacking),
    codeBacking:extClampStep5(Object.getOwnPropertyDescriptor(src,'codeBacking')?.value,0,100,DEFAULT_EXT.codeBacking),
    completionEnabled:bool('completionEnabled',DEFAULT_EXT.completionEnabled),
    completionMinSec:[15,30,60].includes(minSec)?minSec:DEFAULT_EXT.completionMinSec,
    completionBackgroundOnly:bool('completionBackgroundOnly',DEFAULT_EXT.completionBackgroundOnly),
    completionSound:bool('completionSound',DEFAULT_EXT.completionSound),
    completionVolume:intRange('completionVolume',0,100,DEFAULT_EXT.completionVolume),
    quietHoursEnabled:bool('quietHoursEnabled',DEFAULT_EXT.quietHoursEnabled),
    quietHoursStart:intRange('quietHoursStart',0,1439,DEFAULT_EXT.quietHoursStart),
    quietHoursEnd:intRange('quietHoursEnd',0,1439,DEFAULT_EXT.quietHoursEnd),
    overviewAvoidance:pick('overviewAvoidance',['avoid','keep'],DEFAULT_EXT.overviewAvoidance),
    planTier:pick('planTier',EXT_PLAN_TIERS,DEFAULT_EXT.planTier),
    muelsyseGreeting:bool('muelsyseGreeting',DEFAULT_EXT.muelsyseGreeting),
    greetingName:(()=>{const v=Object.getOwnPropertyDescriptor(src,'greetingName')?.value;return typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,24):''})(),
    activeTab:pick('activeTab',['workspace','appearance','alerts'],DEFAULT_EXT.activeTab)
  }
}
export function prefs(input){
  const place=placeValue(input?.place)
  const look=input?.look==='solar'&&place?'solar':['light','dark'].includes(input?.look)?input.look:'follow'
  const mode=input?.enabled===false?'off':['off','trace','short','full'].includes(input?.mode)?input.mode:'short'
  return {mode,muted:input?.muted===true,enabled:mode!=='off',wallpaper:input?.wallpaper!==false,
    voice:voices.includes(input?.voice)?input.voice:'ja',
    frame:['cover','contain'].includes(input?.frame)?input.frame:'auto',
    volume:Number.isInteger(input?.volume)&&input.volume>0&&input.volume<=100?input.volume:45,
    live:input?.live!==false,switchMotion:input?.switchMotion!==false,
    landing:input?.landing==='new'?'new':'resume',quota:input?.quota===true,
    speed:input?.speed===undefined?input?.quota===true:input.speed===true,
    whispers:input?.whispers===true,showTimer:input?.showTimer===true,
    whisperMinutes:[30,45,50,60,90].includes(input?.whisperMinutes)?input.whisperMinutes:50,
    whisperVolume:Number.isInteger(input?.whisperVolume)&&input.whisperVolume>=0&&input.whisperVolume<=100?input.whisperVolume:35,
    custom:input?.custom===true,look,place,layout:layoutModel.read(input?.layout)||layoutModel.defaults(),
    ext:normalizeExt(input?.ext)}
}
export function inputPrefs(input){
  if(!input||!['save','preview'].includes(input.action)||Object.hasOwn(input,'openingReady'))return null
  const result=prefs(input)
  for(const k of Object.keys(result)){
    if(k==='layout'){if(!layoutModel.read(input.layout))return null}
    else if(k==='ext'){if(input.ext!==undefined&&JSON.stringify(normalizeExt(input.ext))!==JSON.stringify(result.ext))return null}
    else if(k==='place'){if(JSON.stringify(input.place)!==JSON.stringify(result.place))return null}
    else if(input[k]!==result[k])return null
  }
  return result
}
// Validate the complete form, then commit only the controls edited in this
// window. Never take image ownership or an obsolete layout from a stale form.
export function panelSelection(msg,current,savedRevision=0){
  const next=inputPrefs(msg)
  if(!next)return null
  if(msg.action!=='save'||msg.changedFields===undefined)return next.custom===current.custom?next:null
  if(!Array.isArray(msg.changedFields))return null
  const fields=new Set(msg.changedFields)
  if(msg.unconfirmed!==undefined){
    if(!msg.unconfirmed||typeof msg.unconfirmed!=='object'||Array.isArray(msg.unconfirmed)||
       !Number.isSafeInteger(msg.saveRevision))return null
    for(const [key,revision] of Object.entries(msg.unconfirmed)){
      if(!Number.isSafeInteger(revision)||revision<1||revision>=msg.saveRevision)return null
      if(revision>savedRevision)fields.add(key)
    }
  }
  const merged={...current,ext:{...current.ext}}
  for(const key of fields){
    if(typeof key!=='string'||key==='custom')return null
    if(key.startsWith('ext.')){
      const name=key.slice(4)
      if(!Object.hasOwn(next.ext,name))return null
      merged.ext[name]=next.ext[name]
    }else{
      if(!Object.hasOwn(next,key)||key==='ext'||(key==='layout'&&next.custom!==current.custom))return null
      merged[key]=next[key]
    }
  }
  return inputPrefs({...merged,action:'save'})
}
// Keep appearance, layout and the preferred language shared. The three switches
// that authorize sound or timed whispers must not enable speech after using FX.
// Legacy readers see only the trilingual switches at the top level.
function readStored(recover=false){
  const file=path.join(data,'settings.json')
  let raw
  try{raw=fs.readFileSync(file)}
  catch(error){if(error.code==='ENOENT')return null;throw error}
  try{return JSON.parse(raw.toString('utf8'))}
  catch(error){
    if(!(error instanceof SyntaxError)||!recover)throw error
    // Preserve the original bytes on the first explicit save, never on a read.
    fs.writeFileSync(file+'.invalid-'+Date.now()+'-'+process.pid,raw,{flag:'wx'})
    return null
  }
}
function audioChoices(saved,completionSound=saved?.ext?.completionSound){
  return {muted:saved?.muted!==false,whispers:saved?.whispers===true,
    completionSound:completionSound===true}
}
function withAudio(value,choices){
  return {...value,muted:choices?.muted!==false,whispers:choices?.whispers===true,
    ext:{...value?.ext,completionSound:choices?.completionSound===true}}
}
let unreadableSettings=false
export function settings(){
  try{
    const saved=readStored()
    unreadableSettings=false
    if(!releaseBuild)return prefs(saved)
    return prefs(withAudio(saved,effectsOnly?saved?.effectsAudio:audioChoices(saved)))
  }catch(error){
    // A temporary I/O error at startup must not turn the shown defaults into a write.
    unreadableSettings=!(error instanceof SyntaxError)
    return prefs({muted:releaseBuild})
  }
}
let writes=0
// A Windows reader can briefly prevent replacement of the destination.
// Keep this serialized in the sidecar, not the UI. Reuse the completed
// temporary file, wait at most 27 ms, and still surface persistent locks.
const retryWait=[3,8,16]
const sleepWord=new Int32Array(new SharedArrayBuffer(4))
function replaceFile(tmp,dest){
  for(let attempt=0;;attempt++){
    try{return fs.renameSync(tmp,dest)}
    catch(error){
      if(process.platform!=='win32'||error.code!=='EPERM'||attempt>=retryWait.length)throw error
      Atomics.wait(sleepWord,0,0,retryWait[attempt])
    }
  }
}
export function replaceData(dest,content){
  if(path.dirname(dest)!==path.resolve(data))throw Error('data path')
  fs.mkdirSync(data,{recursive:true})
  const tmp=dest+'.'+process.pid+'.'+Date.now()+'.'+(++writes)+'.tmp'
  const fd=fs.openSync(tmp,'wx')
  try{
    try{fs.writeFileSync(fd,content)}finally{fs.closeSync(fd)}
    replaceFile(tmp,dest)
  }catch(error){
    try{fs.unlinkSync(tmp)}catch{}
    throw error
  }
}
export function store(name,record){
  if(releaseBuild&&name==='settings'){
    if(unreadableSettings)throw Error('Reload settings before saving')
    const prior=readStored(true)
    if(effectsOnly)record={...withAudio(record,audioChoices(prior)),effectsAudio:audioChoices(record)}
    else if(prior?.effectsAudio)record={...record,effectsAudio:audioChoices(prior.effectsAudio,prior.effectsAudio.completionSound===true)}
  }
  replaceData(path.resolve(data,name+'.json'),JSON.stringify(record,null,2))
}

