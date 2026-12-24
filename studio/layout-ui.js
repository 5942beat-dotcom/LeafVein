// Centre-out paths from RhineLabUI assets/marks.js (MIT, see legal/rhinelab-ui.txt).
// A shared outline keeps the small settings badge and the reveal in register.
function rhineLoops(){
  return [
    'M158 77C127 48 103 15 70 15C37 15 15 39 15 70S38 128 70 128C103 128 127 96 176 52',
    'M153 73C182 99 208 128 240 128C273 128 295 105 295 73S273 15 240 15C221 15 207 23 192 38'
  ];
}

// Controls stay in a separate tree so host CSS, menu shortcuts and focus traps
// never see a new app composer, menu or message.
function leafLayoutUI(host,css,desktop=true){
  const root=host.attachShadow({mode:'open'});
  if(typeof CSSStyleSheet==='function' && 'adoptedStyleSheets' in root){
    const sheet=new CSSStyleSheet();sheet.replaceSync(css);root.adoptedStyleSheets=[sheet];
  }else{
    const style=document.createElement('style');style.textContent=css;root.append(style);
  }
  const icons={
    locate:'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    tune:'M3 6h7m4 0h7M3 12h2m4 0h12M3 18h12m4 0h2 M14 6a2 2 0 1 0-4 0 2 2 0 1 0 4 0M9 12a2 2 0 1 0-4 0 2 2 0 1 0 4 0M19 18a2 2 0 1 0-4 0 2 2 0 1 0 4 0',
    switch:'M3 6h10m-3-3 3 3-3 3M21 18H11m3-3-3 3 3 3M3 12h4m10 0h4',
    play:'M7 4.5v15l12-7.5z',
    next:'m9 5 7 7-7 7',
    shortcut:'M13 4h7v7m0-7L10 14m0-9H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
    ripple:'M4 13c-3 1.5-2 5 8 5s11-3.5 8-5M8 12c-3 1.6 0 3 4 3s7-1.4 4-3M12 3c-.8 1.3-2.3 3.1-2.3 4.6a2.3 2.3 0 0 0 4.6 0C14.3 6.1 12.8 4.3 12 3Z',
    speaker:'M3 9h4l5-4v14l-5-4H3ZM16 9a4 4 0 0 1 0 6m2.5-9a8 8 0 0 1 0 12',
    silent:'M3 9h4l5-4v14l-5-4H3Zm13 1 5 5m0-5-5 5',
    focus:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
    undo:'M4 10h10a6 6 0 0 1 0 12H9M8 5l-5 5 5 5',
    redo:'M20 10H10a6 6 0 0 0 0 12h5M16 5l5 5-5 5',
    portrait:'M9 3H4v5m11-5h5v5M4 16v5h5m6 0h5v-5M8 17c1-4 7-4 8 0m-1-8a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    logo:'M11.9 12.1c-3-3-4.3-5-6.1-5a4.9 4.9 0 0 0 0 9.8c1.8 0 3.1-1.8 6.1-4.8 3.2-3.2 4.4-5 6.3-5a4.9 4.9 0 0 1 0 9.8c-1.9 0-3.1-1.8-6.3-4.8Z',
    meter:'M5 19v-5m7 5V5m7 14V9',
    speed:'M2 13h4l3-8 5 14 3-9 2 3h3',
    close:'M5.5 5.5l13 13m-13 0 13-13',
    show:'M2 12Q5.5 5 12 5t10 7q-3.5 7-10 7T2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    hide:'m3 3 18 18M5.8 6.8Q3.4 8.3 2 12q3.5 7 10 7c1.6 0 3-.3 4.2-.9M10 5.1C15.8 4 20 8 22 12q-.9 2-2.5 3.5M9 9a4 4 0 0 0 6 6',
    pair:'M14 10a4.5 4.5 0 0 0-6.4.1L4 13.7a4.6 4.6 0 0 0 6.5 6.5l2.3-2.3M10 14a4.5 4.5 0 0 0 6.4-.1l3.6-3.6a4.6 4.6 0 0 0-6.5-6.5l-2.3 2.3',
    protect:'M4 5 12 2l8 3v5c0 6-3 9-8 12-5-3-8-6-8-12ZM8 12l3 3 5-6',
    info:'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M12 11v5m0-9v.5',
    reset:'M3 11A9 9 0 1 1 5 18M3 4v7h7'
  };
  function el(tag,parent,cls='',text=''){
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text)n.textContent=text;
    parent.append(n);return n;
  }
  function icon(parent,k){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path=document.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('aria-hidden','true');
    if(k==='rhine'){
      svg.setAttribute('viewBox','-2 -2 314 147');svg.setAttribute('class','rhine');
      path.setAttribute('d',rhineLoops().join(' '));path.setAttribute('stroke-width','26');
      const signs=document.createElementNS(svg.namespaceURI,'path');
      signs.setAttribute('d','M45 71H95M70 46V96M216 71H265');
      signs.setAttribute('stroke-width','16');
      svg.append(path,signs);
    }else{
      svg.setAttribute('viewBox','0 0 24 24');path.setAttribute('d',icons[k]);svg.append(path);
    }
    parent.append(svg);return path;
  }
  function heading(head,name,id){
    const title=el('div',head,'title');
    icon(el('span',title,'mark'),'rhine');
    const copy=el('div',title,'name');
    el('div',copy,'',name).id=id;
    el('span',copy,'code','RHINE LAB  /  ECO').setAttribute('aria-hidden','true');
    return title;
  }
  function button(parent,id,title,symbol='',show=false){
    const b=el('button',parent,symbol&&!show?'ico':'');b.id='lv-'+id;b.type='button';
    b.setAttribute('aria-label',title);
    if(symbol)icon(b,symbol);
    if(!symbol||show)b.append(title);else b.title=title;
    return b;
  }
  const trigger=button(root,'trigger','叶脉设置','rhine');trigger.className='trigger';
  trigger.setAttribute('aria-expanded','false');
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.removeAttribute('title');el('span',trigger,'','叶脉设置');
  const dialog=el('dialog',root);
  dialog.setAttribute('aria-labelledby','title');
  const guide=[el('div',dialog,'guide'),el('div',dialog,'guide')];
  const titles={portrait:'档案',logo:'标志',meter:desktop?'数据':'额度'};
  const frames={},tabs={};
  for(const [k,title] of Object.entries(titles)){
    const n=frames[k]=el('div',dialog,'target');n.dataset.key=k;
    n.tabIndex=0;n.setAttribute('role','button');n.setAttribute('aria-label','移动'+title+'，方向键微调，按住 Shift 每次移动 10 像素');
    const label=el('div',n,'title',title);el('span',label);
    for(let i=0;i<4;i++)el('div',n,'handle').dataset.i=i;
  }
  const panel=el('div',dialog,'panel');
  const header=el('header',panel);
  heading(header,'窗口布局','title').title='拖动标题可移动面板';
  button(header,'undo','撤销 · Ctrl + Z','undo');
  button(header,'redo','重做 · Ctrl + Shift + Z','redo');
  el('span',header,'sep');
  button(header,'close','取消调整 · Esc','close');
  const content=el('div',panel,'content');
  const bar=el('div',content,'tabbar');
  const group=el('div',bar,'tabs');
  group.setAttribute('role','group');group.setAttribute('aria-label','选择图层');
  for(const [k,t] of Object.entries(titles))tabs[k]=button(group,'tab-'+k,t,k,true);
  const visible=button(bar,'visible','显示图层','show');
  const field=el('fieldset',content);field.setAttribute('aria-label','当前图层');
  const cap=el('div',field,'caption','位置偏移');
  button(cap,'center','位置归零');
  const xy=el('div',field,'xy');
  const numbers={},sliders={};
  function unit(parent,key,label,axis=''){
    const box=el('label',parent,'unit');
    if(axis)el('span',box,'axis',axis);
    const input=numbers[key]=el('input',box);
    input.id='lv-'+key;input.type='number';input.step='1';input.autocomplete='off';
    input.setAttribute('aria-label',label);input.dataset.prop=key;
    el('span',box,'suffix',axis?'px':'%');
  }
  unit(xy,'x','水平偏移','X');unit(xy,'y','垂直偏移','Y');
  for(const [k,t] of [['size','大小'],['opacity','不透明度']]){
    const row=el('div',field,'row');
    const label=el('label',row,'',t);
    const slider=sliders[k]=el('input',row);slider.type='range';slider.id='lv-'+k+'-slider';
    slider.dataset.prop=k;slider.step='1';label.htmlFor=slider.id;
    unit(row,k,t+'百分比');
  }
  el('hr',content);
  for(const [k,t] of [['pair',desktop?'标志与数据一起移动':'标志与额度一起移动'],['protect','保护正文区域']]){
    const row=el('label',content,'switch');icon(row,k);row.append(t);
    const check=el('input',row);check.type='checkbox';check.id='lv-'+k;check.setAttribute('role','switch');
  }
  const hint=el('div',content,'hint');hint.setAttribute('role','status');icon(hint,'info');
  const help=el('span',hint);
  const footer=el('footer',panel);
  button(footer,'reset','恢复默认','reset',true);
  button(footer,'cancel','取消');button(footer,'save','保存布局');
  const get=id=>root.getElementById('lv-'+id);
  function eye(show){
    visible.querySelector('path').setAttribute('d',icons[show?'show':'hide']);
    visible.setAttribute('aria-pressed',String(show));
    visible.title=show?'隐藏这一层':'显示这一层';
  }
  return {root,get,trigger,panel,header,field,numbers,sliders,hint,help,frames,tabs,guide,dialog,eye,el,icon,button,icons,heading};
}
