import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const src=readFileSync(new URL('../studio/framing.js',import.meta.url),'utf8');
const project=runInNewContext(src+'\nleafFrame');
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' vs '+y);
const sizes=[[2194,1186],[1920,1032],[1920,1080],[1920,1200],[2560,1080],
  [3440,1440],[860,1032],[1365,768],[820,960],[350,840],[380,265],[5120,1440]];

test('ordinary maximized Windows clients have no gutters or stretch',()=>{
  for(const [w,h] of sizes.slice(0,3)){
    const f=project(w,h,'auto','short');
    near(f.left,0);near(f.width,w);
    near(f.width/f.height,16/9);assert.equal(f.wing,'');
    assert.ok(f.top<=0&&f.top+f.height>=h);
  }
});
test('adaptive mode preserves the master title, top ornament, satellite and footer',()=>{
  for(const [w,h] of sizes){
    const {width,height,left,top}=project(w,h,'auto','full');
    assert.ok(left+.035*width>0&&left+.995*width<w);
    assert.ok(top+.055*height>0&&top+.93*height<h);
  }
});
test('original and fill respect their selected framing, even on split screens',()=>{
  for(const [w,h] of sizes){
    const a=project(w,h,'contain','short'),b=project(w,h,'cover','short');
    assert.ok(a.left>=-1e-6&&a.top>=-1e-6&&a.left+a.width<=w+1e-6&&a.top+a.height<=h+1e-6);
    assert.ok(b.left<=1e-6&&b.top<=1e-6&&b.left+b.width>=w-1e-6&&b.top+b.height>=h-1e-6);
  }
});
test('each waterline is registered to its bead and clears every corner',()=>{
  for(const [w,h] of sizes)for(const policy of ['auto','contain','cover']){
    for(const [cut,x,y,limit] of [['short',190,234,6],['full',361,247,14]]){
      const f=project(w,h,policy,cut);
      near(f.width/f.height,16/9);
      near((f.x-f.left)/f.width,x/960);
      near((f.y-f.top)/f.height,y/540);
      assert.ok(0<f.start&&f.start<f.end&&f.end<limit);
      for(const u of [0,w])for(const v of [0,h]){
        assert.ok(Math.hypot(f.x-u,f.y-v)<f.core*f.diameter/2);
      }
    }
  }
});
