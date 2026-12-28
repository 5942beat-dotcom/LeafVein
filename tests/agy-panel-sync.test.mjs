import test from 'node:test'
import assert from 'node:assert/strict'
import {prefs, panelSelection} from '../agy/plugin/sidecars/opening/bridge.mjs'

test('a late save keeps the imported wallpaper, current theme, other sliders and tab',()=>{
  const stale=prefs({ext:{fontScale:120,activeTab:'alerts'}})
  const current=prefs({look:'dark',custom:true,muted:true,ext:{activeTab:'appearance',chatBacking:40}})
  const save={...stale,action:'save',changedFields:['ext.fontScale']}
  const next=panelSelection(save,current)
  assert.deepEqual(next,{...current,ext:{...current.ext,fontScale:120}})
  assert.equal(panelSelection({...save,changedFields:['layout']},current),null)
  assert.equal(panelSelection({...save,changedFields:undefined},current),null)
  assert.deepEqual(panelSelection({...stale,action:'save'},stale),stale)
})

test('selection can only patch declared settings and never grants sound via the volume slider',()=>{
  const old=prefs({volume:16,muted:true})
  const save={...old,volume:84,muted:false,action:'save',changedFields:['volume']}
  assert.deepEqual(panelSelection(save,old),{...old,volume:84})
  for(const fields of [['__proto__'],['ext.constructor'],['custom'],['ext'],[{}],['openingReady'],'muted']){
    assert.equal(panelSelection({...save,changedFields:fields},old),null)
  }
  assert.equal(panelSelection({...save,volume:200},old),null)
})

test('retry a missing mute without replaying a confirmed change over another window',()=>{
  const old=prefs({volume:45,muted:false})
  const next={...old,volume:46,muted:true,action:'save',changedFields:['volume'],
    saveRevision:9,unconfirmed:{muted:8}}
  assert.deepEqual(panelSelection(next,old,7),{...old,volume:46,muted:true})
  assert.deepEqual(panelSelection(next,old,8),{...old,volume:46})
  for(const unconfirmed of [{muted:9},{custom:8},{muted:-1},true,[]]){
    assert.equal(panelSelection({...next,unconfirmed},old,7),null)
  }
})

test('a cached refresh keeps the original deadline and a later query starts a new one',async()=>{
  const {usageReader}=await import('../agy/plugin/sidecars/opening/usage.mjs')
  let now=100000,reads=0
  const replies=[]
  const reader=usageReader(null,(sample,refreshAt)=>replies.push([sample.phase,refreshAt]),
    async()=>{reads++;return {phase:'ready',at:now,rows:{}}},()=>now)
  await reader.request()
  now+=2000
  await reader.request(true)
  assert.equal(reads,1)
  assert.deepEqual(replies,[['loading',115000],['ready',115000],['ready',115000]])
  now=115000
  await reader.request(true)
  assert.equal(reads,2)
  assert.deepEqual(replies.at(-1),['ready',130000])
})
