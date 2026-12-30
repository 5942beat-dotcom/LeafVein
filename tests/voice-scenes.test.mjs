import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const source=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const startup=source('studio/startup-options.js').replace('null /* VOICE_LANGUAGES */','{"ja":"日配","zh":"中配","en":"英配"}');
const settings=source('editions/Trilingual/studio/workspace-settings.js');
const day='leafvein.voice.v1',scenes='leafvein.voice.scenes.v1',opening='leafvein.startup.v1';

function load(data,block=null){
  const localStorage={
    getItem:key=>data.get(key)??null,
    setItem(key,id){
      if(block===key)throw Error('storage unavailable');
      data.set(key,id);
    }
  };
  const model=runInNewContext(startup+'\n'+settings+'\nleafSceneVoices(leafStartupOptions())',{localStorage});
  return {read:()=>({...model.read()}),write:model.write};
}

test('read legacy settings without saving defaults, then retain the original film on a daily change',()=>{
  for(const lang of [null,'ja','zh','en']){
    const previous=lang??'ja', language=previous==='en'?'zh':'en';
    const data=new Map([[opening,'{"mode":"short","sound":false,"volume":17}']]);
    if(lang)data.set(day,lang);
    const before=new Map(data),panel=load(data);
    assert.deepEqual(panel.read(),{daily:previous,opening:previous});
    assert.deepEqual(data,before);
    assert(panel.write('daily',language));
    assert.deepEqual(load(data).read(),{daily:language,opening:previous});
    assert(panel.write('opening',language));
    assert.equal(data.get(day),language);
    assert.equal(data.get(opening),before.get(opening));
    assert.deepEqual([...data.keys()].sort(),[day,opening,scenes].sort());
  }
});

test('all four independent voice choices survive a new default, then follow individually',()=>{
  const data=new Map([[day,'zh']]),panel=load(data);
  assert(panel.write('opening','en'));
  assert.equal(data.get(day),'zh');
  const overrides={portrait:'ja',rest:'zh',complete:'en',approval:'zh'};
  for(const [kind,lang] of Object.entries(overrides))assert(panel.write(kind,lang));
  assert(panel.write('daily','ja'));
  const expected={daily:'ja',opening:'en',...overrides};
  for(const kind of Object.keys(overrides)){
    assert.deepEqual(load(data).read(),expected);
    assert(panel.write(kind,'follow'));
    delete expected[kind];
  }
  assert.deepEqual(load(data).read(),{daily:'ja',opening:'en'});
  data.set(day,'en'); // legacy wizard or a confirmed v2 copy
  assert.deepEqual(load(data).read(),{daily:'en',opening:'en'});
});

test('invalid preferences and failed scene writes cannot change daily audio or enable sound',()=>{
  const data=new Map([[day,'en'],[scenes,'{"portrait":"ja","approval":"invalid","opening":true}']]);
  const before=new Map(data),panel=load(data,scenes);
  assert.deepEqual(panel.read(),{daily:'en',opening:'en',portrait:'ja'});
  for(const [kind,id] of [['approval','xx'],['opening','follow'],['daily','follow'],['other','zh'],['portrait','zh'],['daily','zh']]){
    assert.equal(panel.write(kind,id),false);
  }
  assert.deepEqual(data,before);
});
