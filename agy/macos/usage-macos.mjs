// First-party Google CLI quota reader (macOS + Windows).
// Adapted from LeafVein agy/plugin/sidecars/opening/usage.mjs.
// Leave the user's global CLI, proxy settings and other themes alone.
import {execFile,spawn} from 'node:child_process'
import {promisify} from 'node:util'
import {createReadStream} from 'node:fs'
import {lstat,realpath} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import path from 'node:path'

const winSha='a96005a611213c9136a0d54c3b842076c2ee93ee7fd40455e24bd84da1203018'
const GOOGLE_TEAM_ID='EQHXZ8M8AV'
const MAX=256*1024
const limited=(s,ms=0)=>({phase:s,at:ms})
const run=promisify(execFile)

export function normalise(text,now=Date.now()){
  if(typeof text!=='string'||text.length>MAX)return limited('invalid')
  let raw
  try{raw=JSON.parse(text.trim())}catch{return limited('invalid')}
  if(raw?.status && raw.status!=='SUCCESS')return limited('unavailable')
  const groups=(raw?.command?.data||raw?.data||raw)?.groups
  if(!Array.isArray(groups))return limited('empty')
  const rows={}
  const seen=new Set()
  for(const group of groups){
    if(!Array.isArray(group?.buckets))continue
    for(const b of group.buckets){
      const id=b?.id||b?.bucketId
      if(typeof id!=='string'||!/^(gemini|3p)-(5h|weekly)$/.test(id))continue
      if(b.window&&b.window!==id.split('-')[1])continue
      if(seen.has(id)){delete rows[id];continue}
      seen.add(id)
      const f=b.remaining_fraction??b.remainingFraction
      if(!Number.isFinite(f)||f<0||f>1)continue
      const stamp=b.reset_time??b.resetTime
      let reset=0
      if(stamp!=null&&stamp!==''){
        if(typeof stamp!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(stamp))continue
        reset=Date.parse(stamp)
        if(!Number.isFinite(reset)||reset<=now-120000)continue
        if(reset<=now)reset=0
      }
      rows[id]={fraction:f,reset}
    }
  }
  return Object.keys(rows).length?{phase:'ready',at:now,rows}:limited('empty')
}

async function executableWin(data){
  const dir=path.join(data,'usage-1.6.4'),file=path.join(dir,'agy.exe')
  const sub=await lstat(dir),st=await lstat(file)
  if(!sub.isDirectory()||sub.isSymbolicLink()||!st.isFile()||st.isSymbolicLink()||st.size!==335365632)throw Error('invalid')
  return {dir,file,sub,st,platform:'win32'}
}

async function verifyExecutableWin({dir,file,sub,st},signal){
  const h=createHash('sha256')
  for await(const chunk of createReadStream(file,{signal}))h.update(chunk)
  if(h.digest('hex')!==winSha)throw Error('invalid')
  const [folder,current]=await Promise.all([lstat(dir),lstat(file)])
  if(!folder.isDirectory()||folder.ino!==sub.ino||folder.dev!==sub.dev||
     !current.isFile()||['ino','dev','ctimeMs','mtimeMs','size'].some(k=>current[k]!==st[k]))throw Error('invalid')
}

async function executableMac(data){
  const candidates=[
    path.join(data,'usage-macos','agy'),
    '/Applications/Gemini.app/Contents/Helpers/agy',
    '/opt/homebrew/bin/agy',
    '/usr/local/bin/agy'
  ]
  for(const candidate of candidates){
    try{
      const resolved=await realpath(candidate)
      const st=await lstat(resolved)
      if(!st.isFile()||st.size<1024*1024)continue
      return {dir:path.dirname(resolved),file:resolved,st,platform:'darwin'}
    }catch{}
  }
  const err=Error('missing')
  err.code='ENOENT'
  throw err
}

async function verifyExecutableMac({file,st},signal){
  await run('/usr/bin/codesign',['--verify','--strict',file],{signal,timeout:12000,maxBuffer:8192})
  const {stderr}=await run('/usr/bin/codesign',['-dvv',file],{signal,timeout:8000,maxBuffer:16384})
  const info=String(stderr||'')
  if(!info.includes('TeamIdentifier='+GOOGLE_TEAM_ID)||
     !info.includes('Authority=Developer ID Application: Google LLC ('+GOOGLE_TEAM_ID+')')){
    throw Error('invalid')
  }
  const current=await lstat(file)
  if(!current.isFile()||['ino','dev','ctimeMs','mtimeMs','size'].some(k=>current[k]!==st[k])){
    throw Error('invalid')
  }
}

const winProbe=String.raw`
$ErrorActionPreference='Stop'
$base=Join-Path $env:LOCALAPPDATA 'Programs\antigravity'
function Read-DewProcess([uint32]$number,[switch]$Desktop) {
  $fields=@('ParentProcessId','CreationDate','SessionId','ExecutablePath')
  if($Desktop){$fields+='CommandLine'}
  $row=Get-CimInstance Win32_Process -Filter "ProcessId=$number" -Property $fields
  if(!$row -or !$row.CreationDate -or !$row.ExecutablePath){exit 1}
  return $row
}
function Get-DewParent($child,[switch]$Desktop) {
  $row=Read-DewProcess $child.ParentProcessId -Desktop:$Desktop
  if($row.SessionId -ne $child.SessionId -or $row.CreationDate -gt $child.CreationDate){exit 1}
  return $row
}
$parent=Get-DewParent (Read-DewProcess $env:DEW_WORKER_PID)
if($parent.ExecutablePath -eq (Join-Path $env:SystemRoot 'System32\cmd.exe')){$parent=Get-DewParent $parent}
if($parent.ExecutablePath -ne (Join-Path $base 'resources\bin\language_server.exe')){exit 1}
$app=Get-DewParent $parent -Desktop
if($app.ExecutablePath -ne (Join-Path $base 'Antigravity.exe') -or [string]::IsNullOrWhiteSpace($app.CommandLine)){exit 1}
if($app.CommandLine.Contains('\"') -or $app.CommandLine.Split('"').Length % 2 -eq 0){exit 1}
$port='none'
foreach($token in [regex]::Matches($app.CommandLine,'(?:[^\s"]|"[^"]*")+')){
  $arg=$token.Value.Replace('"','')
  if($arg -eq '--'){break}
  if($arg -match '^--(?:type|no-proxy-server|proxy-auto-detect|proxy-pac-url)(?:=|$)'){exit 1}
  if($arg -notmatch '^--proxy-server(?:=|$)'){continue}
  if($port -ne 'none' -or $arg -notmatch '^--proxy-server=(?:http://)?(?:127\.0\.0\.1|localhost):([1-9][0-9]{3,4})$'){exit 1}
  $port=$Matches[1]
}
[Console]::Write($port)
`

async function currentPortWin(dir,signal){
  const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>
    /^(SystemRoot|SystemDrive|WINDIR|TEMP|TMP|USERPROFILE|APPDATA|LOCALAPPDATA|ProgramData|ProgramFiles|ProgramFiles\(x86\)|CommonProgramFiles|COMSPEC)$/i.test(k)))
  env.DEW_WORKER_PID=String(process.pid)
  const {stdout}=await run(shell,['-NoLogo','-NoProfile','-NonInteractive','-Command',winProbe],
    {env,signal,shell:false,windowsHide:true,timeout:9000,maxBuffer:2048})
  if(stdout==='none'){
    try{await lstat(path.join(dir,'port.txt'))}catch(e){if(e.code==='ENOENT')return ''}
    throw Error('missing host proxy')
  }
  if(!/^[1-9]\d{3,4}$/.test(stdout)||+stdout>65535)throw Error('invalid host proxy')
  return stdout
}

async function readPsRow(pid,signal){
  const {stdout}=await run('/bin/ps',['-ww','-o','ppid=,command=','-p',String(pid)],{signal,timeout:4000,maxBuffer:16384})
  const line=stdout.trim()
  const m=/^(\d+)\s+([\s\S]+)$/.exec(line)
  if(!m)return null
  return {ppid:Number(m[1]),command:m[2]}
}

export function extractProxyPortFromCmd(command){
  let port='none'
  const tokens=String(command||'').match(/(?:[^\s"]|"[^"]*")+/g)||[]
  for(const raw of tokens){
    const arg=raw.replace(/"/g,'')
    if(arg==='--')break
    if(/^--(?:type|no-proxy-server|proxy-auto-detect|proxy-pac-url)(?:=|$)/.test(arg))throw Error('conflicting proxy')
    if(!/^--proxy-server(?:=|$)/.test(arg))continue
    const m=/^--proxy-server=(?:http:\/\/)?(?:127\.0\.0\.1|localhost):([1-9][0-9]{3,4})$/.exec(arg)
    if(port!=='none'||!m||+m[1]>65535)throw Error('invalid host proxy')
    port=m[1]
  }
  return port==='none'?'':port
}

async function currentPortMac(data,signal){
  let pid=process.pid
  for(let depth=0;depth<6&&pid>1;depth++){
    const row=await readPsRow(pid,signal)
    if(!row)break
    if(row.command.startsWith('/Applications/Antigravity.app/Contents/MacOS/Antigravity')){
      const port=extractProxyPortFromCmd(row.command)
      if(!port){
        try{await lstat(path.join(data,'usage-macos','port.txt'))}catch(e){if(e.code==='ENOENT')return ''}
        throw Error('missing host proxy')
      }
      return port
    }
    pid=row.ppid
  }
  return ''
}

export async function officialUsage(data,signal){
  const isMac=process.platform==='darwin'
  let exe
  try{exe=await (isMac?executableMac(data):executableWin(data))}catch(e){return limited(e.code==='ENOENT'?'missing':'invalid')}
  if(signal.aborted)return limited('off')
  let port=''
  try{port=await (isMac?currentPortMac(data,signal):currentPortWin(exe.dir,signal))}catch{return limited(signal.aborted?'off':'unavailable')}
  if(signal.aborted)return limited('off')
  const env={...process.env,AGY_CLI_DISABLE_AUTO_UPDATE:'true'}
  if(port){
    for(const k in env)if(/^(https?|all|no)_proxy$/i.test(k))delete env[k]
    env.NO_PROXY='localhost,127.0.0.1,::1'
    env.HTTP_PROXY=env.HTTPS_PROXY='http://127.0.0.1:'+port
  }
  try{await (isMac?verifyExecutableMac(exe,signal):verifyExecutableWin(exe,signal))}catch{return limited(signal.aborted?'off':'invalid')}
  if(signal.aborted)return limited('off')
  return new Promise(resolve=>{
    let output='',finished=false,timer
    const child=spawn(exe.file,['usage','--json'],{
      cwd:exe.dir,env,stdio:['ignore','pipe','ignore'],windowsHide:true,shell:false
    })
    function finish(value,stop=false){
      if(finished)return
      finished=true;clearTimeout(timer);signal.removeEventListener('abort',abort)
      if(stop&&child.exitCode===null)try{child.kill()}catch{}
      output='';resolve(value)
    }
    function abort(){finish(limited('off'),true)}
    signal.addEventListener('abort',abort,{once:true})
    timer=setTimeout(()=>finish(limited('timeout'),true),25000)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data',s=>{
      if(finished)return
      if(output.length+s.length>MAX)return finish(limited('invalid'),true)
      output+=s
    })
    child.stdout.once('error',()=>finish(limited('unavailable'),true))
    child.once('error',()=>finish(limited('unavailable')))
    child.once('close',code=>{
      if(!finished)finish(code===0?normalise(output):limited('unavailable'))
    })
  })
}

export function usageReader(data,emit,read=officialUsage,clock=Date.now){
  let state=limited('off'),last=-Infinity,active=null
  function clear(){
    active?.abort()
    active=null;last=-Infinity;state=limited('off')
  }
  async function request(manual=false){
    const now=clock()
    const next=state.phase==='ready'?Math.min(last+300000,...Object.values(state.rows).map(x=>x.reset>0?x.reset:Infinity)):last+30000
    if(active||(now>=last&&(now-last<15000||(!manual&&now<next)))){
      emit(state);return
    }
    const source=active=new AbortController()
    last=now
    state=limited('loading',now)
    emit(state)
    let result
    try{result=await read(data,source.signal)}catch{result=limited('unavailable')}
    if(source!==active)return
    active=null
    state=result;emit(state)
  }
  return {request,clear}
}
