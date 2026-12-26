// SPDX-License-Identifier: MIT
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bgAlpha,hasOpaqueBg,isFullPaneCanvasRect,computeOverviewAvoidance,createCanvasShield} from '../agy/canvas-shield.js';

test('alpha handles legacy and modern RGB and HSL, percentages and clamps',()=>{
  for(const [color,alpha] of [
    [' transparent ',0],['RGB(10, 20, 30)',1],['rgb(20% 30% 40%)',1],
    ['rgba(10,20,30, .45)',0.45],['rgba(0, 0, 0, 15%)',0.15],
    ['hsl(120, 50%, 50%)',1],['hsla(120, 50%, 50%, 0)',0],
    ['rgb(0 0 0 / 2%)',0.02],['rgba(0 0 0/1e-2)',0.01],
    ['HSL(0.2turn 20% 30% / 25%)',0.25],['hsla(0 0% 0% / .9)',0.9],
    ['color(display-p3 1 0 0 / 70%)',0.7],['oklch(50% .2 30 / .4)',0.4],
    ['rgb(1 2 3 / 110%)',1],['rgba(0,0,0,-1)',0],['hsl(0 0% 0% / 2)',1],
    [undefined,0],['',0],['invalid',0],['rgba(0,0,0,invalid)',0],['rgb(0 0 0 /)',0]
  ])assert.equal(bgAlpha(color),alpha,String(color));
});

test('opacity threshold is strict and images count independently',()=>{
  assert.equal(hasOpaqueBg(null),false);
  assert.equal(hasOpaqueBg({backgroundColor:'rgb(0 0 0 / 2%)',backgroundImage:' none '}),false);
  assert.equal(hasOpaqueBg({backgroundColor:'rgba(0,0,0,.0201)'}),true);
  assert.equal(hasOpaqueBg({backgroundColor:'transparent',backgroundImage:'linear-gradient(red, blue)'}),true);
  assert.equal(hasOpaqueBg({backgroundImage:'   '}),false);
});

const bounds={left:100,top:40,width:600,height:500};
test('full pane cutoffs include exactly 85%, 70%, and both 48px edge limits',()=>{
  const fits=patch=>isFullPaneCanvasRect({...bounds,...patch},bounds);
  assert.equal(fits({left:148,width:510,height:350}),true);
  assert.equal(fits({left:142,width:510}),true);
  assert.equal(fits({left:145,width:509.9}),false);
  assert.equal(fits({height:349.9}),false);
  assert.equal(fits({left:149,width:551}),false);
  assert.equal(fits({width:551}),false);
  assert.equal(fits({left:51,width:649}),false);
  assert.equal(fits({width:649}),false);
  assert.equal(isFullPaneCanvasRect({left:100,top:40,right:700,bottom:540},bounds),true);
  assert.equal(isFullPaneCanvasRect(null,bounds),false);
  assert.equal(isFullPaneCanvasRect(bounds,{...bounds,width:0}),false);
});

test('only the portion of the canvas inside the pane counts toward coverage',()=>{
  assert.equal(isFullPaneCanvasRect({...bounds,top:190},bounds),true);
  assert.equal(isFullPaneCanvasRect({...bounds,top:191},bounds),false);
  assert.equal(isFullPaneCanvasRect({...bounds,top:-420},bounds),false);
  const narrow={...bounds,width:200};
  assert.equal(isFullPaneCanvasRect({...narrow,left:140},narrow),false);
});

const portrait={left:540,top:120,width:150,height:300};
const overview={left:600,top:60,width:100,height:160};
const avoid=patch=>computeOverviewAvoidance({paneBounds:bounds,portraitRect:portrait,overviewRect:overview,...patch});
test('invalid dimensions override even plausible DOMRect edges in every geometry input',()=>{
  const empty={collides:false,overlapArea:0,shiftY:0,hidePortrait:false,mode:'avoid'};
  for(const key of ['width','height']){
    for(const value of [0,-1,NaN,Infinity,-Infinity]){
      for(const edges of [{},{right:700,bottom:540}]){
        const rect={...bounds,...edges,[key]:value};
        assert.equal(isFullPaneCanvasRect(rect,bounds),false);
        assert.equal(isFullPaneCanvasRect(bounds,rect),false);
        for(const input of ['paneBounds','overviewRect','portraitRect']){
          assert.deepEqual(avoid({[input]:rect}),empty,`${input}.${key}=${value}`);
        }
      }
    }
  }
});

test('avoid shifts below the overview by the minimum distance, not the overlap height',()=>{
  assert.deepEqual(avoid(),{collides:true,overlapArea:9000,shiftY:100,hidePortrait:false,mode:'avoid'});
  const inside={left:650,top:150,right:670,bottom:240};
  assert.deepEqual(avoid({overviewRect:inside}),{collides:true,overlapArea:1800,shiftY:120,hidePortrait:false,mode:'avoid'});
  assert.deepEqual(avoid({overviewRect:inside}),avoid({overviewRect:inside,mode:'avoid'}));
});

test('avoid caps movement at the pane bottom and hides only if clearance is impossible',()=>{
  assert.deepEqual(avoid({overviewRect:{...overview,height:200}}),
    {collides:true,overlapArea:12600,shiftY:120,hidePortrait:true,mode:'avoid'});
  const result=avoid({portraitRect:{...portrait,height:450}});
  assert.equal(result.shiftY,0);
  assert.equal(result.hidePortrait,true);
});

test('keep reports the clipped intersection without shifting or hiding',()=>{
  assert.deepEqual(avoid({mode:'keep',portraitRect:{...portrait,width:200},overviewRect:{...overview,width:160,height:500}}),
    {collides:true,overlapArea:30000,shiftY:0,hidePortrait:false,mode:'keep'});
});

test('missing, invalid, separated or just touching rectangles do not collide',()=>{
  for(const patch of [{overviewRect:null},{portraitRect:null},{paneBounds:null},
    {overviewRect:{...overview,left:690}},{overviewRect:{...overview,height:60}},
    {overviewRect:{...overview,left:120}},{overviewRect:{...overview,width:NaN}}]){
    assert.deepEqual(avoid(patch),{collides:false,overlapArea:0,shiftY:0,hidePortrait:false,mode:'avoid'});
  }
});

const host='data-lv-agy-host',canvas='data-lv-agy-canvas',bg='data-lv-agy-bg';
function fixture(){
  const writes=[],points=[],nodes=[],styles=new Set();
  function element(name,parentElement,rect=bounds){
    const attrs=new Map(),properties=new Map();
    const node={name,parentElement,parentNode:parentElement,className:'',color:'rgb(20,30,40)',image:'none',
      attrs,properties,style:{
        setProperty(key,value){writes.push([name,'property',key]);properties.set(key,value)},
        removeProperty(key){writes.push([name,'unset',key]);properties.delete(key)},
        getPropertyValue(key){return properties.get(key)??''}
      },
      set id(value){writes.push([name,'id']);this._id=value},get id(){return this._id},
      contains(node){return node===this||!!node?.parentElement&&this.contains(node.parentElement)},
      matches(selector){return selector===name||selector===`[${host}]`&&attrs.has(host)},
      closest(selector){return this.matches(selector)?this:this.parentElement?.closest(selector)??null},
      getBoundingClientRect(){return rect},
      hasAttribute(key){return attrs.has(key)},getAttribute(key){return attrs.get(key)??null},
      setAttribute(key,value){writes.push([name,'set',key]);attrs.set(key,value)},
      removeAttribute(key){writes.push([name,'remove',key]);attrs.delete(key)},
      set textContent(value){writes.push([name,'text']);this.text=value},
      remove(){writes.push([name,'detach']);this.parentNode=this.parentElement=null;styles.delete(this)}
    };
    nodes.push(node);
    return node;
  }
  const root=element('html'),body=element('body',root),pane=element('.pane',body);
  const wrapper=element('wrapper',pane),composer=element('composer',wrapper);
  const surface=element('surface',pane),clear=element('clear',pane);
  surface.color=clear.color='transparent';
  surface.image='linear-gradient(red, blue)';
  const stack=[surface,clear,wrapper,pane,body];
  const doc={documentElement:root,body,styles,nodes,get style(){return [...styles][0]??null},
    head:{appendChild(node){writes.push(['head','append']);node.parentNode=this;styles.add(node)}},
    createElement:element,getElementById:id=>[...styles].find(node=>node.id===id)??null,
    querySelector:selector=>selector==='.pane'?pane:null,
    elementsFromPoint(x,y){points.push([x,y]);return stack}
  };
  const win={getComputedStyle(node){
    const style=doc.style;
    const active=style?.text?.trim()&&!style.disabled&&!style.sheet?.disabled&&
      (style.media??style.getAttribute('media'))!=='not all';
    if(active&&node.closest(`[${host}]`)&&(node.hasAttribute(bg)||node.hasAttribute(canvas))){
      return {backgroundColor:'transparent',backgroundImage:'none'};
    }
    return {backgroundColor:node.color,backgroundImage:node.image};
  }};
  const shield=createCanvasShield({doc,win,paneSelector:'.pane',canvasSkipSelector:'.skip',
    ancestorSkipSelector:'.protected',styleId:'test-shield'});
  const update=options=>shield.update({pane,composer,bounds,left:20,right:40,...options});
  return {doc,win,shield,element,writes,points,stack,pane,wrapper,composer,surface,clear,update};
}

test('shield samples both gutters, scopes CSS, and does not write on repeated updates',()=>{
  const {doc,pane,wrapper,surface,clear,points,update,writes}=fixture();
  update({pane:undefined});
  assert.equal(doc.style.id,'test-shield');
  assert.match(doc.style.text,/\[data-lv-agy-host\] \[data-lv-agy-canvas\]/);
  assert.match(doc.style.text,/background-color: transparent !important/);
  assert.match(doc.style.text,/background-image: none !important/);
  assert.ok(pane.hasAttribute(host)&&pane.hasAttribute(bg)&&wrapper.hasAttribute(bg));
  assert.ok(surface.hasAttribute(canvas));
  assert.ok(!clear.hasAttribute(canvas)&&!doc.body.hasAttribute(canvas));
  assert.deepEqual([...new Set(points.map(([x])=>x))],[110,680]);
  assert.ok(points.every(([,y])=>y>40&&y<540));
  writes.length=0;
  update();update();
  assert.deepEqual(writes,[]);
});

test('shield leaves protected ancestors, overview, composer, nested panes and small cards intact',()=>{
  const {element,stack,pane,composer,update,points}=fixture();
  const protectedNode=element('.protected',pane);
  composer.parentElement=protectedNode;
  const untouched=[protectedNode,composer,element('input',composer),element('card',pane,{...bounds,height:150}),
    element('.skip',pane),element('child',element('.skip',pane)),element('nested',element('.pane',pane)),
    element('[data-testid="overview-panel-host"]',pane)];
  stack.push(...untouched);
  update({left:0});
  assert.ok(points.length&&points.every(([x])=>x===680));
  for(const node of untouched)assert.ok(!node.hasAttribute(bg)&&!node.hasAttribute(canvas),node.name);
});

test('excluded subtrees cannot supply canvas hits or recruit outer composer ancestors',()=>{
  for(const selector of ['dialog','[role="dialog"]','[role="alertdialog"]','[aria-modal="true"]',
    '[data-testid="overview-panel-host"]','.protected','.skip','.pane']){
    const {element,pane,stack,update,surface,writes}=fixture();
    const outer=element('outer',pane),excluded=element(selector,outer),inner=element('inner',excluded);
    const composer=element('composer',inner);
    stack.push(excluded,inner,composer,element('editor',composer));
    update({composer});
    for(const node of [outer,excluded,inner,composer])assert.equal(node.attrs.size,0,selector);
    assert.ok(surface.hasAttribute(canvas));
    writes.length=0;
    update({composer});
    assert.deepEqual(writes,[]);
  }
});

test('stale, reparented and detached hits are unmarked, not measured again',()=>{
  const {element,pane,stack,update,surface,composer,wrapper,writes}=fixture();
  const child=element('child',surface),other=element('other',pane);
  stack.push(child,child,other);
  update();
  assert.ok(child.hasAttribute(canvas)&&other.hasAttribute(canvas));
  surface.parentElement=element('dialog',pane);
  other.isConnected=false;
  wrapper.remove();
  for(const node of [child,surface,other,wrapper,composer]){
    node.getBoundingClientRect=()=>assert.fail(`measured ${node.name}`);
  }
  update();
  for(const node of [child,surface,other,wrapper])assert.equal(node.attrs.size,0);
  writes.length=0;
  update();
  assert.deepEqual(writes,[]);
});

test('detached panes and panes inside a dialog, overview or composer are not sampled',()=>{
  const {doc,element,pane,update,points,writes,shield}=fixture();
  update();
  pane.remove();
  points.length=0;
  update();
  shield.restore(true);
  assert.ok(doc.nodes.every(node=>node.attrs.size===0));
  writes.length=0;
  for(const selector of ['dialog','[data-testid="overview-panel-host"]','composer']){
    const parent=element(selector,doc.body);
    update({pane:element('.pane',parent),composer:selector==='composer'?parent:null});
  }
  update();
  assert.deepEqual(points,[]);
  assert.deepEqual(writes,[]);
});

test('restore(true) clears all owned state after repeated samples, role changes and detachment',()=>{
  const {doc,shield,pane,wrapper,surface,stack,update,writes}=fixture();
  stack.push(surface,wrapper,pane);
  update();
  update({composer:null});
  assert.ok(wrapper.hasAttribute(canvas)&&!wrapper.hasAttribute(bg));
  doc.style.id='changed-by-host';
  update();
  assert.equal(doc.styles.size,1);
  assert.equal(doc.style.id,'test-shield');
  writes.length=0;
  for(let i=0;i<10;i++)update();
  assert.deepEqual(writes,[]);
  surface.remove();pane.remove();
  shield.restore(true);
  assert.equal(doc.styles.size,0);
  for(const node of doc.nodes){
    assert.equal(node.attrs.size,0,node.name);
    assert.equal(node.properties.size,0,node.name);
  }
  writes.length=0;
  shield.restore(true);shield.dispose();
  assert.deepEqual(writes,[]);
});

test('theme changes uncover computed backgrounds once and reconcile new and old canvases',()=>{
  const {doc,update,surface,clear,wrapper,writes}=fixture();
  update();
  const style=doc.style;
  doc.documentElement.setAttribute('data-theme','light');
  surface.image='none';wrapper.color='transparent';clear.color='hsl(0 0% 98%)';
  update();
  assert.equal(doc.style,style);
  assert.ok(!surface.hasAttribute(canvas)&&!wrapper.hasAttribute(bg)&&clear.hasAttribute(canvas));
  writes.length=0;
  update();
  assert.deepEqual(writes,[]);
});

test('stale samples and previous panes are restored, including on missing bounds',()=>{
  const {update,element,stack,doc,surface,pane,wrapper}=fixture();
  update();
  stack.splice(stack.indexOf(surface),1);
  update();
  assert.ok(!surface.hasAttribute(canvas));
  const replacement=element('.pane',doc.body);
  update({pane:replacement});
  assert.ok(!pane.hasAttribute(host)&&!pane.hasAttribute(bg)&&!wrapper.hasAttribute(bg));
  assert.ok(replacement.hasAttribute(host));
  update({pane:replacement,bounds:{...bounds,height:0}});
  assert.ok(!replacement.hasAttribute(host)&&!replacement.hasAttribute(bg));
});

test('quiet and restore retain reusable style; dispose and restore(true) remove it idempotently',()=>{
  const {shield,doc,update,pane,wrapper,surface,writes}=fixture();
  update();
  const style=doc.style;
  update({quiet:true});
  assert.ok(!pane.hasAttribute(host)&&!pane.hasAttribute(bg)&&!wrapper.hasAttribute(bg)&&!surface.hasAttribute(canvas));
  assert.equal(doc.style,style);
  writes.length=0;
  update({quiet:true});shield.restore();
  assert.deepEqual(writes,[]);
  update();
  assert.equal(doc.style,style);
  assert.ok(surface.hasAttribute(canvas));
  shield.dispose();
  assert.equal(doc.style,null);
  assert.ok(!pane.hasAttribute(host)&&!surface.hasAttribute(canvas));
  writes.length=0;
  shield.restore(true);shield.dispose();
  assert.deepEqual(writes,[]);
});

test('quiet and restore suspend reusable rules while preserving external markers through dispose',()=>{
  const {doc,win,shield,pane,wrapper,surface,update}=fixture();
  pane.setAttribute(host,'existing');
  wrapper.setAttribute(bg,'existing');
  surface.setAttribute(canvas,'existing');
  update();
  const style=doc.style;
  function check(active,expectedStyle=style){
    assert.equal(doc.style,expectedStyle);
    assert.equal(doc.styles.size,expectedStyle?1:0);
    assert.equal(pane.getAttribute(host),'existing');
    assert.equal(wrapper.getAttribute(bg),'existing');
    assert.equal(surface.getAttribute(canvas),'existing');
    assert.equal(pane.hasAttribute(bg),active);
    assert.equal(win.getComputedStyle(surface).backgroundImage,active?'none':surface.image);
  }
  check(true);
  update({quiet:true});
  check(false);
  update();
  check(true);
  shield.restore();
  check(false);
  update();
  check(true);
  shield.dispose();
  check(false,null);
});

test('a removed style and missing markers are repaired once',()=>{
  const {doc,pane,surface,update,writes}=fixture();
  update();
  const style=doc.style;
  style.remove();pane.removeAttribute(host);surface.removeAttribute(canvas);
  update();
  assert.notEqual(doc.style,style);
  assert.equal(doc.style.text,style.text);
  assert.ok(pane.hasAttribute(host)&&surface.hasAttribute(canvas));
  writes.length=0;
  update();
  assert.deepEqual(writes,[]);
});

test('restore preserves existing attributes and does not remove a foreign style',()=>{
  const {doc,pane,surface,shield,update,element}=fixture();
  pane.setAttribute(host,'existing');surface.setAttribute(canvas,'existing');
  update();shield.restore(true);
  assert.equal(pane.getAttribute(host),'existing');
  assert.equal(surface.getAttribute(canvas),'existing');
  const other=element('style',doc.head);
  other.id='test-shield';doc.head.appendChild(other);
  update();shield.dispose();
  assert.equal(doc.style,other);
});
