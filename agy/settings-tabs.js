export const SETTINGS_TAB_DEFS=Object.freeze([
  {id:'workspace',label:'工作区'},
  {id:'appearance',label:'外观排版'},
  {id:'alerts',label:'提醒开屏'}
].map(Object.freeze));

const ids=SETTINGS_TAB_DEFS.map(tab=>tab.id);
const storageKey='leafvein.agy.settings-tab.v1';
let instance=0;

export function normalizeTabId(id){
  return ids.includes(id)?id:'workspace';
}

export function nextTabId(currentId,key){
  const id=normalizeTabId(currentId),index=ids.indexOf(id);
  switch(key){
    case 'ArrowRight':return ids[(index+1)%ids.length];
    case 'ArrowLeft':return ids[(index+ids.length-1)%ids.length];
    case 'Home':return ids[0];
    case 'End':return ids[ids.length-1];
    default:return id;
  }
}

export function createSettingsTabs({doc,container,initialTab,onChange,storage}){
  const prefix=`lv-agy-settings-${++instance}-`;
  const list=doc.createElement('div');
  list.className='agy-settings-tabs';
  list.setAttribute('role','tablist');
  list.setAttribute('aria-label','设置分组');
  const entries=new Map();
  let disposed=false,unsaved=false;

  function read(fallback){
    // A failed write must not let an older saved tab win on reopen.
    if(!unsaved){
      try{return storage?.getItem(storageKey)??fallback}catch{}
    }
    return fallback;
  }
  let current=normalizeTabId(initialTab===undefined?read('workspace'):initialTab);

  for(const {id,label} of SETTINGS_TAB_DEFS){
    const tab=doc.createElement('button'),panel=doc.createElement('div');
    tab.type='button';
    tab.id=prefix+'tab-'+id;
    tab.textContent=label;
    panel.id=prefix+'panel-'+id;
    panel.className='agy-settings-panel';
    panel.tabIndex=0;
    tab.setAttribute('role','tab');
    tab.setAttribute('aria-controls',panel.id);
    panel.setAttribute('role','tabpanel');
    panel.setAttribute('aria-labelledby',tab.id);
    const click=()=>select(id,{focus:true});
    function keydown(event){
      if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing)return;
      if(!['ArrowRight','ArrowLeft','Home','End'].includes(event.key))return;
      event.preventDefault();
      select(nextTabId(id,event.key),{focus:true});
    }
    tab.addEventListener('click',click);
    tab.addEventListener('keydown',keydown);
    list.appendChild(tab);
    entries.set(id,{tab,panel,click,keydown});
  }

  function render(){
    list.setAttribute('data-active',current);
    for(const [id,{tab,panel}] of entries){
      const active=id===current;
      tab.setAttribute('aria-selected',String(active));
      tab.tabIndex=active?0:-1;
      panel.hidden=!active;
    }
  }
  render();
  container.appendChild(list);
  for(const {panel} of entries.values())container.appendChild(panel);

  function activate(id,focus,reopening){
    const previous=current;
    current=normalizeTabId(id);
    if(current!==previous||reopening){
      render();
      container.scrollTop=0;
    }
    if(focus)entries.get(current).tab.focus({preventScroll:true});
    if(current!==previous){
      if(!reopening){
        try{
          storage?.setItem(storageKey,current);
          unsaved=false;
        }catch{unsaved=true}
      }
      onChange?.(current);
    }
    return current;
  }
  function select(id,{focus=false}={}){
    return disposed?current:activate(id,focus,false);
  }
  function restore(){
    return disposed?current:activate(read(current),true,true);
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    for(const {tab,panel,click,keydown} of entries.values()){
      tab.removeEventListener('click',click);
      tab.removeEventListener('keydown',keydown);
      panel.remove();
    }
    list.remove();
    entries.clear();
  }
  return {panel:id=>entries.get(normalizeTabId(id))?.panel,select,active:()=>current,restore,dispose};
}
