import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const file=new URL('../editions/Trilingual/studio/completion-alert.js',import.meta.url);
const source=readFileSync(file,'utf8')+'\n__leafVeinCompletionAlert';
const {machine}=runInNewContext(source);

function traffic(receive){
  function send(at,method,params,hostId='local',requestId){
    const msg=requestId==null?{type:'mcp-notification',hostId,method,params}:
      {type:'mcp-request',hostId,request:{method,params,id:requestId}};
    return receive(at,msg,params);
  }
  function turn(at,threadId,status,turnId='t',host){
    send(at,status==='inProgress'?'turn/started':'turn/completed',{threadId,turn:{id:turnId,status}},host);
  }
  return {send,turn};
}

function session(){
  const cancelled=[],notices=[];
  const state=machine(notice=>cancelled.push(notice));
  const events=traffic((at,msg,params)=>{
    const notice=state.receive(msg,at*1000,{enabled:true,threshold:15},{background:true});
    if(notice)notices.push([at,msg.hostId,params.threadId,notice.kind]);
    return notice;
  });
  return {...events,notices,cancelled,state};
}

test('two staggered child completions leave one main reminder, even across a second child turn',()=>{
  const {send,turn,notices}=session();
  turn(0,'main','inProgress');
  send(1,'thread/started',{thread:{id:'a',parentThreadId:'main'}});
  turn(1,'a','inProgress');
  turn(2,'b','inProgress');
  send(3,'thread/started',{thread:{id:'b',parentThreadId:null,
    source:{subAgent:{thread_spawn:{parent_thread_id:'main'}}}}});
  turn(21,'a','completed');
  turn(22,'a','inProgress','next');
  turn(32,'b','completed');
  turn(40,'a','completed','next');
  turn(50,'main','completed');
  turn(51,'main','completed');
  assert.deepEqual(notices,[[50,'local','main','complete']]);
});

test('a successful spawn can supply the relation without a thread start, never a failed spawn or a message',()=>{
  const {send,turn,notices}=session();
  for(const id of ['main','child','other','failed'])turn(0,id,'inProgress');
  for(const [tool,status,id] of [['spawnAgent','completed','child'],['sendInput','completed','other'],['spawnAgent','failed','failed']]){
    send(1,'item/completed',{threadId:'main',turnId:'t',
      item:{type:'collabAgentToolCall',tool,status,senderThreadId:'main',receiverThreadIds:[id]}});
  }
  for(const id of ['child','other','failed','main'])turn(20,id,'completed');
  assert.deepEqual(notices.map(x=>x[2]),['other','failed','main']);
});

test('child approvals still notify, deduplicate and resolve without a completion sound',()=>{
  const {send,turn,notices,cancelled,state}=session();
  send(0,'thread/started',{thread:{id:'a',parentThreadId:'main'}});
  turn(1,'a','inProgress');
  const p={threadId:'a',turnId:'t'};
  const notice=send(2,'item/commandExecution/requestApproval',p,'local',42);
  send(3,'item/commandExecution/requestApproval',p,'local',42);
  send(4,'serverRequest/resolved',{threadId:'a',requestId:42});
  turn(30,'a','completed');
  assert.deepEqual(notices,[[2,'local','a','approval']]);
  assert.deepEqual(cancelled,[notice]);
  assert.equal(state.snapshot().phase,'idle');
});

test('an approval resolved before the first turn cannot ring or start a phantom task',()=>{
  const {send,turn,notices,state}=session();
  const p={threadId:'a',turnId:'t'},ask='item/commandExecution/requestApproval';
  send(1,'serverRequest/resolved',{threadId:'a',requestId:42});
  send(2,ask,p,'local',42);
  send(3,ask,p,'local',42);
  assert.equal(state.snapshot().phase,'idle');
  assert.deepEqual(notices,[]);
  send(4,ask,p,'local',43);
  send(5,ask,p,'remote',42);
  send(6,ask,{...p,threadId:'b'},'local',42);
  turn(7,'a','completed');
  send(8,ask,{...p,turnId:'other'},'local',42);
  assert.deepEqual(notices,[[4,'local','a','approval'],[5,'remote','a','approval'],
    [6,'local','b','approval'],[8,'local','a','approval']]);
});

test('keep simultaneous user chats independent by host and thread, including forks and missing metadata',()=>{
  const {send,turn,notices,state}=session();
  send(0,'thread/started',{thread:{id:'a',parentThreadId:'main'}});
  send(0,'thread/started',{thread:{id:'b',forkedFromId:'main'}});
  turn(0,'a','inProgress','t','remote');
  turn(0,'b','inProgress');
  turn(0,'a','inProgress');
  turn(15,'a','completed','t','remote');
  turn(16,'b','completed');
  turn(18,'a','completed');
  state.reset();
  turn(19,'a','inProgress');turn(35,'a','completed');
  assert.deepEqual(notices,[[15,'remote','a','complete'],[16,'local','b','complete'],[35,'local','a','complete']]);
});

test('progress, item completion, idle and status events never substitute for a completed turn',()=>{
  const {send,turn,notices}=session();
  turn(0,'main','inProgress');
  const p={threadId:'main',turnId:'t'};
  for(const at of [18,34]){
    const item={type:'agentMessage',id:'progress'+at,phase:'commentary'};
    send(at,'item/started',{...p,item});
    send(at,'item/agentMessage/delta',{...p,itemId:item.id});
    send(at,'item/completed',{...p,item});
    send(at,'turn/status/changed',{...p,status:'completed'});
    send(at,'thread/status/changed',{threadId:'main',status:{type:'idle'}});
  }
  turn(50,'main','completed');
  assert.deepEqual(notices,[[50,'local','main','complete']]);
});

test('invalid or mismatched relationships do not silence a user thread or inspect content',()=>{
  const {send,turn,notices}=session();
  const thread={id:'chat',get turns(){throw Error('no transcript access')}};
  for(const parentThreadId of ['chat',' ',42,'a'.repeat(257)]){
    thread.parentThreadId=parentThreadId;
    send(0,'thread/started',{thread});
  }
  send(0,'thread/started',{threadId:'chat',thread:{id:'other',parentThreadId:'main'}});
  turn(0,'chat','inProgress');
  send(3,'item/completed',{threadId:'main',item:{type:'collabAgentToolCall',
    tool:'spawnAgent',status:'completed',senderThreadId:'other',receiverThreadIds:['chat'],
    get prompt(){throw Error('no tool input access')}}});
  turn(20,'chat','completed');
  assert.deepEqual(notices,[[20,'local','chat','complete']]);
});

test('a running child stays quiet when older thread metadata expires',()=>{
  const {send,turn,notices}=session();
  send(0,'thread/started',{thread:{id:'child',parentThreadId:'main'}});
  turn(0,'child','inProgress');
  for(let i=0;i<300;i++)send(1,'thread/started',{thread:{id:'worker-'+i,parentThreadId:'main'}});
  turn(45,'child','completed');
  assert.deepEqual(notices,[]);
});

function activity(agentThreadId,kind='started',threadId='main'){
  return {threadId,turnId:'t',item:{type:'subAgentActivity',kind,agentThreadId,id:'a',
    get agentPath(){throw Error('agent names are not needed')}}};
}

test('native agent activity identifies children even without a thread start or spawn result',()=>{
  const p=playback();
  p.turn(0,'main','inProgress');
  p.send(1,'item/started',activity('a'));
  p.turn(1,'a','inProgress');
  p.turn(2,'b','inProgress');
  p.send(3,'item/completed',activity('b'));
  p.send(17,'item/completed',{threadId:'main',turnId:'t',item:{type:'agentMessage',phase:'commentary'}});
  p.turn(21,'a','completed');
  p.advance(27);
  assert.deepEqual(p.played,[]);
  p.turn(32,'b','completed');
  p.advance(39);
  assert.deepEqual(p.played,[]);
  p.turn(50,'main','completed');
  assert.deepEqual(p.played,[[50,'complete']]);
});

test('a late native completion withdraws only the matching queued child, preserving approval',()=>{
  const p=playback();
  parallelFinish(p);
  p.send(24,'item/completed',activity('chat','completed'));
  assert.equal(p.timers.size,0);
  p.turn(26,'chat','inProgress','second');
  p.send(27,'item/commandExecution/requestApproval',{threadId:'chat',turnId:'second'},'local',22);
  assert.deepEqual(p.played,[[27,'approval']]);
  p.end();
  p.turn(43,'chat','completed','second');
  p.turn(50,'main','completed');
  assert.deepEqual(p.played,[[27,'approval'],[50,'complete']]);
});

test('messaging a parent, invalid activity and another host cannot silence the user',()=>{
  const {send,turn,notices}=session();
  turn(0,'main','inProgress');
  send(1,'item/completed',activity('main','interacted','child'));
  send(2,'item/completed',activity('main','started','child'),'remote');
  send(3,'item/started',activity('main'));
  send(4,'item/started',activity('main','started',' '));
  send(5,'item/completed',activity('main','failed','child'));
  send(6,'item/started',activity('main','started','child').item);
  turn(20,'main','completed');
  assert.deepEqual(notices,[[20,'local','main','complete']]);
});

test('typed thread replies restore child identity without inspecting transcripts or unrelated results',()=>{
  for(const requestMethod of ['thread/start','thread/read','thread/resume','thread/list']){
    const {state,turn,notices}=session();
    const thread={id:'child',parentThreadId:'main',get turns(){throw Error('no history')}};
    const result=requestMethod==='thread/list'?{data:[thread,{id:'main'}]}:{thread};
    state.receive({type:'mcp-response',hostId:'local',requestMethod,message:{id:1,result}},0);
    turn(1,'main','inProgress');
    turn(2,'child','inProgress');
    turn(21,'child','completed');
    turn(40,'main','completed');
    assert.deepEqual(notices,[[40,'local','main','complete']],requestMethod);
  }
  const {state,turn,notices}=session();
  for(const requestMethod of [undefined,'account/read','thread/fork']){
    state.receive({type:'mcp-response',hostId:'local',requestMethod,get message(){throw Error('unrelated response')}},0);
  }
  const thread={id:'main',parentThreadId:'other'};
  state.receive({type:'mcp-response',hostId:'local',requestMethod:'thread/read',message:{error:{},result:{thread}}},0);
  state.receive({type:'mcp-response',hostId:'local',requestMethod:'thread/list',message:{result:{data:'bad'}}},0);
  turn(1,'main','inProgress');
  turn(21,'main','completed');
  assert.deepEqual(notices,[[21,'local','main','complete']]);
});

// Drive the actual window listener, playback queue and timers without wall time.
function playback(){
  let now=0,nextId=0,active=null;
  const timers=new Map(),listeners=new Map(),played=[];
  const flags={background:true},prefs={enabled:true};
  const window={},location={origin:'https://local.test'};
  function el(tag,parent,cls,textContent){
    const node={children:[],textContent,style:{setProperty(){}},setAttribute(){},remove(){}};
    parent?.children.push(node);
    return node;
  }
  class Audio{
    constructor(kind){this.kind=kind}
    play(){
      active=this;
      if(!flags.loading){played.push([now/1000,this.kind]);this.onplaying()}
    }
    pause(){active=null}
  }
  const {alert}=runInNewContext(source,{
    window,location,performance:{now:()=>now},document:{hasFocus:()=>!flags.background},
    localStorage:{getItem:()=>JSON.stringify(prefs)},
    setTimeout(fn,delay){const id=nextId++;timers.set(id,{at:now+delay,fn});return id},
    clearTimeout(id){timers.delete(id)},
    Audio,Blob,atob,URL:{createObjectURL:blob=>blob.type,revokeObjectURL(){}}
  });
  const player=alert({
    ui:{el,button:(parent,cls,label)=>el('button',parent,cls,label)},
    watch:(_,name,fn)=>listeners.set(name,fn),
    focused:()=>flags.focused,blocked:()=>flags.blocked,hold:()=>flags.hold,
    voices:{complete:[{mime:'complete',data:''}],approval:[{mime:'approval',data:''}]}
  });
  function advance(at){
    const target=at*1000;
    assert.ok(target>=now);
    while(timers.size){
      const [id,timer]=Array.from(timers).sort((a,b)=>a[1].at-b[1].at)[0];
      if(timer.at>target)break;
      timers.delete(id);now=timer.at;timer.fn();
    }
    now=target;
  }
  const events=traffic((at,data)=>{
    advance(at);
    listeners.get('message')({source:window,origin:location.origin,data});
  });
  function settings(patch){
    Object.assign(prefs,patch);
    listeners.get('storage')({key:null});
  }
  return {...events,advance,settings,flags,player,played,timers,end:()=>active.onended()};
}

function parallelFinish(p){
  p.turn(0,'main','inProgress');
  p.turn(1,'chat','inProgress');
  p.turn(20,'chat','completed');
}

function spawn(p,at,status='completed'){
  p.send(at,'item/completed',{threadId:'main',turnId:'t',item:{
    type:'collabAgentToolCall',tool:'spawnAgent',status,senderThreadId:'main',
    receiverThreadIds:['chat'],get prompt(){throw Error('no tool input access')}
  }});
}

test('late thread metadata at one second or spawn alone at two seconds cancels the child sound',()=>{
  for(const withThread of [true,false]){
    const p=playback();
    parallelFinish(p);
    p.turn(20.5,'chat','completed');
    assert.equal(p.timers.size,1);
    if(withThread){
      p.send(21,'thread/started',{thread:{id:'chat',parentThreadId:'main',
        get turns(){throw Error('no transcript access')}}});
      assert.equal(p.timers.size,0);
    }
    spawn(p,22);
    assert.equal(p.timers.size,0);
    p.turn(25,'main','completed');
    p.turn(26,'main','completed');
    assert.deepEqual(p.played,[[25,'complete']]);
  }
});

test('a live parent keeps a child silent until ownership arrives 3.12 seconds after completion',()=>{
  for(const relation of ['parent','source','spawn']){
    const p=playback();
    parallelFinish(p);
    p.turn(20.5,'chat','completed');
    p.advance(22.5);
    p.player.resume();
    assert.deepEqual(p.played,[]);
    assert.equal(p.timers.size,1);
    const request={threadId:'main',turnId:'t'};
    p.send(22.75,'item/commandExecution/requestApproval',request,'local',42);
    p.send(22.8,'item/commandExecution/requestApproval',request,'local',42);
    assert.deepEqual(p.played,[[22.75,'approval']]);
    p.end();
    p.send(23,'serverRequest/resolved',{threadId:'main',requestId:42});
    p.advance(23.12);
    assert.deepEqual(p.played,[[22.75,'approval']]);
    if(relation==='spawn')spawn(p,23.12);
    else{
      const thread={id:'chat',get turns(){throw Error('no transcript access')}};
      if(relation==='parent')thread.parentThreadId='main';
      else thread.source={subAgent:{thread_spawn:{parent_thread_id:'main'}}};
      p.send(23.12,'thread/started',{thread});
    }
    assert.equal(p.timers.size,0);
    p.turn(26,'main','completed');
    p.turn(27,'main','completed');
    assert.deepEqual(p.played,[[22.75,'approval'],[26,'complete']]);
  }
});

test('missing ownership has a bounded wait while the independent peer keeps running',()=>{
  const p=playback();
  parallelFinish(p);
  p.send(23,'thread/started',{thread:{id:'chat',parentThreadId:'main'}},'remote');
  p.turn(23.5,'chat','completed');
  p.player.resume();
  p.advance(24.99);
  assert.deepEqual(p.played,[]);
  p.advance(25);
  assert.deepEqual(p.played,[[25,'complete']]);
  assert.equal(p.timers.size,0);
  p.end();
  p.turn(30,'main','completed');
  assert.deepEqual(p.played,[[25,'complete'],[30,'complete']]);
});

test('only the original overlapping turns can extend confirmation',()=>{
  for(const replacement of [false,true]){
    const p=playback();
    parallelFinish(p);
    p.turn(22.75,'unrelated','inProgress');
    assert.deepEqual(p.played,[]);
    if(replacement)p.turn(23,'main','inProgress','next');
    else p.turn(23,'main','interrupted');
    assert.deepEqual(p.played,[[23,'complete']]);
    assert.equal(p.timers.size,0);
    p.end();
    p.advance(30);
    assert.deepEqual(p.played,[[23,'complete']]);
  }
});

test('a failed spawn releases only its matching sender turn and receiver',()=>{
  const p=playback();
  parallelFinish(p);
  for(const [turnId,receiver] of [['old','chat'],['t','other']]){
    p.send(22,'item/completed',{threadId:'main',turnId,item:{
      type:'collabAgentToolCall',tool:'spawnAgent',status:'failed',
      senderThreadId:'main',receiverThreadIds:[receiver]
    }});
  }
  p.advance(23.12);
  assert.deepEqual(p.played,[]);
  spawn(p,23.12);
  assert.equal(p.timers.size,0);
  p.turn(26,'main','completed');
  assert.deepEqual(p.played,[[26,'complete']]);
});

test('independent parallel chat rings once at the deadline while approvals remain immediate',()=>{
  const p=playback();
  parallelFinish(p);
  p.send(20.25,'thread/started',{thread:{id:'chat',parentThreadId:'main'}},'remote');
  const request={threadId:'main',turnId:'t'};
  p.send(20.5,'item/commandExecution/requestApproval',request,'local',42);
  p.send(20.5,'item/commandExecution/requestApproval',request,'local',42);
  assert.deepEqual(p.played,[[20.5,'approval']]);
  p.end();
  p.send(21,'serverRequest/resolved',{threadId:'main',requestId:42});
  spawn(p,22,'failed');
  p.player.resume();
  assert.deepEqual(p.played,[[20.5,'approval']]);
  p.advance(22.5);
  assert.deepEqual(p.played,[[20.5,'approval'],[22.5,'complete']]);
  p.end();
  p.turn(30,'main','completed');
  assert.deepEqual(p.played,[[20.5,'approval'],[22.5,'complete'],[30,'complete']]);
});

test('a remote peer adds no delay and a late relation cancels only its own held sound',()=>{
  const p=playback();
  p.flags.hold=true;
  p.turn(0,'chat','inProgress');
  p.turn(0,'chat','inProgress','t','remote');
  p.turn(15,'chat','completed');
  p.turn(15,'chat','completed','t','remote');
  assert.equal(p.timers.size,0);
  p.send(16,'thread/started',{thread:{id:'chat',parentThreadId:'main'}});
  p.flags.hold=false;p.player.resume();
  assert.deepEqual(p.played,[[16,'complete']]);
  p.end();
  assert.equal(p.player.playing(),false);
});

test('a ready main turn bypasses confirmation and a queued child can still be cancelled after expiry',()=>{
  const p=playback();
  parallelFinish(p);
  p.turn(21,'main','completed');
  assert.deepEqual(p.played,[[21,'complete']]);
  p.advance(23);
  p.send(23,'item/commandExecution/requestApproval',{threadId:'other',turnId:'t'},'local',1);
  p.send(23,'thread/started',{thread:{id:'chat',source:{subAgent:{thread_spawn:{parent_thread_id:'main'}}}}});
  p.end();
  assert.deepEqual(p.played,[[21,'complete'],[23,'approval']]);
  p.end();
  assert.equal(p.player.playing(),false);
});

test('a late relation stops a loading child voice without cutting off a voice already playing',()=>{
  const p=playback();
  p.flags.loading=true;
  parallelFinish(p);
  p.advance(25);
  assert.equal(p.player.playing(),true);
  assert.deepEqual(p.played,[]);
  p.flags.loading=false;
  p.turn(26,'main','completed');
  spawn(p,27);
  assert.deepEqual(p.played,[[27,'complete']]);
  p.send(28,'thread/started',{thread:{id:'main',parentThreadId:'outer'}});
  assert.equal(p.player.playing(),true);
  p.end();
});

test('confirmation rechecks focus, background, blocking and the original duration against current settings',()=>{
  for(const at of [20,23])for(const change of [
    p=>{p.flags.focused=true},p=>{p.flags.background=false},
    p=>{p.flags.blocked=true},p=>p.settings({threshold:30})
  ]){
    const p=playback();
    parallelFinish(p);
    p.advance(at);
    change(p);
    p.advance(at===20?23:25);
    assert.equal(p.timers.size,0);
    assert.deepEqual(p.played,[]);
  }
  const p=playback();
  p.flags.hold=true;
  parallelFinish(p);
  p.advance(25);
  p.flags.hold=false;p.flags.focused=true;p.player.resume();
  assert.deepEqual(p.played,[]);
});

test('disabling reminders or muting clears confirmations even after re-enabling',()=>{
  for(const at of [20,23])for(const patch of [{enabled:false},{sound:false},{volume:0}]){
    const p=playback();
    parallelFinish(p);
    p.advance(at);
    assert.equal(p.timers.size,1);
    p.settings(patch);
    assert.equal(p.timers.size,0);
    p.settings({enabled:true,sound:true,volume:35});
    p.advance(26);
    assert.deepEqual(p.played,[]);
  }
});

test('pending confirmations respect the queue bound, approval priority and disposal',()=>{
  const p=playback();
  p.turn(0,'main','inProgress');
  for(let i=0;i<9;i++)p.turn(0,'chat-'+i,'inProgress');
  for(let i=0;i<9;i++)p.turn(16,'chat-'+i,'completed');
  assert.equal(p.timers.size,8);
  p.send(17,'item/commandExecution/requestApproval',{threadId:'main',turnId:'t'},'local',1);
  assert.deepEqual(p.played,[[17,'approval']]);
  assert.equal(p.timers.size,7);
  p.player.remove();
  assert.equal(p.timers.size,0);
  assert.equal(p.player.playing(),false);
  p.advance(30);
  p.player.resume();
  assert.deepEqual(p.played,[[17,'approval']]);
});
