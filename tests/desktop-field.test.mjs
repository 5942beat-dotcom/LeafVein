import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
for (const dir of ['','editions/Trilingual/']) {
  test((dir?'voice':'effects')+' changes only the selected field and preserves transfer receipts',()=>{
    let record={volume:17,mode:'full',sound:false,switchMotion:true,tokenForNewerBuild:7,copyReceipts:['2'.repeat(32)]};
    const storage={getItem(){return JSON.stringify(record)},setItem(k,text){assert.equal(k,'leafvein.startup.v1');record=JSON.parse(text)}};
    const {save,read,key}=vm.runInNewContext(source('studio/layout-ui.js')+'\n'+source(dir+'studio/settings.js')+
      '\n;({save:leafSaveOpening,...leafStartupOptions()})',{localStorage:storage});
    const value=read();
    const changed={...record,mode:'short',copyReceipts:['2'.repeat(32),'3'.repeat(32)]};
    record=changed;
    assert.equal(save(key,read,{...value,volume:58},'volume'),true);
    assert.deepEqual(record,{...changed,volume:58});
    assert.equal(save(key,read,{...value,landing:'new'},'landing'),true);
    assert.deepEqual(record,{...changed,volume:58,landing:'new'});
    assert.equal(save(key,read,{...value,sound:true},'sound'),true);
    assert.deepEqual(record,{...changed,volume:58,landing:'new',sound:true});
    record={mode:'future',volume:51,sound:false};
    assert.equal(save(key,read,value,'frame'),false);
    assert.equal(record.mode,'future');
  });
}
