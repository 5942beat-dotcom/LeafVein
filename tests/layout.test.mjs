import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import png from '../studio/layout-png.cjs';

const code=readFileSync(new URL('../studio/layout-model.js',import.meta.url),'utf8');
const m=runInNewContext(code+'\nleafLayoutModel()');
const screen={
  w:1600,h:996,
  logo:{cx:185.5,cy:105.5,width:247,height:84},
  meter:{cx:148.5,cy:239.5,width:162.7,height:120},
  portrait:{cx:1389,cy:521,width:376,height:812}
};
const solve=s=>m.solve(s,screen);
const edit=(s,k,p)=>m.edit(s,solve(s),k,p);
test('one position change moves the linked pair; size and opacity remain independent',()=>{
  const defaults=m.defaults();
  const moved=edit(defaults,'logo',{x:27,y:-10});
  assert.equal(moved.logo.y,-10);assert.equal(moved.meter.y,-10);
  assert.equal(moved.logo.x,27);assert.equal(moved.meter.x,27);
  const shrunk=edit(moved,'meter',{size:83,opacity:62});
  assert.equal(shrunk.logo.size,100);assert.equal(shrunk.logo.opacity,100);
  assert.equal(shrunk.meter.size,83);assert.equal(shrunk.meter.opacity,62);
  assert.equal(defaults.meter.y,0);
  const detached=edit({...shrunk,pair:false},'meter',{y:85});
  assert.equal(detached.logo.y,-10);assert.equal(detached.meter.y,85);
  const hidden=m.defaults();hidden.logo.show=false;
  const raised=edit(hidden,'meter',{y:-96});
  assert.equal(raised.meter.y,-96);assert.equal(raised.logo.y,0);
});
test('linked enlargement and reversed vertical order leave space without swapping layers',()=>{
  for(const size of [100,150,175]){
    const s=m.defaults();s.logo.size=s.meter.size=size;
    const {logo,meter}=solve(s);
    assert.ok(meter.top-logo.top-logo.height>=8);
    assert.ok(logo.top>=40 && meter.top+meter.height<=screen.h-5);
    const reversed=m.defaults();reversed.logo.y=340;
    const result=solve(reversed);
    assert.equal(result.logo.y,340);assert.equal(result.meter.y,0);
  }
});
test('a narrow or hidden region never destroys the preferred position',()=>{
  const s=m.defaults();s.portrait.x=42;s.portrait.size=145;
  const original=JSON.stringify(s);
  const empty={cx:0,cy:0,width:0,height:0};
  for(const w of [0,764,814,950]){
    const fit=m.solve(s,{w,h:996,logo:empty,meter:empty,portrait:empty});
    for(const box of Object.values(fit)){
      assert.ok(box.missing);
      for(const value of Object.values(box).flat())if(typeof value==='number')assert.ok(Number.isFinite(value));
    }
  }
  const fit=solve(s).portrait;
  assert.ok(fit.left>=1178 && fit.left+fit.width<=1596 && fit.limited);
  assert.equal(JSON.stringify(s),original);
  assert.equal(solve({...s,protect:false}).portrait.size,145);
});
test('only bounded integers and booleans are accepted as layout input',()=>{
  const raw=m.defaults();
  raw.logo.extra='example';raw.name='not-layout';
  assert.equal(m.parse(JSON.stringify(raw)).logo.extra,undefined);
  assert.equal(m.read(raw).name,undefined);
  for(const wrong of [null,'8',-2,176,Infinity,NaN,1.5,{},[]]){
    const bad=m.defaults();bad.logo.size=wrong;assert.equal(m.read(bad),null);
  }
  assert.equal(m.read({...raw,pair:0}),null);
  assert.equal(m.parse('a'.repeat(1025)),null);
  assert.equal(m.parse('{"v":1}'),null);
});
test('a portable PNG round trip changes only the optional layout chunk, bad CRC is ignored',()=>{
  const bytes=readFileSync(new URL('../themes/background.png',import.meta.url));
  const s=m.defaults();s.meter.size=90;
  const stamped=png.leafStampPng(bytes,JSON.stringify(s));
  assert.equal(m.parse(png.leafReadPng(stamped)).meter.size,90);
  assert.equal(png.leafReadPng(bytes),'');
  assert.equal(png.leafReadPng(stamped.subarray(0,72)),'');
  assert.deepEqual(Buffer.from(stamped.subarray(stamped.length-bytes.length+33)),bytes.subarray(33));
  stamped[60]^=1;
  assert.equal(png.leafReadPng(stamped),'');
  assert.throws(()=>png.leafStampPng(bytes,'X'.repeat(1025)));
});
