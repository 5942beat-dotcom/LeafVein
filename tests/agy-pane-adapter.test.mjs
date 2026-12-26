import {test} from 'node:test';
import assert from 'node:assert/strict';
import {computePaneGeometry,createSettleDebouncer,isBrowserHoleActive,shouldPauseWallpaper} from '../agy/pane-adapter.js';

const rect=(left,top,width,height)=>({left,top,width,height});
const paneRect=rect(240,50,1600,900),composerRect=rect(672,800,736,110);
const desktop={paneRect,composerRect};

test('wide desktop reserves a centred text column in pane-local CSS pixels',()=>{
  assert.deepEqual(computePaneGeometry(desktop),{
    w:1600,h:900,scale:1,centre:800,half:384,left:416,right:416,band:750,
    home:false,compactLeft:false,compactRight:false,triggerTight:false,
    overviewInsetRight:0,overviewInsetBottom:0
  });
  const wide=computePaneGeometry({...desktop,composerRect:rect(540,800,1000,110)});
  assert.equal(wide.half,500);
  assert.equal(wide.left,300);assert.equal(wide.right,300);
});

test('narrow split panes collapse both gutters and ignore neighboring panels',()=>{
  const split={paneRect:rect(1100,80,520,760),composerRect:rect(1120,650,480,160)};
  const geo=computePaneGeometry({...split,overviewRect:rect(1620,80,320,760)});
  assert.equal(geo.centre,260);assert.equal(geo.half,260);
  assert.equal(geo.left,0);assert.equal(geo.right,0);
  assert.equal(geo.band,570);
  assert.ok(geo.compactLeft&&geo.compactRight&&geo.triggerTight);
  assert.equal(geo.overviewInsetRight,0);assert.equal(geo.overviewInsetBottom,0);
  const custom=computePaneGeometry({...split,minTextHalfWidth:200});
  assert.equal(custom.half,240);assert.equal(custom.right,20);
});

test('off-centre editors compact only the affected side',()=>{
  const geo=computePaneGeometry({...desktop,composerRect:rect(360,800,768,110)});
  assert.equal(geo.centre,504);assert.equal(geo.left,120);assert.equal(geo.right,712);
  assert.equal(geo.compactLeft,true);assert.equal(geo.compactRight,false);
  assert.equal(geo.triggerTight,false);
});

test('scaled pane and viewport coordinates produce the same local geometry',()=>{
  const scaled=computePaneGeometry({paneRect:{...rect(60,10,800,450),offsetWidth:1600},
    composerRect:{x:276,y:385,width:368,height:55}});
  assert.deepEqual(scaled,{...computePaneGeometry(desktop),scale:.5});
});

test('zoomed pane normalizes greeting, editor and overview against the same origin',()=>{
  const scaled=computePaneGeometry({paneRect:{...rect(120,80,2000,1125),offsetWidth:1600},
    composerRect:rect(620,980,900,125),greetingRect:rect(520,330,1100,100),
    overviewRect:rect(1820,80,300,1125)});
  const local=computePaneGeometry({paneRect:rect(0,0,1600,900),composerRect:rect(400,720,720,100),
    greetingRect:rect(320,200,880,80),overviewRect:rect(1360,0,240,900)});
  assert.deepEqual(scaled,{...local,scale:1.25});
});

test('offsetWidth rounding and invalid measurements do not invent a transform',()=>{
  const fractional={...paneRect,width:1599.5};
  const unscaled=computePaneGeometry({paneRect:fractional,composerRect});
  for(const offsetWidth of [1600,0,-1,NaN,Infinity]){
    assert.deepEqual(computePaneGeometry({paneRect:{...fractional,offsetWidth},composerRect}),unscaled);
  }
  const hidden=computePaneGeometry({paneRect:{...paneRect,width:0,offsetWidth:1600},composerRect});
  assert.equal(hidden.w,0);assert.equal(hidden.scale,1);
});

test('welcome greeting widens the protected area and limits the home band',()=>{
  const greetingRect=rect(590,300,900,80);
  const geo=computePaneGeometry({...desktop,greetingRect});
  assert.equal(geo.home,true);assert.equal(geo.band,250);
  assert.equal(geo.half,450);assert.equal(geo.left,350);assert.equal(geo.right,350);
  for(const hidden of [null,rect(590,300,0,80),rect(0,0,120,40)]){
    assert.deepEqual(computePaneGeometry({...desktop,greetingRect:hidden}),computePaneGeometry(desktop));
  }
});

test('a greeting below or overlapping the editor cannot activate home or change gutters',()=>{
  for(const floatingComposer of [false,true]){
    const input={paneRect,composerRect:rect(672,420,736,100),floatingComposer};
    const thread=computePaneGeometry(input);
    for(const top of [540,420,380]){
      assert.deepEqual(computePaneGeometry({...input,greetingRect:rect(260,top,1200,80)}),thread);
    }
    assert.equal(computePaneGeometry({...input,greetingRect:rect(260,340,1200,80)}).home,true);
  }
});

test('scaled greeting allows touching edges but rejects a small overlap',()=>{
  const geometry=top=>computePaneGeometry({paneRect:{...rect(0,0,1500,900),offsetWidth:1000},
    greetingRect:rect(300,200,900,44),composerRect:rect(300,top,900,100)});
  const touching=geometry(244);
  assert.equal(touching.home,true);assert.equal(touching.band,200/1.5);
  assert.equal(geometry(243.9).home,false);
});

test('opposing home elements cannot expose a false gutter at a split boundary',()=>{
  const geo=computePaneGeometry({paneRect:rect(100,0,600,700),
    greetingRect:rect(100,90,160,50),composerRect:rect(440,300,300,90)});
  assert.equal(geo.left,0);assert.equal(geo.right,0);
  assert.equal(geo.centre,300);assert.equal(geo.half,300);
});

test('floating composer keeps the full band but still protects text and greeting',()=>{
  const floating={...desktop,floatingComposer:true};
  assert.deepEqual(computePaneGeometry(floating),{...computePaneGeometry(desktop),band:900});
  assert.equal(computePaneGeometry({...floating,greetingRect:rect(700,400,600,90)}).band,350);
});

test('overview reserves one inset, clipped to the pane rather than the viewport',()=>{
  const side=computePaneGeometry({...desktop,overviewRect:rect(1440,50,460,900)});
  assert.equal(side.overviewInsetRight,400);assert.equal(side.overviewInsetBottom,0);
  assert.equal(side.triggerTight,true);
  const tray=computePaneGeometry({...desktop,overviewRect:rect(240,810,1600,190)});
  assert.equal(tray.overviewInsetRight,0);assert.equal(tray.overviewInsetBottom,140);
});

test('left and zero-size overviews never displace controls at the right edge',()=>{
  for(const input of [desktop,{paneRect:rect(240,50,520,900),composerRect:rect(260,800,480,110)}]){
    const base=computePaneGeometry(input);
    for(const overviewRect of [rect(220,50,200,900),rect(250,740,160,200),
      rect(240+base.w-180,50,0,900),rect(240+base.w-180,50,180,0)]){
      assert.deepEqual(computePaneGeometry({...input,overviewRect}),base);
    }
    const right=computePaneGeometry({...input,overviewRect:rect(240+base.w-180,50,180,900)});
    assert.equal(right.overviewInsetRight,180);assert.equal(right.overviewInsetBottom,0);
  }
});

test('zero, negative, missing and non-finite dimensions stay bounded',()=>{
  for(const n of [0,-10,Infinity,NaN,undefined]){
    const geo=computePaneGeometry({paneRect:rect(0,0,n,n),composerRect,
      greetingRect:composerRect,overviewRect:composerRect,minTextHalfWidth:n});
    for(const key of ['w','h','centre','half','left','right','band','overviewInsetRight','overviewInsetBottom']){
      assert.equal(geo[key],0,key);
    }
    assert.equal(geo.scale,1);assert.equal(geo.home,false);
    const empty=computePaneGeometry({paneRect,composerRect:rect(0,0,n,n)});
    assert.equal(empty.centre,800);assert.equal(empty.band,900);
  }
  assert.equal(computePaneGeometry().w,0);
});

test('browser holes match only true markers on the pane or within its subtree',()=>{
  const selector='[data-has-browser-hole="true"]';
  for(const pane of [null,{}, {dataset:{hasBrowserHole:'false'}},{querySelector(){throw Error('detached')}}]){
    assert.equal(isBrowserHoleActive(pane),false);
  }
  assert.equal(isBrowserHoleActive({dataset:{hasBrowserHole:'true'}}),true);
  assert.equal(isBrowserHoleActive({matches:s=>s===selector}),true);
  assert.equal(isBrowserHoleActive({querySelector:s=>s===selector?{}:null}),true);
});

test('pause reasons prioritize browser holes and quiet mode over transient bounds',()=>{
  assert.deepEqual(shouldPauseWallpaper(desktop),{paused:false,reason:'ok'});
  assert.deepEqual(shouldPauseWallpaper({hasBrowserHole:true,quiet:true}),{paused:true,reason:'browser-hole'});
  assert.deepEqual(shouldPauseWallpaper({quiet:true}),{paused:true,reason:'quiet'});
  for(const key of ['paneRect','composerRect']){
    assert.deepEqual(shouldPauseWallpaper({...desktop,[key]:null}),{paused:true,reason:'missing-pane'});
    for(const invalid of [rect(0,0,0,150),rect(0,0,300,-1),rect(0,0,NaN,150)]){
      assert.deepEqual(shouldPauseWallpaper({...desktop,[key]:invalid}),{paused:true,reason:'zero-bounds'});
    }
  }
});

function timers(){
  const jobs=new Map();
  let next=0;
  function schedule(fn,delay){
    const id=next++;
    jobs.set(id,{fn,delay});
    return id;
  }
  function run(id){
    const {fn}=jobs.get(id);
    jobs.delete(id);
    fn();
  }
  return {jobs,schedule,cancel:id=>jobs.delete(id),run};
}

test('split transitions coalesce to the latest callback, even if a stale timer fires',()=>{
  const clock=timers(),calls=[];
  const settle=createSettleDebouncer(clock);
  settle.trigger(()=>calls.push('resize'));
  const stale=clock.jobs.get(0);
  assert.equal(stale.delay,220);
  settle.trigger(()=>calls.push('split'));
  assert.deepEqual([...clock.jobs.keys()],[1]);
  stale.fn();assert.deepEqual(calls,[]);
  clock.run(1);settle.flush();
  assert.deepEqual(calls,['split']);
});

test('flush runs pending work once and permits a new cycle from the callback',()=>{
  const clock=timers();
  let count=0;
  const settle=createSettleDebouncer({...clock,delayMs:45,onSettle(){
    if(++count===1)settle.trigger();
  }});
  settle.flush();assert.equal(count,0);
  settle.trigger();assert.equal(clock.jobs.get(0).delay,45);
  settle.flush();assert.equal(count,1);
  assert.deepEqual([...clock.jobs.keys()],[1]);
  clock.run(1);settle.flush();assert.equal(count,2);
});

test('trigger after idle disposal never calls the scheduler or either callback',()=>{
  const unexpected=()=>assert.fail('disposed pane touched the scheduler or callback');
  const settle=createSettleDebouncer({schedule:unexpected,cancel:unexpected,onSettle:unexpected});
  settle.dispose();
  settle.trigger();settle.trigger(unexpected);settle.flush();
});

test('dispose cancels only its own pane and prevents future triggers and flushes',()=>{
  const clock=timers(),calls=[];
  const first=createSettleDebouncer({...clock,onSettle:()=>calls.push('first')});
  const second=createSettleDebouncer({...clock,onSettle:()=>calls.push('second')});
  first.trigger();second.trigger();
  const stale=clock.jobs.get(0);
  first.dispose();first.dispose();first.trigger();first.flush();stale.fn();
  assert.deepEqual([...clock.jobs.keys()],[1]);
  clock.run(1);
  assert.deepEqual(calls,['second']);
});
