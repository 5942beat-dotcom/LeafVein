import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {SETTINGS_TAB_DEFS,normalizeTabId,nextTabId,createSettingsTabs} from '../agy/settings-tabs.js';

const ids=['workspace','appearance','alerts'];

function mockDocument(){
  return {activeElement:null,createElement(tag){
    const attrs=new Map(),listeners=new Map(),doc=this;
    return {tag,children:[],parentNode:null,scrollTop:0,
      setAttribute(key,value){attrs.set(key,String(value))},
      getAttribute(key){return attrs.get(key)??null},
      appendChild(child){this.children.push(child);child.parentNode=this;return child},
      remove(){
        if(!this.parentNode)return;
        const siblings=this.parentNode.children;
        siblings.splice(siblings.indexOf(this),1);
        this.parentNode=null;
      },
      focus(options){
        for(let node=this;node;node=node.parentNode)assert.ok(!node.hidden);
        doc.activeElement=this;
        doc.focusOptions=options;
      },
      addEventListener(type,fn){
        if(!listeners.has(type))listeners.set(type,new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type,fn){listeners.get(type)?.delete(fn)},
      listenerCount(type){return listeners.get(type)?.size??0},
      fire(type,key,options={}){
        let prevented=false;
        for(const fn of listeners.get(type)??[])fn({key,...options,preventDefault(){prevented=true}});
        return prevented;
      }
    };
  }};
}

function setup(options={}){
  const doc=mockDocument(),container=doc.createElement('div'),changes=[];
  const api=createSettingsTabs({doc,container,onChange:id=>changes.push(id),...options});
  const [list,...panels]=container.children,tabs=list.children;
  function check(active){
    assert.equal(api.active(),active);
    assert.equal(list.getAttribute('data-active'),active);
    for(const [i,id] of ids.entries()){
      const selected=id===active;
      assert.equal(tabs[i].getAttribute('aria-selected'),String(selected));
      assert.equal(tabs[i].tabIndex,selected?0:-1);
      assert.equal(panels[i].hidden,!selected);
    }
  }
  return {doc,container,changes,api,list,tabs,panels,check};
}

test('definitions and helpers accept only exact ids and wrap in tab order',()=>{
  assert.deepEqual(SETTINGS_TAB_DEFS,[{id:'workspace',label:'工作区'},
    {id:'appearance',label:'外观排版'},{id:'alerts',label:'提醒开屏'}]);
  for(const id of [null,undefined,0,{},['alerts'],'',' alerts ','constructor','__proto__','toString']){
    assert.equal(normalizeTabId(id),'workspace');
  }
  for(const [i,id] of ids.entries()){
    assert.equal(normalizeTabId(id),id);
    assert.equal(nextTabId(id,'ArrowRight'),ids[(i+1)%3]);
    assert.equal(nextTabId(id,'ArrowLeft'),ids[(i+2)%3]);
    assert.equal(nextTabId(id,'Home'),'workspace');
    assert.equal(nextTabId(id,'End'),'alerts');
    assert.equal(nextTabId(id,'Tab'),id);
  }
  assert.equal(nextTabId('bad','ArrowLeft'),'alerts');
});

test('ARIA links, labels, single tab stop and unique ids across instances',()=>{
  const {api,doc,list,tabs,panels,check,changes}=setup();
  check('workspace');
  assert.equal(doc.activeElement,null);
  assert.deepEqual(changes,[]);
  assert.equal(list.getAttribute('role'),'tablist');
  assert.equal(list.getAttribute('aria-label'),'设置分组');
  assert.deepEqual(tabs.map(t=>t.textContent),['工作区','外观排版','提醒开屏']);
  assert.equal(panels.length,3);
  for(const [i,id] of ids.entries()){
    const tab=tabs[i],panel=api.panel(id);
    assert.equal(panel,panels[i]);
    assert.equal(tab.tag,'button');
    assert.equal(tab.type,'button');
    assert.equal(tab.getAttribute('role'),'tab');
    assert.equal(tab.getAttribute('aria-controls'),panel.id);
    assert.equal(panel.getAttribute('role'),'tabpanel');
    assert.equal(panel.getAttribute('aria-labelledby'),tab.id);
    assert.equal(panel.tabIndex,0);
  }
  const other=doc.createElement('div');
  createSettingsTabs({doc,container:other});
  const [second,...rest]=other.children;
  const names=[...tabs,...panels,...second.children,...rest].map(n=>n.id);
  assert.ok(names.every(Boolean));
  assert.equal(new Set(names).size,12);
});

test('assigned sections survive switching and repeated clicks preserve scroll',()=>{
  const {api,doc,container,tabs,panels,check,changes}=setup({initialTab:'alerts'});
  check('alerts');
  const sections=ids.map(id=>api.panel(id).appendChild(doc.createElement('section')));
  for(const [i,id] of ids.entries()){
    container.scrollTop=90;
    tabs[i].fire('click');
    check(id);
    assert.equal(doc.activeElement,tabs[i]);
    assert.equal(container.scrollTop,0);
    container.scrollTop=80;
    tabs[i].fire('click');
    assert.equal(container.scrollTop,80);
    assert.equal(panels[i].children[0],sections[i]);
  }
  assert.deepEqual(changes,ids);
});

test('keyboard activation follows focus, wraps, handles endpoints and leaves other keys alone',()=>{
  const {doc,tabs,changes,check}=setup();
  for(const [from,key,to] of [[0,'ArrowLeft',2],[2,'ArrowRight',0],[0,'ArrowRight',1],
    [1,'ArrowLeft',0],[0,'End',2],[2,'End',2],[2,'Home',0],[0,'Home',0]]){
    assert.equal(tabs[from].fire('keydown',key),true);
    check(ids[to]);
    assert.equal(doc.activeElement,tabs[to]);
    assert.deepEqual(doc.focusOptions,{preventScroll:true});
  }
  for(const key of ['Tab','Escape','ArrowUp','ArrowDown','Enter',' ']){
    assert.equal(tabs[0].fire('keydown',key),false);
    check('workspace');
  }
  assert.deepEqual(changes,['alerts','workspace','appearance','workspace','alerts','workspace']);
});

test('programmatic focus is opt-in and invalid selections fall back safely',()=>{
  const {api,doc,tabs,check,changes}=setup({initialTab:'bad'});
  check('workspace');
  api.select('appearance');
  check('appearance');
  assert.equal(doc.activeElement,null);
  api.select('appearance',{focus:true});
  assert.equal(doc.activeElement,tabs[1]);
  api.select('__proto__',{focus:true});
  check('workspace');
  assert.equal(doc.activeElement,tabs[0]);
  assert.deepEqual(changes,['appearance','workspace']);
});

test('storage round trip, explicit initial selection and reopening without redundant writes',()=>{
  const saved=new Map(),writes=[];
  const storage={getItem:key=>saved.get(key)??null,setItem(key,id){writes.push(id);saved.set(key,id)}};
  const first=setup({storage});
  first.api.select('alerts');
  first.api.select('alerts');
  first.api.dispose();
  assert.deepEqual(writes,['alerts']);
  setup({storage,initialTab:'appearance'}).check('appearance');
  const {api,check,container,doc,tabs,changes}=setup({storage});
  check('alerts');
  container.scrollTop=88;
  api.restore();
  assert.equal(container.scrollTop,0);
  assert.equal(doc.activeElement,tabs[2]);
  const [key]=saved.keys();
  saved.set(key,'appearance');
  api.restore();
  check('appearance');
  assert.equal(doc.activeElement,tabs[1]);
  saved.set(key,'constructor');
  api.restore();
  check('workspace');
  setup({storage}).check('workspace');
  assert.deepEqual(changes,['appearance','workspace']);
  assert.deepEqual(writes,['alerts']);
});

test('invalid explicit initial tabs override saved selections; corrupt storage falls back without writing',()=>{
  for(const bad of [null,'','unknown',' alerts ','__proto__','constructor','["alerts"]',42,{},['alerts']]){
    const writes=[];
    const storage={getItem:()=> 'alerts',setItem:(key,value)=>writes.push(value)};
    const explicit=setup({initialTab:bad,storage});
    explicit.check('workspace');
    assert.deepEqual(explicit.changes,[]);
    storage.getItem=()=>bad;
    const stored=setup({storage});
    stored.check('workspace');
    assert.deepEqual(stored.changes,[]);
    assert.deepEqual(writes,[]);
  }
});

test('selecting the active id repeatedly only moves focus when requested',()=>{
  const writes=[];
  const storage={setItem:(key,value)=>writes.push(value)};
  const {api,container,doc,tabs,check,changes}=setup({storage});
  for(const [i,id] of ids.entries()){
    api.select(id);
    container.scrollTop=47;
    api.select(id);
    api.select(id,{focus:true});
    check(id);
    assert.equal(doc.activeElement,tabs[i]);
    assert.equal(container.scrollTop,47);
    assert.deepEqual(changes,ids.slice(1,i+1));
    assert.deepEqual(writes,changes);
  }
  api.select('invalid');
  api.select('constructor');
  assert.deepEqual(changes,['appearance','alerts','workspace']);
  assert.deepEqual(writes,changes);
});

test('unrelated keys, shortcuts, composition and handled events do not consume navigation',()=>{
  const {tabs,doc,changes,check,container}=setup({initialTab:'appearance'});
  container.scrollTop=57;
  for(const key of ['PageUp','PageDown','Delete','a','Tab','Escape','F1','',undefined]){
    assert.equal(tabs[1].fire('keydown',key),false);
  }
  for(const flag of ['ctrlKey','metaKey','shiftKey','altKey','isComposing','defaultPrevented']){
    assert.equal(tabs[1].fire('keydown','ArrowRight',{[flag]:true}),false);
  }
  check('appearance');
  assert.equal(container.scrollTop,57);
  assert.equal(doc.activeElement,null);
  assert.deepEqual(changes,[]);
});

test('absent, incomplete or throwing storage retains the live selection',()=>{
  const fail=()=>{throw new Error('storage denied')};
  for(const storage of [undefined,null,{}, {getItem:fail,setItem:fail},
    {getItem:()=> 'alerts',setItem:fail},{getItem:()=> 'alerts'}]){
    const {api,check,doc,tabs}=setup({storage});
    api.select('appearance');
    api.restore();
    check('appearance');
    assert.equal(doc.activeElement,tabs[1]);
  }
});

test('dispose removes only owned nodes and listeners, even when called twice',()=>{
  const {api,doc,container,tabs,changes}=setup();
  const sibling=container.appendChild(doc.createElement('footer'));
  api.dispose();
  api.dispose();
  assert.deepEqual(container.children,[sibling]);
  for(const tab of tabs){
    assert.equal(tab.listenerCount('click'),0);
    assert.equal(tab.listenerCount('keydown'),0);
    tab.fire('click');
    assert.equal(tab.fire('keydown','End'),false);
  }
  api.select('appearance',{focus:true});
  api.restore();
  assert.equal(doc.activeElement,null);
  assert.equal(api.active(),'workspace');
  assert.deepEqual(changes,[]);
});

test('component CSS keeps narrow tabs usable and enables motion only by preference',()=>{
  const css=readFileSync(new URL('../agy/settings-tabs.css',import.meta.url),'utf8');
  assert.match(css,/\.agy-settings-tabs\s*\{[^}]*repeat\(3,minmax\(0,1fr\)\)[^}]*position:sticky/);
  assert.match(css,/\.agy-settings-tabs>button\s*\{[^}]*min-width:0[^}]*white-space:normal[^}]*overflow-wrap:anywhere/);
  assert.match(css,/\.agy-settings-panel\[hidden\]\{display:none!important/);
  assert.match(css,/:focus-visible[^}]*outline:/);
  const selectedFocus=css.match(/\.agy-settings-tabs>button\[aria-selected=true\]:focus-visible\s*\{([^}]*)\}/)?.[1]??'';
  assert.match(selectedFocus,/\boutline(?:-color)?\s*:[^;]*var\(--on\)/);
  assert.doesNotMatch(selectedFocus,/\boutline(?:-color)?\s*:[^;]*var\(--solid\)/);
});

test('the indicator has no animation or transition outside the motion opt-in query',()=>{
  const css=readFileSync(new URL('../agy/settings-tabs.css',import.meta.url),'utf8');
  const motion=/@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{\s*\.agy-settings-tabs>button\s*\{[^}]*transition:[^}]*\}\s*\}/;
  assert.match(css,motion);
  assert.doesNotMatch(css.replace(motion,''),/\b(?:animation|transition)(?:-[a-z-]+)?\s*:/);
});
