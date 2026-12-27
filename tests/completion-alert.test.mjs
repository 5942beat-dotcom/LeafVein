import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const file=new URL('../editions/Trilingual/studio/completion-alert.js',import.meta.url);
const {machine}=runInNewContext(readFileSync(file,'utf8')+'\n__leafVeinCompletionAlert');

function session(){
  const cancelled=[],notices=[];
  const state=machine(notice=>cancelled.push(notice));
  function send(at,method,params,hostId='local',requestId){
    const msg=requestId==null?{type:'mcp-notification',hostId,method,params}:
      {type:'mcp-request',hostId,request:{method,params,id:requestId}};
    const notice=state.receive(msg,at*1000,{enabled:true,threshold:15},{background:true});
    if(notice)notices.push([at,hostId,params.threadId,notice.kind]);
    return notice;
  }
  function turn(at,threadId,status,turnId='t',host){
    send(at,status==='inProgress'?'turn/started':'turn/completed',{threadId,turn:{id:turnId,status}},host);
  }
  return {send,turn,notices,cancelled,state};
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
