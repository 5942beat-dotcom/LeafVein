function leafThemeSlotsUI({ui,body,watch,syncSaved,summary}){
  const {el,button}=ui;
  const key='leafvein.theme-slot.v1';
  const data=summary??(typeof leafThemeSlots!=='undefined'?leafThemeSlots:null);
  // Match theme-slots.mjs: a malformed or ambiguous list falls back as a unit.
  function slotIds(slots){
    if(!Array.isArray(slots)||slots[0]?.id!=='default')return [];
    const reserved=/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?: *\.|$)/i;
    const seen=new Set(),ids=[];
    for(const slot of slots){
      const id=slot?.id;
      if(typeof id!=='string'||id.length>64||!/^[\p{L}\p{N}_-][\p{L}\p{N}\p{M}_. -]*$/u.test(id)||
         id.includes('..')||/[. ]$/.test(id)||reserved.test(id)||seen.has(id.toLowerCase()))return [];
      seen.add(id.toLowerCase());ids.push(id);
    }
    return ids;
  }
  const ids=slotIds(data?.slots);
  if(ids.length<=1){
    const row=el('div',body,'row','主题槽位');
    el('span',row,'frame-hint','默认双壁纸 · themes/slots 可扩展');
    return {stored:()=>true,activeId:()=>'default',sync(){}};
  }

  const fallback=ids.includes(data.activeId)?data.activeId:'default';
  let activeId=fallback,stored=true;
  el('div',body,'caption','主题槽位');
  const group=el('div',body,'tabs');
  group.setAttribute('role','group');group.setAttribute('aria-label','主题槽位');
  if(group.style)group.style.flexWrap='wrap';
  const choices=ids.map((id,index)=>{
    const choice=button(group,'theme-slot-'+index,id==='default'?'默认':id);
    choice.onclick=()=>{
      activeId=id;
      try{localStorage.setItem(key,id);stored=localStorage.getItem(key)===id}
      catch{stored=false}
      sync();syncSaved?.();
    };
    return {id,choice};
  });
  el('div',body,'frame-hint','重启或重新应用后切换壁纸');
  function sync(){
    for(const {id,choice} of choices)choice.setAttribute('aria-pressed',String(id===activeId));
  }
  function load(event){
    try{
      if(event?.storageArea&&event.storageArea!==localStorage)return;
      const saved=localStorage.getItem(key);
      activeId=ids.includes(saved)?saved:fallback;
      stored=true;
    }catch{stored=false}
    sync();
    if(event)syncSaved?.();
  }
  watch?.(window,'storage',e=>{
    if(e.key===key||e.key===null)load(e);
  });
  load();
  return {stored:()=>stored,activeId:()=>activeId,sync};
}
