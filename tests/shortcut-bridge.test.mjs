import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {shortcutRequest} from '../engine/scripts/shortcuts.mjs';

function fixture(){
  const reports=[];
  const page={
    window:{__CODEX_DREAM_SKIN_STATE__:{opening:{
      takeShortcut(){const v=page.pending;page.pending=false;return v},
      shortcutDone(result){reports.push(result)}
    }}},
    location:{protocol:'app:'},navigator:{userActivation:{isActive:true}},
    document:{hidden:false,hasFocus:()=>page.focused},focused:true,pending:true
  };
  page.window.top=page.window;
  const session={evaluate:async expr=>runInNewContext(expr,page)};
  return {session,page,reports};
}

test('a visible, activated top window has to present a one-use request',async()=>{
  for(const block of [
    f=>f.session.closed=true,f=>f.page.focused=false,f=>f.page.document.hidden=true,
    f=>f.page.location.protocol='https:',f=>f.page.window.top={},
    f=>f.page.navigator.userActivation.isActive=false,
    f=>f.page.pending=false,f=>f.page.pending={path:'other.lnk',action:'replace'}
  ]){
    const f=fixture();block(f);
    let opened=0;
    await shortcutRequest(f.session,'fixed',()=>{opened++})();
    assert.equal(opened,0);
  }
});
test('the renderer cannot pass arguments, open a second chooser or replay a click',async()=>{
  const f=fixture(),args=[];
  let finish;
  const ask=shortcutRequest(f.session,'fixed',async(root,opened)=>{
    args.push(root);opened();await new Promise(r=>finish=r);
  });
  const first=ask('arbitrary.lnk');
  await new Promise(r=>setImmediate(r));
  await ask();
  assert.deepEqual(f.reports,['open']);
  const g=fixture();
  await shortcutRequest(g.session,'fixed',()=>args.push('other'))();
  assert.deepEqual(g.reports,[false]);
  finish();await first;await ask();
  assert.deepEqual(args,['fixed']);
  assert.deepEqual(f.reports,['open',true]);
});
test('a failed dialog releases the guard for the next user gesture',async()=>{
  const {session,page,reports}=fixture();
  await shortcutRequest(session,'fixed',()=>{throw Error('missing')})();
  page.pending=true;
  await shortcutRequest(session,'fixed',async(root,opened)=>opened())();
  assert.deepEqual(reports,[false,'open',true]);
});
