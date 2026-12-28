import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import {locationRequest} from '../agy/plugin/sidecars/opening/location.mjs'

function dialog(show,accept=true){
  const session=new EventEmitter(), replies=[]
  session.value=async expr=>{
    if(expr.endsWith('?.take()'))return {id:'9'.repeat(24),dark:true}
    replies.push(JSON.parse(expr.match(/\.finish\("[0-9a-f]+",(.+)\)$/)[1]))
    return accept
  }
  return {replies,session,...locationRequest(session,'test',show)}
}

test('Do not claim a window is visible or accept coordinates before the native acknowledgement',async()=>{
  for(const show of [async()=>({status:'ok',lat10:0,lon10:0}),async()=>{throw Error('launch failed')}]){
    const d=dialog(show)
    await d.request()
    assert.deepEqual(d.replies,[{status:'opening'},{status:'notShown'}])
  }
  let launched=false
  const rejected=dialog(async()=>{launched=true},false)
  await rejected.request()
  assert.equal(launched,false)
})

test('Show once, wait for native ready, then forward a bounded result or a failure',async()=>{
  for(const result of [{status:'cancelled'},{status:'denied'},{status:'timeout'},
    {status:'ok',lat10:0,lon10:0},{status:'ok',lat10:905,lon10:0}]){
    let ready=false
    const d=dialog(async(_,dark,signal,notify)=>{
      assert.equal(dark,true)
      assert.equal(signal.aborted,false)
      ready=await notify()
      assert.equal(await notify(),false)
      return result
    })
    await d.request()
    assert.equal(ready,true)
    assert.deepEqual(d.replies,[{status:'opening'},{status:'waiting'},result.lat10>900?{status:'unavailable'}:result])
  }
})

test('Cancelling on navigation suppresses stale results and releases the dialog for retry',async()=>{
  let allowed
  const d=dialog(async(_,dark,signal,notify)=>{
    d.session.emit('Page.frameNavigated',{frame:{}})
    allowed=await notify()
    return {status:'ok',lat10:1,lon10:1}
  })
  await d.request()
  assert.equal(allowed,false)
  assert.deepEqual(d.replies,[{status:'opening'}])
  const again=dialog(async(_,dark,signal,notify)=>{await notify();return {status:'cancelled'}})
  await again.request()
  assert.equal(again.replies.at(-1).status,'cancelled')
})

// Explicit desktop smoke test only. Briefly shows the real form with location
// disabled, then closes it. The test never requests Windows geolocation.
test('Win32 sees the hidden-console consent form on screen before waiting', {
  skip:process.platform!=='win32'||process.env.DEW_TEST_WINDOW!=='1'
},async()=>{
  const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const file=fileURLToPath(new URL('agy-location-window.ps1',import.meta.url))
  for(const dark of [false,true]){
    const args=['-NoLogo','-NoProfile','-NonInteractive','-STA','-File',file]
    if(dark)args.push('-Dark')
    const {stdout}=await promisify(execFile)(shell,args,{windowsHide:true,timeout:8000})
    assert.deepEqual(stdout.trim().split(/\r?\n/),['shown','visible','cancelled'])
  }
})
