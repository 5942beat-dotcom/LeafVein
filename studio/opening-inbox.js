// This object lives with one settings panel. A trusted click consents to a
// particular preview. Dispose it on navigation, pause or theme replacement.
function leafOpeningInbox({ui,menu,copy,ready,stopLanding}){
  let hide=null,pending=null,requestId='',disposed=false;
  function usable(){
    return !disposed && !document.hidden && document.hasFocus() && !menu.open &&
      !ui.dialog.open && ui.root.host.isConnected && ready();
  }
  function settle(status){
    const item=pending;
    pending=null;
    if(item){clearTimeout(item.timer);item.resolve(status)}
  }
  function begin(id,before,after,scope,edition){
    if(hide||pending||!usable()||copy.editing()||!/^[a-f0-9]{32}$/.test(id)||
       !!leafStartupOptions().languages!==(edition==='voice')||
       !['workspace','isolated'].includes(scope)||document.querySelector('dialog:modal'))return false;
    const label=scope==='workspace'?'原版工作区':'独立窗口';
    const variant=edition==='voice'?'三语版':'纯音效版';
    stopLanding();
    try{
      hide=leafOpeningReview(ui.root,{
        sourceName:'晨露',targetName:'叶脉 · '+label+' · '+variant,before,after,
        dark:ui.root.host.hasAttribute('data-dark'),
        submit(accepted){
          if(!usable()||pending||!navigator.userActivation?.isActive||typeof accepted!=='boolean')return 'deferred';
          return new Promise(resolve=>{
            pending={resolve,accepted,until:performance.now()+2800,claimed:false,
              timer:setTimeout(()=>settle('failed'),6400)};
            try{window.__leafVeinOpeningReady('copy-decision')}catch{settle('failed')}
          });
        },
        onClose(){
          hide=null;requestId='';
          settle('deferred');
        }
      });
      requestId=id;
      return true;
    }catch{return false}
  }
  function valid(id){
    return usable() && hide && requestId===id && pending && performance.now()<=pending.until;
  }
  function decision(id){
    if(!valid(id)||pending.claimed||!navigator.userActivation?.isActive)return null;
    pending.claimed=true;
    return pending.accepted;
  }
  function takeDecision(id,answer){
    if(!valid(id)||!pending.claimed||pending.used||pending.accepted!==answer)return false;
    pending.used=true;
    return true;
  }
  function done(id,status){
    if(!disposed && requestId===id && pending?.claimed)settle(status);
  }
  return {
    api:{...copy.api,reviewCopy:begin,
      copyDecision:decision,takeDecision,reviewDone:done,startup:leafStartupOptions,
      canReview:()=>usable()&&!hide&&!copy.editing()&&!document.querySelector('dialog:modal')},
    remove(){disposed=true;copy.remove();hide?.();settle('deferred')}
  };
}
