import test from 'node:test';
import assert from 'node:assert/strict';
import {createReadingSurface} from '../agy/reading-surface.js';

test('repeated font scaling preserves the native 14px base',()=>{
  const attrs=new Map(),props=new Map();
  const main={
    hasAttribute:name=>attrs.has(name),
    getAttribute:name=>attrs.get(name)??null,
    setAttribute:(name,value)=>attrs.set(name,String(value)),
    removeAttribute:name=>attrs.delete(name),
    style:{
      getPropertyValue:name=>props.get(name)??'',
      getPropertyPriority:()=>'',
      setProperty:(name,value)=>props.set(name,String(value)),
      removeProperty:name=>props.delete(name)
    }
  };
  const doc={
    getElementById:()=>({localName:'style',textContent:''}),
    querySelector:()=>main,
    defaultView:{
      getComputedStyle(){
        const base=props.get('--lv-agy-font-base'),ratio=props.get('--lv-agy-font-ratio');
        const scaled=attrs.get('data-lv-agy-font-scale')==='true'&&base&&ratio;
        return {fontSize:scaled?parseFloat(base)*Number(ratio)+'px':'14px'};
      }
    }
  };
  const surface=createReadingSurface({doc});
  for(const [fontScale,ratio] of [[95,'0.95'],[95,'0.95'],[110,'1.1'],[95,'0.95']]){
    surface.apply({fontScale});
    assert.equal(props.get('--lv-agy-font-base'),'14px');
    assert.equal(props.get('--lv-agy-font-ratio'),ratio);
  }
  surface.dispose();
});
