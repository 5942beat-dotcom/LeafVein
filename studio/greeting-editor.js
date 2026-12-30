// Lazily create the editor. A trial uses its own deck, including when a
// holiday is previewed outside its date. Only Apply commits a new selection.
function leafGreetingEditor({ui,presets,kinds,rules,intervals,words,errorFor,count,defaults,reduced,done}){
  const {root,el,button,heading,trigger}=ui;
  const dialog=el('dialog',root,'lv-greeting-editor');
  dialog.id='lv-greeting-editor';dialog.setAttribute('aria-labelledby','lv-greeting-heading');
  const card=el('section',dialog,'lv-greeting-card');
  const head=el('header',card);
  heading(head,'首屏问候','lv-greeting-heading');
  const dismiss=button(head,'close-greeting','关闭 · Esc','close');
  const body=el('div',card,'lv-greeting-body');
  const sample=el('div',body,'lv-word-sample');
  sample.dir='auto';sample.setAttribute('aria-live','polite');
  const modes=el('div',body,'lv-word-modes');
  modes.setAttribute('role','group');modes.setAttribute('aria-label','问候方式');
  const panes={};
  let temp,when,current,returnTo,previewDeck,pending,sampleDeck,trial,composing=false;
  const option=(parent,id,text,act)=>{
    const b=button(parent,'greet-'+id,text);b.onclick=act;return b;
  };
  for(const [id,title] of Object.entries(kinds)){
    option(modes,id,title,()=>{temp.kind=id;render()}).dataset.mode=id;
    panes[id]=el('div',body,'lv-word-pane');
  }
  function select(parent,title,id){
    const row=el('div',parent,'lv-word-row');
    const label=el('label',row,'',title);
    const s=el('select',row);label.htmlFor=s.id='lv-greet-'+id;
    return s;
  }
  const cycle=select(panes.random,'换句时机','cycle');
  for(const [value,label] of intervals)cycle.add(new Option(label,String(value)));
  cycle.onchange=()=>{temp.cycle=Number(cycle.value);render()};
  const source=el('div',panes.random,'lv-word-sources');
  const checks={};
  for(const [key,title] of Object.entries(rules)){
    const label=el('label',source);
    const box=checks[key]=el('input',label);
    box.type='checkbox';box.id='lv-greet-'+key;label.append(title);
    box.onchange=()=>{temp[key]=box.checked;reselect()};
  }
  const note=el('p',panes.random);
  const browse=select(panes.random,'试读','group');
  browse.add(new Option('当前',''));
  for(const [label,list] of leafGreetingCalendar.groups){
    const part=el('optgroup',browse);part.label=label;
    for(const name of list)part.append(new Option(name,name));
  }
  browse.onchange=()=>{trial=browse.value?sampleDeck.draw(browse.value):null;render()};
  option(browse.parentElement,'shuffle','换一句',()=>{
    if(browse.value)trial=sampleDeck.draw(browse.value);
    else pending=previewDeck.draw(pending.group);
    render();
  });
  option(browse.parentElement,'pin','固定这句',()=>{
    temp.custom=(trial||pending).line;custom.value=temp.custom;temp.kind='custom';render();custom.focus();
  });
  const lines=presets.map((s,i)=>option(panes.preset,'line-'+i,s,()=>{temp.line=i;render()}));
  function field(kind,id,title,info){
    const parent=panes[kind],label=el('label',parent,'lv-word-label',title);
    const counter=el('span',label);
    const input=el(kind==='custom'?'textarea':'input',parent);
    label.htmlFor=input.id='lv-greet-'+id+'-text';
    input.autocomplete='off';input.spellcheck=false;input.dir='auto';input.maxLength=1024;
    if(kind==='custom')input.rows=2;
    const help=el('p',parent,'',info);help.id=input.id+'-help';
    input.setAttribute('aria-describedby',help.id);
    input.oninput=()=>{temp[id]=input.value;render()};
    return [input,counter];
  }
  const [name,nickCount]=field('time','nickname','怎么称呼你','按本地时段简单问好，称呼可以留空。');
  const [custom,lineCount]=field('custom','custom','欢迎语','最多 32 个字，可以分两行。');
  el('p',panes.none,'','只隐藏问候文字。可以从右下角双环的「首屏问候」改回来。');
  const error=el('div',body,'lv-word-error');error.setAttribute('role','status');
  const foot=el('footer',card);
  option(foot,'default','恢复默认',()=>load(defaults));
  const cancel=option(foot,'cancel','取消',()=>exit(false));
  const apply=option(foot,'apply','应用',()=>exit(true));
  function render(){
    for(const b of modes.children)b.setAttribute('aria-pressed',String(b.dataset.mode===temp.kind));
    for(const [k,p] of Object.entries(panes))p.hidden=k!==temp.kind;
    if(temp.kind==='random'){
      for(const k of Object.keys(checks))checks[k].checked=temp[k];
      cycle.value=String(temp.cycle);
      browse.options[0].textContent='当前 · '+pending.group;
      const priority=[temp.festival&&'节日',temp.solar&&'节气'].filter(Boolean);
      note.textContent=trial?'试读不改变首屏。点「固定这句」可以保留。':
        temp.cycle?(reduced.matches?'已减少动效，仅新对话随机换句。':'仅在首屏空闲时换句。输入、留有草稿或离开时暂停。'):
        (priority.length?'优先选'+priority.join('，其次是')+'。':'')+(temp.timed?'平时按本地时段随机。':'平时从日常问候里随机。');
    }
    if(temp.kind==='preset')lines.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===temp.line)));
    lineCount.textContent=count(temp.custom.replace(/\n/g,''))+' / 32';
    nickCount.textContent=count(temp.nickname)+' / 12';
    error.textContent=errorFor(temp);error.hidden=!error.textContent;
    apply.disabled=!error.hidden||composing;
    sample.textContent=words(temp,when,trial||pending)||(temp.kind==='none'?'不显示问候':'');
    sample.dataset.empty=String(temp.kind==='none');
  }
  function reselect(){
    const next=leafGreetingCalendar.category(new Date(),temp);
    if(pending?.group!==next){
      previewDeck=current.deck.copy();
      pending=next===current.live?.group?current.live:previewDeck.draw(next);
    }
    trial=null;browse.value='';render();
  }
  function load(data){
    temp={...data};name.value=temp.nickname;custom.value=temp.custom;
    composing=false;pending=null;sampleDeck=leafGreetingDeck();
    reselect();
  }
  function open(saved,time,deck,live,origin,direct){
    current={deck,live};returnTo=origin;when=time;
    load(saved);
    if(direct){
      temp.custom=words(saved,time,live);temp.kind='custom';custom.value=temp.custom;render();
    }
    dialog.showModal();body.scrollTop=0;
    (direct?custom:modes.querySelector('[aria-pressed=true]')).focus({preventScroll:true});
    if(direct)custom.select();
  }
  function exit(accept,focus=true){
    if(!dialog.open||accept&&(composing||errorFor(temp)))return;
    dialog.close();
    name.value=custom.value=sample.textContent='';
    done(accept?temp:null,previewDeck,pending);
    current=temp=trial=previewDeck=pending=sampleDeck=null;
    if(focus)(returnTo.isConnected?returnTo:trigger).focus({preventScroll:true});
    returnTo=null;
  }
  dialog.oncompositionstart=()=>{composing=true;apply.disabled=true};
  dialog.oncompositionend=()=>{composing=false;if(temp)render()};
  dismiss.onclick=cancel.onclick;
  dialog.oncancel=event=>{event.preventDefault();if(!composing)exit(false)};
  let outside=false;
  dialog.onpointerdown=event=>{outside=event.target===dialog};
  dialog.onclick=event=>{if(outside&&event.target===dialog)exit(false);outside=false};
  return {open,active:()=>dialog.open,cancel:focus=>exit(false,focus)};
}
