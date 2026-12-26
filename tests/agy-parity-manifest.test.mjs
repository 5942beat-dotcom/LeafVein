import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {
  FEATURE_PARITY_MANIFEST as manifest,
  DEFAULT_AGY_EXTENDED_PREFS as defaults,
  normalizeAgyExtendedPrefs as normalize,
  mergeAgyPrefs as merge,
  getFeatureParitySummary as summary
} from '../agy/parity-manifest.mjs';

const categories=['workspace','appearance','alerts'];
const statuses=['synced','agy-native','codex-only'];

test('manifest has unique IDs, Chinese labels and real paths for each supported host',()=>{
  assert.ok(Array.isArray(manifest)&&Object.isFrozen(manifest));
  const ids=new Set();
  for(const row of manifest){
    assert.ok(Object.isFrozen(row));
    const {id,label,category,status,codexPath,agyPath}=row;
    assert.match(id,/^[a-z][a-z0-9-]*$/);
    assert.ok(!ids.has(id),id);
    ids.add(id);
    assert.match(label,/\p{Script=Han}/u);
    assert.ok(categories.includes(category),id);
    assert.ok(statuses.includes(status),id);
    if(status==='agy-native')assert.equal(codexPath,null);
    else assert.match(codexPath,/^(studio|engine\/scripts)\/[\w-]+\.m?js$/);
    if(status==='codex-only')assert.equal(agyPath,null);
    else assert.match(agyPath,/^agy\/[\w-]+\.mjs$/);
    for(const path of [codexPath,agyPath]){
      if(path)assert.ok(statSync(new URL('../'+path,import.meta.url)).isFile(),path);
    }
  }
});

test('clean checkout includes readable manifest files, typography CSS and layout model',()=>{
  const paths=new Set(manifest.flatMap(({codexPath,agyPath})=>[codexPath,agyPath]).filter(Boolean));
  paths.add('studio/typography.css');
  paths.add('studio/layout-model.js');
  const failures=[];
  for(const path of paths){
    try{
      readFileSync(new URL('../'+path,import.meta.url),'utf8');
    }catch(error){
      failures.push(`${path} (${error.code||error.message})`);
    }
  }
  assert.equal(failures.length,0,`Missing or unreadable dependencies:\n${failures.join('\n')}`);
});

test('only the five appearance controls intentionally share a Codex path',()=>{
  const owners=new Map();
  for(const {codexPath,id,category} of manifest){
    if(codexPath===null)continue;
    if(!owners.has(codexPath))owners.set(codexPath,[]);
    owners.get(codexPath).push(id);
    if(codexPath==='studio/typography.js')assert.equal(category,'appearance');
  }
  const shared=[...owners].filter(([,ids])=>ids.length>1);
  assert.deepEqual(shared,[['studio/typography.js',[
    'body-font','code-font','font-scale','chat-backing','code-backing'
  ]]]);
});

test('summary counts statuses and categories independently for default and custom manifests',()=>{
  const counts=summary();
  assert.deepEqual(counts,{
    total:24,synced:9,agyNative:3,codexOnly:12,byCategory:{workspace:9,appearance:9,alerts:6}
  });
  assert.equal(counts.total,manifest.length);
  assert.equal(counts.synced+counts.agyNative+counts.codexOnly,counts.total);
  for(const category of categories){
    assert.equal(counts.byCategory[category],manifest.filter(row=>row.category===category).length);
  }
  assert.deepEqual(summary(manifest.filter(row=>row.status==='agy-native')),{
    total:3,synced:0,agyNative:3,codexOnly:0,byCategory:{workspace:2,appearance:1,alerts:0}
  });
  assert.deepEqual(summary([]),{
    total:0,synced:0,agyNative:0,codexOnly:0,byCategory:{workspace:0,appearance:0,alerts:0}
  });
});

test('defaults are stable and normalization returns a fresh complete record',()=>{
  assert.ok(Object.isFrozen(defaults));
  assert.deepEqual(defaults,{
    bodyFont:'default',codeFont:'default',fontScale:100,chatBacking:0,codeBacking:0,thinkingSoftness:0,
    completionEnabled:false,completionMinSec:15,completionBackgroundOnly:true,completionSound:false,
    completionVolume:30,quietHoursEnabled:false,quietHoursStart:1320,quietHoursEnd:480,
    overviewAvoidance:'avoid',layoutPreset:'classic',activeTab:'workspace',quotaPoolAdvice:true
  });
  const prefs=normalize({});
  assert.deepEqual(prefs,defaults);
  prefs.fontScale=125;
  assert.equal(normalize().fontScale,100);
});

test('null, primitives, functions and arrays cannot supply settings or base keys',()=>{
  const array=Object.assign([1],{fontScale:125,host:true});
  for(const value of [null,undefined,0,42,false,true,'text',1n,Symbol(),()=>{},array]){
    assert.deepEqual(normalize(value),defaults);
    assert.deepEqual(merge(value,value),{extensions:defaults});
    assert.deepEqual(merge(value,{fontScale:120}),{extensions:{...defaults,fontScale:120}});
    assert.deepEqual(merge({keep:true,extensions:value},value),{keep:true,extensions:defaults});
    assert.deepEqual(merge({extensions:{fontScale:110}},value),{extensions:{...defaults,fontScale:110}});
  }
});

test('all supported fields round-trip without coercion or unknown patch keys',()=>{
  const prefs={
    bodyFont:'wenkai',codeFont:'jetbrains',fontScale:115,chatBacking:35,codeBacking:50,thinkingSoftness:25,
    completionEnabled:true,completionMinSec:30,completionBackgroundOnly:false,completionSound:true,
    completionVolume:80,quietHoursEnabled:true,quietHoursStart:1380,quietHoursEnd:360,
    overviewAvoidance:'hide',layoutPreset:'compact',activeTab:'alerts',quotaPoolAdvice:false
  };
  assert.deepEqual(normalize({...prefs,extra:'ignored'}),prefs);
  assert.deepEqual(merge({},prefs),{extensions:prefs});
  assert.deepEqual(normalize(normalize(prefs)),prefs);
  for(const value of ['false','true',0,1,null,{},[]]){
    for(const [key,fallback] of Object.entries(defaults)){
      if(typeof fallback==='boolean')assert.equal(normalize({[key]:value})[key],fallback,key);
    }
  }
});

test('only exact presets, font families, tabs and alert thresholds are accepted',()=>{
  const enums={
    bodyFont:['default','yahei','noto','wenkai','pingfang'],codeFont:['default','cascadia','jetbrains','sarasa'],
    layoutPreset:['classic','compact','showcase','minimal'],overviewAvoidance:['avoid','hide','off'],
    activeTab:categories,completionMinSec:[15,30,60]
  };
  for(const [key,values] of Object.entries(enums)){
    for(const value of values)assert.equal(normalize({[key]:value})[key],value);
    for(const value of ['toString','constructor','__proto__','unknown','30',{},[values[1]],45]){
      assert.equal(normalize({[key]:value})[key],defaults[key],key);
    }
  }
  assert.equal(normalize({bodyFont:'jetbrains'}).bodyFont,'default');
  assert.equal(normalize({codeFont:'yahei'}).codeFont,'default');
});

test('finite values clamp at both inclusive bounds, invalid numeric types use defaults',()=>{
  const bounds={fontScale:[90,125],chatBacking:[0,100],codeBacking:[0,100],thinkingSoftness:[0,100],
    completionVolume:[0,100],completionMinSec:[15,60],quietHoursStart:[0,1439],quietHoursEnd:[0,1439]};
  for(const [key,[min,max]] of Object.entries(bounds)){
    for(const value of [-1e9,min-1,min])assert.equal(normalize({[key]:value})[key],min,key);
    for(const value of [1e9,max+1,max])assert.equal(normalize({[key]:value})[key],max,key);
    for(const value of [NaN,Infinity,-Infinity,String(max),true,null,1n,Symbol(),[max],{}]){
      assert.equal(normalize({[key]:value})[key],defaults[key],key);
    }
  }
  assert.equal(normalize({fontScale:109.6}).fontScale,110);
  assert.equal(normalize({quietHoursEnd:1439.9}).quietHoursEnd,1439);
  assert.equal(normalize({quietHoursStart:0,quietHoursEnd:0}).quietHoursEnd,0);
});

test('legacy base keys, including same-named fields and unknown host objects, survive migration',()=>{
  const host=Object.freeze({colors:['green'],version:3});
  const base=Object.freeze({enabled:true,opacity:0,host,fontScale:'legacy',activeTab:null,custom:false});
  const patch=Object.freeze({fontScale:150,activeTab:'appearance',enabled:false,host:'ignored'});
  const result=merge(base,patch);
  assert.deepEqual(result,{...base,extensions:{...defaults,fontScale:125,activeTab:'appearance'}});
  assert.equal(result.host,host);
  assert.ok(!Object.hasOwn(base,'extensions'));
  assert.deepEqual(merge(result),result);
});

test('partial updates preserve unknown host extensions and validate saved settings without mutation',()=>{
  const extensions=Object.freeze({future:{enabled:true},fontScale:110,quietHoursStart:-7,completionEnabled:true});
  const base=Object.freeze({extensions});
  const result=merge(base,{future:false,unknown:3,completionEnabled:false,codeFont:'sarasa'});
  assert.deepEqual(result.extensions,{
    ...defaults,future:extensions.future,fontScale:110,quietHoursStart:0,codeFont:'sarasa'
  });
  assert.notEqual(result.extensions,extensions);
  assert.equal(extensions.quietHoursStart,-7);
  assert.equal(merge(result,{fontScale:'bad'}).extensions.fontScale,100);
});

test('unsafe property names are never copied from base, saved extensions or patch',()=>{
  const unsafe=JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"prototype":true}');
  const base={...unsafe,keep:1,extensions:{...unsafe,keep:2}};
  const patch={...unsafe,bodyFont:'noto'};
  const result=merge(base,patch);
  assert.deepEqual(result,{keep:1,extensions:{...defaults,keep:2,bodyFont:'noto'}});
  for(const obj of [normalize(patch),result,result.extensions]){
    assert.equal(Object.getPrototypeOf(obj),Object.prototype);
    for(const key of Object.keys(unsafe))assert.ok(!Object.hasOwn(obj,key));
    assert.equal(obj.polluted,undefined);
  }
  assert.equal(Object.prototype.polluted,undefined);
});

test('ignore inherited values and getters, and support null-prototype records',()=>{
  const input=Object.create({bodyFont:'noto',host:true,extensions:{fontScale:125}});
  Object.defineProperty(input,'fontScale',{enumerable:true,get(){throw Error('unexpected read')}});
  input.chatBacking=50;
  assert.deepEqual(normalize(input),{...defaults,chatBacking:50});
  assert.deepEqual(merge(input,input),{chatBacking:50,extensions:{...defaults,chatBacking:50}});
  const base=Object.assign(Object.create(null),{keep:true});
  const patch=Object.assign(Object.create(null),{codeBacking:75});
  assert.deepEqual(merge(base,patch),{keep:true,extensions:{...defaults,codeBacking:75}});
});
