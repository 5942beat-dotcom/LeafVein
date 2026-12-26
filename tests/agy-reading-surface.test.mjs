import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {
  BODY_FONT_PRESETS,CODE_FONT_PRESETS,DEFAULT_READING_SURFACE,
  normalizeReadingSurface,buildReadingSurfaceVars,createReadingSurface
} from '../agy/reading-surface.js';

const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const studio=runInNewContext(read('studio/typography.js')+'\nleafTypographyModel()');
const studioCss=read('studio/typography.css');
const css=read('agy/reading-surface.css');
const rules=css.replace(/\/\*[\s\S]*?\*\//g,'').trim().split('}').filter(Boolean);
const defaults={bodyFont:'default',codeFont:'default',fontScale:100,chatBacking:0,codeBacking:0,thinkingSoftness:0};
const custom={bodyFont:'noto',codeFont:'sarasa',fontScale:115,chatBacking:65,codeBacking:45,thinkingSoftness:80};

test('preset names, labels and local font stacks match Studio; default leaves native fonts alone',()=>{
  assert.deepEqual(BODY_FONT_PRESETS,{...studio.fonts});
  assert.deepEqual(CODE_FONT_PRESETS,{...studio.monoFonts});
  assert.deepEqual(DEFAULT_READING_SURFACE,defaults);
  for(const [field,attr,source,presets] of [
    ['bodyFont','body-font','font',BODY_FONT_PRESETS],['codeFont','code-font','mono-font',CODE_FONT_PRESETS]
  ]){
    for(const id of Object.keys(presets)){
      assert.equal(normalizeReadingSurface({[field]:id})[field],id);
      const rule=rules.find(s=>s.includes(`[data-lv-agy-${attr}="${id}"]`));
      if(id==='default'){
        assert.equal(rule,undefined);
        continue;
      }
      const original=studioCss.split('}').find(s=>s.includes(`[data-dream-${source}="${id}"]`));
      const stack=original.match(/font-family: (.+) !important;/)[1];
      assert.ok(rule?.includes(`font-family: ${stack};`),id);
      if(field==='codeFont')assert.match(rule,/letter-spacing: 0;/);
    }
  }
});

test('malformed, inherited and cross-family preferences cannot supply CSS or selectors',()=>{
  for(const input of [null,undefined,false,[],Object.create(custom),{bodyFont:'sarasa',codeFont:'noto'},
    {fontScale:'120',chatBacking:NaN,codeBacking:Infinity,thinkingSoftness:true}]){
    assert.deepEqual(normalizeReadingSurface(input),defaults);
  }
  for(const value of ['__proto__','toString','constructor','Noto',['noto'],{},'x"] {background:url(x)}']){
    assert.deepEqual(buildReadingSurfaceVars({bodyFont:value,codeFont:value,fontScale:value,extra:value}),buildReadingSurfaceVars(defaults));
  }
  assert.deepEqual(normalizeReadingSurface({...custom,bodyFont:'bad',other:true}),{...custom,bodyFont:'default'});
});

test('non-records and accessors cannot supply preferences or trigger coercion',()=>{
  for(const input of [Object.assign([],custom),Object.assign(()=>{},custom),Symbol(),1n,'noto',NaN]){
    assert.deepEqual(normalizeReadingSurface(input),defaults);
  }
  const record=Object.create(null);
  record.bodyFont='wenkai';
  record.codeFont='unknown';
  record.chatBacking={valueOf(){assert.fail('numeric coercion')}};
  Object.defineProperty(record,'fontScale',{get(){assert.fail('getter invoked')}});
  assert.deepEqual(normalizeReadingSurface(record),{...defaults,bodyFont:'wenkai'});
});

test('every slider rejects non-finite values and clamps extreme finite numbers to safe integers',()=>{
  for(const field of ['fontScale','chatBacking','codeBacking','thinkingSoftness']){
    for(const value of [null,undefined,NaN,Infinity,-Infinity,1n,Symbol(),[95],'95']){
      assert.deepEqual(normalizeReadingSurface({...custom,[field]:value}),{...custom,[field]:defaults[field]});
    }
    const [min,max]=field==='fontScale'?[90,125]:[0,100];
    for(const [value,expected] of [[Number.MAX_VALUE,max],[-Number.MAX_VALUE,min],[-0,min],[Number.MIN_VALUE,min]]){
      const actual=normalizeReadingSurface({[field]:value})[field];
      assert.ok(Number.isSafeInteger(actual));
      assert.equal(actual,expected);
    }
  }
});

test('scale and backings clamp and round in the same five-point steps as Studio',()=>{
  for(const value of [-500,0,12.5,53,90,92,97.5,107.5,125,999,NaN,Infinity]){
    const {scale,message,code}=studio.normalize({scale:value,message:value,code:value});
    const actual=normalizeReadingSurface({fontScale:value,chatBacking:value,codeBacking:value});
    assert.deepEqual(actual,{...defaults,fontScale:scale,chatBacking:message,codeBacking:code});
    assert.deepEqual(normalizeReadingSurface(actual),actual);
  }
});

test('variables use percentages except for unitless thinking softness, and gates reset independently',()=>{
  assert.deepEqual(buildReadingSurfaceVars(custom),{
    '--lv-agy-font-scale':'115%','--lv-agy-chat-backing':'65%','--lv-agy-code-backing':'45%',
    '--lv-agy-thinking-softness':'80','data-lv-agy-body-font':'noto','data-lv-agy-code-font':'sarasa',
    'data-lv-agy-font-scale':'true','data-lv-agy-chat-backing':'true',
    'data-lv-agy-code-backing':'true','data-lv-agy-thinking-softness':'true'
  });
  for(const [key,value] of [['font-scale','100%'],['chat-backing','0%'],['code-backing','0%'],['thinking-softness','0']]){
    const neutral=buildReadingSurfaceVars();
    assert.equal(neutral['--lv-agy-'+key],value);
    assert.equal(neutral['data-lv-agy-'+key],'false');
    assert.ok(css.includes(`var(--lv-agy-${key})`));
  }
  const mixed=buildReadingSurfaceVars({fontScale:200,chatBacking:-20,codeBacking:200});
  assert.equal(mixed['--lv-agy-font-scale'],'125%');
  assert.equal(mixed['data-lv-agy-chat-backing'],'false');
  assert.equal(mixed['--lv-agy-code-backing'],'100%');
});

test('thinking softness is bounded and only reduces opacity and contrast on thinking content',()=>{
  for(const [input,expected] of [[-1,0],[0,0],[52.5,55],[100,100],[101,100],[Infinity,0],['95',0]]){
    const vars=buildReadingSurfaceVars({thinkingSoftness:input});
    assert.equal(vars['--lv-agy-thinking-softness'],String(expected));
    assert.equal(vars['data-lv-agy-thinking-softness'],String(expected>0));
  }
  const effects=rules.filter(rule=>/opacity:|filter:/.test(rule));
  assert.equal(effects.length,1);
  assert.match(effects[0],/\[data-lv-agy-thinking-softness="true"\] \[data-testid="thinking-collapsible-content"\]/);
  const [,floor,rate]=effects[0].match(/opacity: clamp\(([\d.]+), 1 - var\(--lv-agy-thinking-softness\) \* ([\d.]+), 1\);/);
  const maximum=buildReadingSurfaceVars({thinkingSoftness:100})['--lv-agy-thinking-softness'];
  assert.ok(Number(floor)>=0.55);
  assert.equal(Math.max(Number(floor),Math.min(1,1-maximum*rate)),0.9);
  assert.match(effects[0],/filter: contrast\(clamp\(0\.95, 1 - var\(--lv-agy-thinking-softness\) \* 0\.0005, 1\)\);/);
});

test('every selector is scoped to an opted-in main body without global resets or remote assets',()=>{
  assert.doesNotMatch(css,/@import|@font-face|url\s*\(|!important/i);
  const neutral=buildReadingSurfaceVars();
  for(const rule of rules){
    const [selector,body]=rule.trim().split('{');
    // Ignore commas within :is(), but check every top-level selector separately.
    for(const part of selector.replace(/:is\([^()]*\)/g,':is').split(',')){
      const gate=part.trim().match(/^\[data-main-content-body\]\[(data-lv-agy-[a-z-]+)="([a-z]+)"\]/);
      assert.ok(gate,part);
      assert.ok(Object.hasOwn(neutral,gate[1]));
      assert.notEqual(neutral[gate[1]],gate[2]);
    }
    for(const decl of body.split(';').map(s=>s.trim()).filter(Boolean)){
      assert.match(decl,/^(font-family|letter-spacing|font-size|background-color|opacity|filter):/);
    }
  }
});

function element(localName){
  const attrs=new Map(),props=new Map();
  return {
    localName,attrs,props,textContent:'',
    getAttribute:name=>attrs.get(name)??null,
    hasAttribute:name=>attrs.has(name),
    setAttribute:(name,value)=>attrs.set(name,String(value)),
    removeAttribute:name=>attrs.delete(name),
    style:{
      get length(){return props.size},
      getPropertyValue:name=>props.get(name)?.value??'',
      getPropertyPriority:name=>props.get(name)?.priority??'',
      setProperty(name,value,priority=''){
        attrs.set('style','');
        props.set(name,{value:String(value),priority});
      },
      removeProperty:name=>props.delete(name)
    }
  };
}

function page(){
  const tags=[];
  return {
    tags,main:element('main'),documentElement:element('html'),createElement:element,
    head:{appendChild(tag){tags.push(tag);tag.remove=()=>tags.splice(tags.indexOf(tag),1)}},
    getElementById:id=>tags.find(tag=>tag.id===id),
    querySelector(selector){assert.equal(selector,'[data-main-content-body]');return this.main}
  };
}

function checkApplied(root,prefs){
  for(const [name,value] of Object.entries(buildReadingSurfaceVars(prefs))){
    assert.equal(name.startsWith('--')?root.style.getPropertyValue(name):root.getAttribute(name),value,name);
  }
}
function checkClean(root){
  assert.equal(root.attrs.size,0);
  assert.equal(root.props.size,0);
}

test('apply updates one sheet and a snapshot of all preferences; dispose removes every owned change',()=>{
  const doc=page();
  const surface=createReadingSurface({doc,cssText:css,styleId:'test-reading'});
  assert.equal(doc.tags.length,1);
  assert.equal(doc.tags[0].localName,'style');
  assert.equal(doc.tags[0].id,'test-reading');
  assert.equal(doc.tags[0].textContent,css);
  checkApplied(doc.main,defaults);
  surface.apply({...custom,fontScale:114});
  surface.getPrefs().codeFont='default';
  assert.deepEqual(surface.getPrefs(),custom);
  checkApplied(doc.main,custom);
  surface.apply({bodyFont:'wenkai'});
  checkApplied(doc.main,{...defaults,bodyFont:'wenkai'});
  assert.equal(doc.tags.length,1);
  checkClean(doc.documentElement);
  surface.dispose();
  surface.dispose();
  surface.apply(custom);
  checkClean(doc.main);
  assert.equal(doc.tags.length,0);
});

test('repeat apply writes nothing, and subsequent updates touch only changed DOM values',t=>{
  const doc=page();
  const surface=createReadingSurface({doc,cssText:css});
  surface.apply(custom);
  const sheet=doc.tags[0];
  Object.defineProperty(sheet,'textContent',{get:()=>css,set(){assert.fail('rewrote stylesheet')}});
  const attrs=t.mock.method(doc.main,'setAttribute');
  const props=t.mock.method(doc.main.style,'setProperty');
  surface.apply(custom);
  surface.apply({...custom,fontScale:114});
  assert.equal(attrs.mock.callCount(),0);
  assert.equal(props.mock.callCount(),0);
  assert.deepEqual(doc.tags,[sheet]);

  surface.apply({...custom,thinkingSoftness:0});
  assert.deepEqual(attrs.mock.calls.map(c=>c.arguments),[['data-lv-agy-thinking-softness','false']]);
  assert.deepEqual(props.mock.calls.map(c=>c.arguments),[['--lv-agy-thinking-softness','0']]);
  doc.main.removeAttribute('data-lv-agy-body-font');
  doc.main.style.removeProperty('--lv-agy-font-scale');
  surface.apply(surface.getPrefs());
  checkApplied(doc.main,{...custom,thinkingSoftness:0});
  assert.equal(attrs.mock.callCount(),2);
  assert.equal(props.mock.callCount(),2);
  surface.dispose();
});

test('a late or replaced main body releases the old target, including documentElement fallback',()=>{
  const doc=page(),main=doc.main;
  doc.main=null;
  const surface=createReadingSurface({doc,cssText:css});
  surface.apply(custom);
  checkApplied(doc.documentElement,custom);
  doc.main=main;
  surface.apply(custom);
  checkClean(doc.documentElement);
  checkApplied(main,custom);
  doc.main=element('main');
  surface.apply(custom);
  checkClean(main);
  checkApplied(doc.main,custom);
  surface.dispose();
  checkClean(doc.main);
  assert.equal(doc.tags.length,0);
});

test('sync carries saved preferences to late and replaced panes and stops after disposal',()=>{
  const doc=page(),main=doc.main;
  const prefs={bodyFont:'yahei',fontScale:125};
  main.setAttribute('data-lv-agy-body-font','host');
  main.style.setProperty('--lv-agy-font-scale','97%','important');
  const attrs=new Map(main.attrs),props=new Map(main.props);
  doc.main=null;
  const surface=createReadingSurface({doc,cssText:css});
  surface.apply(prefs);
  checkApplied(doc.documentElement,prefs);
  doc.main=main;
  surface.sync();
  checkClean(doc.documentElement);
  checkApplied(main,prefs);
  doc.main=element('main');
  surface.sync();
  assert.deepEqual(main.attrs,attrs);
  assert.deepEqual(main.props,props);
  checkApplied(doc.main,prefs);
  assert.deepEqual(surface.getPrefs(),{...defaults,...prefs});
  surface.dispose();
  checkClean(doc.main);
  doc.main=element('main');
  surface.sync();
  checkClean(doc.main);
  assert.equal(doc.tags.length,0);
});

test('existing sheet, host attributes, inline priority and unrelated theme updates survive disposal',()=>{
  const doc=page(),style=element('style');
  style.id='shared';style.textContent='/* host */';
  doc.head.appendChild(style);
  doc.main.setAttribute('data-lv-agy-body-font','host');
  doc.main.style.setProperty('--lv-agy-font-scale','97%','important');
  const surface=createReadingSurface({doc,cssText:css,styleId:'shared'});
  surface.apply(custom);
  assert.equal(doc.tags.length,1);
  assert.equal(style.textContent,css);
  checkApplied(doc.main,custom);
  doc.main.setAttribute('data-theme','new');
  doc.main.style.setProperty('color','navy');
  surface.dispose();
  assert.equal(doc.tags.length,1);
  assert.equal(style.textContent,'/* host */');
  assert.equal(doc.main.getAttribute('data-lv-agy-body-font'),'host');
  assert.equal(doc.main.getAttribute('data-theme'),'new');
  assert.equal(doc.main.style.getPropertyValue('--lv-agy-font-scale'),'97%');
  assert.equal(doc.main.style.getPropertyPriority('--lv-agy-font-scale'),'important');
  assert.equal(doc.main.style.getPropertyValue('color'),'navy');
});
