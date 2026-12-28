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
