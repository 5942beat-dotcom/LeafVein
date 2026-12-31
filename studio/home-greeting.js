// Local to this Codex profile. Names, custom text and today's phrase never
// enter the shared preference exchange, a transcript or a diagnostic event.
function leafHomeGreeting({ui,panel,watch,closeMenu,blocked,syncSaved}){
  const {root,el,button,icon,trigger}=ui;
  const key='leafvein.greeting.v1';
  const defaults={kind:'random',timed:true,festival:true,solar:true,cycle:0,line:0,custom:'',nickname:''};
  const kinds={random:'随机',preset:'常用句',time:'问好',custom:'自定义',none:'隐藏'};
  const presets=[...leafLines.日常.slice(0,4),'我们要构建什么？'];
  const rules={timed:'按时段',festival:'节日优先',solar:'含节气'};
  const intervals=new Map([[0,'每次新对话'],[15,'停留时每 15 秒'],[30,'停留时每 30 秒'],[60,'停留时每 1 分钟']]);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'grapheme'}):null;
  const count=s=>Array.from(segmenter?segmenter.segment(s):s).length;
  const badText=s=>s.length>1024||/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]/u.test(s);
  const empty=s=>!s.replace(/[\p{White_Space}\p{Cf}]/gu,'');
  function errorFor(data){
    if(data.kind==='custom'){
      if(empty(data.custom))return '写一句话，或选择「隐藏」。';
      if(badText(data.custom)||data.custom.split('\n').length>2)return '欢迎语最多写两行。';
      if(count(data.custom.replace(/\n/g,''))>32)return '欢迎语请缩短到 32 个字以内。';
    }
    if(data.kind==='time'&&(badText(data.nickname)||data.nickname.includes('\n')||count(data.nickname)>12))
      return '称呼请缩短到 12 个字以内。';
    return '';
  }
  function clean(obj){
    const p={...defaults};
    if(!obj||typeof obj!=='object')return p;
    if(typeof obj.kind==='string'&&Object.hasOwn(kinds,obj.kind))p.kind=obj.kind;
    if(Number.isInteger(obj.line)&&obj.line>=0&&obj.line<presets.length)p.line=obj.line;
    if(intervals.has(obj.cycle))p.cycle=obj.cycle;
    for(const name of Object.keys(rules))if(typeof obj[name]==='boolean')p[name]=obj[name];
    for(const [kind,field] of [['custom','custom'],['time','nickname']]){
      if(typeof obj[field]==='string'&&!errorFor({kind,[field]:obj[field]}))p[field]=obj[field];
    }
    return errorFor(p)?{...defaults}:p;
  }
  function read(){
    try{return clean(JSON.parse(localStorage.getItem(key)))}catch{return {...defaults}}
  }
  function words(data,when,drawn){
    if(data.kind==='random')return drawn?.line||'';
    if(data.kind==='preset')return presets[data.line];
    if(data.kind==='custom')return data.custom.trim();
    if(data.kind!=='time')return '';
    const h=when.getHours(),name=data.nickname.trim();
    return (h<5?'夜深了':h<11?'早上好':h<14?'中午好':h<18?'下午好':'晚上好')+(name?'，'+name:'')+'。';
  }
  let saved=read(),stored=true,when=new Date(),deck=leafGreetingDeck(),live=null;
  let home=null,hero=null,mark=null,timer=0,editor=null,disposed=false;
  const settingsButton=button(panel,'greeting','首屏问候','tune',true);
  panel.prepend(settingsButton);
  settingsButton.className='action';
  settingsButton.setAttribute('aria-haspopup','dialog');
  const mode=el('span',settingsButton);
  icon(settingsButton,'next');
  const line=document.createElement('button');
  line.type='button';line.className='lv-home-line';line.dir='auto';
  line.title='修改首屏问候';line.setAttribute('aria-haspopup','dialog');
  const group=()=>leafGreetingCalendar.category(when,saved);
  function draw(){
    when=new Date();
    live=saved.kind==='random'?deck.draw(group()):null;
  }
  function paint(){
    mode.textContent=kinds[saved.kind];
    if(!hero)return;
    const text=words(saved,when,live);
    if(line.textContent!==text)line.textContent=text;
    if(!text)line.remove();
    else if(line.parentNode!==hero)hero.prepend(line);
  }
  function idle(){
    if(!home?.isConnected||!line.isConnected||disposed||document.hidden||!document.hasFocus()||
       reduced.matches||editor?.active()||blocked()||line.matches(':hover,:focus')||
       root.querySelector('dialog[open]')||document.querySelector('dialog[open],[aria-modal=true],[role=menu]')||
       document[Symbol.for('leaf.opening.review.v1')]?.isConnected||
       home.closest('[inert],[hidden],[aria-hidden=true],[data-app-shell-active-page=false]')||
       !line.getClientRects().length)return false;
    const composer=home.querySelector('[data-ds-part="composer"],.composer-surface-chrome,[class*="ComposerLayoutRoot"]');
    if(!composer||composer.matches(':focus-within')||composer.querySelector(
      '[data-testid="attachment-thumbnail"],[data-testid="remove-attachment"],[data-composer-expanded]'))return false;
    for(const input of composer.querySelectorAll('[contenteditable=true],textarea')){
      if(input.matches('textarea')?input.value.length:input.textContent.length||
         input.querySelector('img:not(.ProseMirror-separator),[contenteditable=false]:not(.ProseMirror-widget)'))return false;
    }
    return true;
  }
  function schedule(restart=false){
    const enabled=home&&saved.kind==='random'&&saved.cycle&&!reduced.matches&&!document.hidden&&!disposed;
    if(restart||!enabled){clearTimeout(timer);timer=0}
    if(timer||!enabled)return;
    timer=setTimeout(()=>{
      timer=0;
      if(idle()){draw();paint()}
      schedule();
    },saved.cycle*1000);
  }
  function release(){
    line.remove();
    hero?.removeAttribute('data-lv-greeting');
    mark?.removeAttribute('data-lv-home-icon');
    hero=mark=null;
  }
  // Keep the native project picker and its listeners intact. Only the dedicated
  // Codex home title is eligible, never a thread heading or composer placeholder.
  function mount(main){
    let next=null,title=null,logo=null,kind='';
    if(main&&!disposed&&main.querySelector('[data-feature="game-source"]')){
      for(const area of main.querySelectorAll('[role="main"]')){
        if(area.closest('[hidden],[inert],[data-app-shell-active-page=false],[data-ds-part="thread"],article'))continue;
        const label=area.querySelector('[data-feature="game-source"] > [class~="group/title"]');
        if(!label||label.closest('[hidden],[inert],[data-app-shell-active-page=false],[data-ds-part="thread"],[contenteditable=true],article'))continue;
        const glyph=area.querySelector('[data-testid="home-icon"]');
        if(!glyph&&!label.closest('[class~="group/home-composer-layout"]'))continue;
        next=area;title=label.parentElement;logo=glyph;
        // A project picker can appear inside an existing title. Limit this
        // check to the one home label, even on a cached page.
        kind=label.firstElementChild?'project':'plain';
        break;
      }
    }
    if(next===home&&hero===title&&mark===logo&&(!hero||saved.kind==='none'||line.parentNode===hero)){
      if(hero&&hero.dataset.lvGreeting!==kind)hero.dataset.lvGreeting=kind;
      return;
    }
    release();
    if(next&&home!==next)draw();
    home=next;hero=title;mark=logo;
    if(hero){
      // A cached snapshot may include our old markup but not its listeners.
      if(hero.hasAttribute('data-lv-greeting')){
        for(const stale of hero.querySelectorAll(':scope > button.lv-home-line'))stale.remove();
      }
      hero.dataset.lvGreeting=kind;
      mark?.setAttribute('data-lv-home-icon','');
    }
    paint();schedule(true);
  }
  function launch(direct){
    if(disposed||editor?.active()||ui.dialog.open||blocked(true))return;
    if(!editor)editor=leafGreetingEditor({ui,presets,kinds,rules,intervals,words,errorFor,count,defaults,reduced,
      done:(result,previewDeck,pending)=>{
        if(result){
          saved=clean(result);
          const data=JSON.stringify(saved);
          try{localStorage.setItem(key,data);stored=localStorage.getItem(key)===data}catch{stored=false}
          if(saved.kind==='random'){deck=previewDeck;live=pending}
          else live=null;
          paint();syncSaved();
        }
        schedule(true);
      }});
    closeMenu();
    editor.open(saved,when,deck,live,direct?line:trigger,direct);
  }
  settingsButton.onclick=()=>launch(false);
  line.onclick=ev=>{ev.stopPropagation();launch(true)};
  watch(window,'storage',e=>{
    if(e.key!==key&&e.key!==null)return;
    saved=read();stored=true;
    editor?.cancel(false);draw();paint();syncSaved();schedule(true);
  });
  for(const ev of ['focusin','focusout','input','visibilitychange'])watch(document,ev,()=>{if(saved.cycle)schedule(true)},true);
  watch(reduced,'change',()=>schedule(true));
  paint();
  return {mount,stored:()=>stored,cancel:()=>editor?.cancel(false),
    remove(){disposed=true;editor?.cancel(false);clearTimeout(timer);release();home=null}};
}
