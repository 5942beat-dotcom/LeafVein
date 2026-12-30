import {workspace} from './desktop-actions.mjs';
import {desktopPipe} from './desktop-pipe.mjs';
import {planPreferences} from './preferences.mjs';
import {openingExpression} from './preference-transfer.mjs';

const view='window.__CODEX_DREAM_SKIN_STATE__?.opening';
const scopes=['workspace','isolated'];
const modes=['off','trace','short','full'];
const accepted=new Set(['applied','already','declined','unsupported','deferred','failed']);
const idText=id=>typeof id==='string'&&/^[0-9a-f]{32}$/.test(id);

function validated(raw,host,scope,edition){
  const req=JSON.parse(raw);
  if(req?.kind!=='copy'||planPreferences(req,{host,scope,edition:edition??req.target?.edition},{},null,true).status!=='ready')
    throw Error('Unexpected preference message');
  return req;
}

// Each active renderer gets its own pending approval. The core holds the
// per-destination lock only for the final profile write and its receipt.
export function openingExchange(session,root,scope,pipe=desktopPipe){
  if(!scopes.includes(scope))throw Error('Unsupported workspace');
  let pending=null,working=false,generation=0;
  const current=()=>!session.closed;
  session.on?.('Page.frameNavigated',event=>{
    if(!event.frame?.parentId){generation++;pending=null}
  });
  const call=(name,...args)=>{
    if(!current())return;
    const values=args.map(x=>JSON.stringify(x)).join(',');
    return session.evaluate('('+workspace+')?'+view+'?.'+name+'?.('+values+'):null');
  };
  async function preview(){
    if(!current()||await call('canReview')!==true)return 'busy';
    const epoch=generation;
    const raw=await pipe(root,scope,'pending');
    if(raw==='none')return 'none';
    const req=validated(raw,'codex',scope);
    if(epoch!==generation||!current())return 'busy';
    const result=await session.evaluate(openingExpression(req,scope));
    if(epoch!==generation||!current())return 'busy';
    if(result?.status==='already'){
      // The host saved its receipt but the helper may have lost the final
      // response. Recheck inside Apply without asking for fresh consent.
      const reply=await pipe(root,scope,'apply '+JSON.stringify(req),async()=>{
        if(!current())return 'deferred';
        const again=await session.evaluate(openingExpression(req,scope));
        return again?.status==='already'?'already':'deferred';
      });
      return ['already','applied'].includes(reply)?'none':'busy';
    }
    if(result?.status!=='preview'||result.id!==req.id||!modes.includes(result.before)||
       result.after!==req.changes.mode||!(result.previous===null||idText(result.previous)))
      return result?.status==='deferred'?'busy':'failed';
    const before=result.before,after=result.after,previous=result.previous;
    // Discard any renderer-supplied fields not in the preview contract.
    const local={req,before,after,previous};
    pending=local;
    const shown=await call('reviewCopy',req.id,before,after,scope,req.target.edition);
    if(!current()||shown!==true){
      if(pending===local)pending=null;
      return 'busy';
    }
    return 'review';
  }

  async function decide(){
    const item=pending;
    if(!item)return;
    const {req,before,after,previous}=item;
    const confirmed=await call('copyDecision',req.id);
    if(typeof confirmed!=='boolean'||!current()||item!==pending)return;
    let verdict='failed';
    try{
      const approval={id:req.id,before,after,previous,confirmed};
      const result=await pipe(root,scope,'apply '+JSON.stringify(req),async()=>{
        if(!current()||item!==pending)return 'deferred';
        const reply=await session.evaluate(openingExpression(req,scope,approval,true));
        const status=reply?.status;
        if(status==='already'||status==='deferred'||status==='failed'||status==='unsupported')return status;
        return status===(confirmed?'applied':'declined')?status:'failed';
      });
      if(accepted.has(result))verdict=result;
    }finally{
      if(pending===item)pending=null;
      await call('reviewDone',req.id,verdict);
    }
  }

  async function operate(action){
    if(!current()||working)return 'busy';
    working=true;
    try{
      if(action==='auto')return await preview();
      if(action==='copy-decision')return await decide();
    }catch{return 'failed'}
    finally{working=false}
  }
  return operate;
}
