const icons={
 folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM4 10h16',
 download:'M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5',
 save:'M4 3H16L21 8V20H3V3ZM8 3v6h7V3m-8 17v-6h10v6',
 upload:'M4 16v4h16v-4M12 15V3M7 8l5-5 5 5',
 desktop:'M3 4h18v13H3ZM12 17v4m-5 0h10',
 image:'M3 3h18v18H3ZM3 17l5-6 4 4 3-3 6 6M16 8a1.3 1.3 0 1 0 0-.1',
 focus:'M3 9V3h6M15 3h6v6m0 6v6h-6M9 21H3v-6M8 12a4 4 0 1 1 0 .1',
 play:'M6 4 20 12 6 20Z',expand:'M3 9V3h6M15 3h6v6m0 6v6h-6M9 21H3v-6',
 restore:'M4 10a8 8 0 1 1 1 6M4 4v6h6',
 sun:'M12 2v2m0 16v2m10-10h-2M4 12H2m3-7 1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19M8 12a4 4 0 1 0 0-.1',
 moon:'M20 15a9 9 0 0 1-11-11A9 9 0 1 0 20 15Z',
 info:'M2.5 12a9.5 9.5 0 1 0 0-.1M12 11v5m0-9v.2',new:'M10 4H4v16h16v-7M9 15l1-4 9-9 3 3-9 9Z',
 settings:'M4 8h8m5 0h3M4 16h3m5 0h8M12 8a2.5 2.5 0 1 1 0 .1M7 16a2.5 2.5 0 1 1 0 .1',
 spark:'M4 20C1 9 7 4 20 3 22 16 16 22 4 20ZM4 20 15 9M10 14V9M10 14h5',
 copy:'M9 9h12v12H9ZM5 16H3V3h13v2',x:'M5 5 19 19M19 5 5 19',
 box:'M3 7 12 2l9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10'
};
const icon=name=>'<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><path d="'+icons[name]+'"/></svg>';
document.querySelector('.brand path').setAttribute('d',rhineLoops().join(' '));
$('dialogMark').prepend(document.querySelector('.brand svg').cloneNode(true));
document.querySelectorAll('[data-icon]').forEach(e=>e.insertAdjacentHTML('afterbegin',icon(e.dataset.icon)));
const defaultFor=source=>({source,tone:'light',opacity:source==='print'?100:source==='custom'?42:84,
  zoom:100,x:0,y:0,color:65,dots:true,meter:true,title:({print:'MUELSYSE',ginkgo:'GINKGO',custom:'ARCHIVE'})[source]});
let state=defaultFor(data.plate?'print':'ginkgo'),reference=null,nightPlate=null,portrait=null,view='app',playback=null,previewURL='',notice=0,paintId=0,requestId=0;
const panel=rhineUsagePanel(true);
panel.mount();
const windowLayout=leafWindowLayout({
  studio:true,css:data.layoutCss,
  beforeOpen:()=>{playback?.finish();selectView('app')},
  onSave:()=>message('已应用到预览。保存工程或导出 PNG 可带走布局。')
});
windowLayout.mount();
$('layout').onclick=windowLayout.open;
panel.paint({status:'ready',at:Date.now(),five:{remaining:72,reset:null},week:{remaining:36,reset:null}});
const resetLabels=['14:30 重置','周日 11:30 重置'];
document.querySelectorAll('.rl09-reset').forEach((e,i)=>e.textContent=resetLabels[i]);
function message(s){
  clearTimeout(notice);$('toast').textContent=s;$('toast').hidden=false;
  notice=setTimeout(()=>$('toast').hidden=true,3800);
}
const report=e=>message(e?.message||'操作未完成，请再试一次。');
const studioDialog=$('dialog');
function showDialog(title,body,confirmSave){
  if(studioDialog.open)return false;
  studioDialog.dataset.tone=state.tone;
  $('dialogTitle').textContent=title;
  $('dialogBody').innerHTML=body;
  $('saveActions').hidden=!confirmSave;
  $('cancelSave').autofocus=!!confirmSave;
  $('saveOriginal').onclick=confirmSave?()=>{
    studioDialog.close();
    confirmSave();
  }:null;
  if(confirmSave)studioDialog.setAttribute('aria-describedby','dialogBody');
  else studioDialog.removeAttribute('aria-describedby');
  studioDialog.showModal();
  studioDialog.querySelector('.dialogPage').scrollTop=0;
  return true;
}
$('cancelSave').onclick=$('close').onclick=()=>studioDialog.close();
studioDialog.onclose=()=>{if(!studioDialog.open)$('saveOriginal').onclick=null};
studioDialog.onclick=e=>{
  if(e.target!==studioDialog)return;
  const r=studioDialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)studioDialog.close();
};
function resize(){
  const place=$('drop'),p=$('projection'),device=$('device');
  const [x,y,w,h]=view==='portrait'?[1496,83,424,960]:[0,0,1920,1080];
  const k=Math.min(place.clientWidth/w,place.clientHeight/h);
  device.style.width=w*k+'px';device.style.height=h*k+'px';
  p.style.transform='scale('+k+') translate('+(-x)+'px,'+(-y)+'px)';
  windowLayout.refresh();
}
new ResizeObserver(resize).observe($('drop'));
function selectView(next){
  view=next;$('drop').dataset.view=view;
  document.querySelectorAll('#views [data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===view));
  $('size').textContent=({app:'1920 × 1080',paper:'3840 × 2160',portrait:'424 × 960'})[view];
  $('info').textContent=({app:state.meter?'窗口示意 · 额度为示例':'窗口示意',paper:'壁纸不含操作界面和额度',portrait:'右栏细节'})[view];resize();
}
function present(replay=false){
  cancelAnimationFrame(paintId);
  playback?.finish();
  const tone=state.tone;
  drawPrint(art,state,portrait,tone==='dark'?nightPlate:reference);
  document.querySelector('.rl09-usage').hidden=!state.meter;
  const pass=++requestId;
  // The full-size print stays on the export canvas. The stage uses a smaller
  // disposable image, independent of any user file URL.
  const t=makeCanvas(1920,1080);t.getContext('2d').drawImage(art,0,0,t.width,t.height);
  t.toBlob(async b=>{
    if(!b||pass!==requestId)return;
    const url=URL.createObjectURL(b);
    try{
      await makeImage(url);
      if(pass!==requestId){URL.revokeObjectURL(url);return}
      if(previewURL)URL.revokeObjectURL(previewURL);
      previewURL=url;$('projection').dataset.tone=tone;
      $('projection').style.setProperty('--dream-skin-art','url("'+url+'")');
      windowLayout.refresh();
      window.ready=true;if(replay&&!matchMedia('(prefers-reduced-motion:reduce)').matches)start();
    }catch(e){URL.revokeObjectURL(url);report(e)}
  });
}
function repaint(){
  playback?.finish();cancelAnimationFrame(paintId);paintId=requestAnimationFrame(()=>present());
}
function start(){
  if(!previewURL)return;
  selectView('app');playback?.finish();
  if(matchMedia('(prefers-reduced-motion:reduce)').matches){message('系统开启了减少动态效果，已显示完成画面。');return}
  playback=rhineEntry(previewURL,true);playback?.start();
}
const controls={opacity:['图案浓度',10,100,'%'],zoom:['图案大小',55,145,'%'],x:['左右位置',-100,100,''],y:['上下位置',-120,120,''],color:['饱和度',0,100,'%']};
function selectSource(key){
  const {tone,meter}=state;
  state={...defaultFor(key),tone,meter};
  updateControls();present();
}
function sourceChip(source,label,code){
  const b=document.createElement('button');b.className='source';b.dataset.source=source;
  b.innerHTML='<canvas width="102" height="148"></canvas><span><strong>'+label+'</strong><small>'+code+'</small></span>';
  const c=b.querySelector('canvas').getContext('2d');
  if(source==='print')c.drawImage(reference,3090,536,704,1056,0,0,102,148);
  else if(source==='ginkgo'){c.scale(.26,.26);c.translate(-1521,-245);ginkgo(c)}
  else{const [,,w,h]=portrait.crop,k=Math.min(101/w,147/h);c.drawImage(portrait.img,...portrait.crop,(102-k*w)/2,(148-k*h)/2,k*w,k*h)}
  b.onclick=()=>selectSource(source);$('sources').append(b);
}
function updateControls(){
  $('sources').replaceChildren();
  if(reference)sourceChip('print','缪尔赛思','RL09');
  sourceChip('ginkgo','银杏','LV01');
  if(portrait)sourceChip('custom','自定义','LOCAL');
  document.querySelectorAll('.source').forEach(b=>b.setAttribute('aria-pressed',b.dataset.source===state.source));
  document.querySelectorAll('.tones button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tone===state.tone));
  const fixed=state.source==='print';
  $('label').value=state.title;
  $('label').parentElement.hidden=fixed;
  $('customSwitches').hidden=fixed;
  $('ranges').replaceChildren();
  for(const [key,[caption,min,max,unit]] of Object.entries(controls)){
    if((fixed&&key!=='opacity')||(key==='color'&&state.source!=='custom'))continue;
    const row=document.createElement('label');row.className='slider';
    const out=document.createElement('output'),slider=document.createElement('input');
    slider.type='range';slider.id=key;slider.min=min;slider.max=max;slider.value=state[key];
    const refresh=()=>{out.textContent=slider.value+unit;slider.style.setProperty('--p',(slider.value-min)/(max-min)*100+'%')};
    slider.oninput=()=>{state[key]=+slider.value;refresh();repaint()};refresh();
    row.append(fixed?'整版浓度':caption,out,slider);$('ranges').append(row);
  }
  $('meter').checked=state.meter;$('dots').checked=state.dots;
  $('status').textContent=({print:'缪尔赛思 · 叶脉 42%',ginkgo:'银杏 · 自然档案',custom:'本机立绘'})[state.source];
  $('save').setAttribute('aria-haspopup',state.source==='custom'?'dialog':'false');
  selectView(view);
}
const MiB=1024*1024;
const raster=/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
async function decode(src){
  if(typeof src!=='string'||src.length>34*MiB||!raster.test(src))throw Error('请选用 24 MiB 以内的 PNG、WebP 或 JPG 图片。');
  const head=atob(src.slice(src.indexOf(',')+1,src.indexOf(',')+33));
  if(!head.startsWith('\x89PNG\r\n\x1a\n')&&!head.startsWith('\xff\xd8\xff')&&!(head.startsWith('RIFF')&&head.slice(8,12)==='WEBP'))throw Error('无法识别图片格式。');
  const img=await makeImage(src);
  if(img.width*img.height>48e6||Math.max(img.width,img.height)>12000)throw Error('图片尺寸过大，请缩至 4800 万像素以内。');
  return {img,crop:trimAlpha(img)};
}
function readPicture(file){
  if(!file||file.size>24*MiB||!/^image\/(png|webp|jpeg)$/.test(file.type))throw Error('请选择 24 MiB 以内的 PNG、WebP 或 JPG 图片。');
  return new Promise((ok,err)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>err(Error('无法读取图片'));r.readAsDataURL(file)});
}
async function importPicture(file){
  const p=await decode(await readPicture(file));portrait=p;selectSource('custom');message('已导入本机图片，原文件保持不变。');
}
async function openProject(file){
  if(file.size>35*MiB)throw Error('工程文件过大。');
  const p=JSON.parse(await file.text()),s=p?.settings;
  if(p?.version!=='leafvein/1'||!s||!['print','ginkgo','custom'].includes(s.source)||!['light','dark'].includes(s.tone)||
    typeof s.title!=='string'||s.title.length>18||/[\u0000-\u001f\u007f]/.test(s.title)||typeof s.dots!=='boolean'||typeof s.meter!=='boolean'||
    Object.entries(controls).some(([k,[,a,b]])=>!Number.isInteger(s[k])||s[k]<a||s[k]>b))throw Error('工程格式或参数有误。');
  if(s.source==='print'&&!reference)throw Error('本版未包含所选的成品图案。');
  const next=defaultFor(s.source);
  for(const key of Object.keys(next))next[key]=s[key];
  const custom=next.source==='custom'?await decode(p.picture):null;
  windowLayout.load(p.layout);
  if(custom)portrait=custom;
  state=next;updateControls();present();message('已载入工程。');
}
function bindPicker(id,kind,handler){
  const elem=$(id);$(kind).onclick=()=>elem.click();
  elem.onchange=()=>{const file=elem.files[0];elem.value='';if(file)handler(file).catch(report)};
}
bindPicker('picture','pick',importPicture);
bindPicker('project','open',openProject);
document.addEventListener('dragover',e=>{e.preventDefault();if(!studioDialog.open)$('drop').classList.add('drag')});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop').classList.remove('drag')});
document.addEventListener('drop',e=>{
  e.preventDefault();$('drop').classList.remove('drag');
  if(studioDialog.open)return;
  const f=e.dataTransfer.files[0];if(f)(/\.json$/i.test(f.name)?openProject(f):importPicture(f)).catch(report);
});
$('save').onclick=()=>{
  // Another import may finish during the prompt. Save only the exact image and
  // settings in use when the user opened it.
  const picture=state.source==='custom'?portrait.img.src:null;
  const file={version:'leafvein/1',settings:{...state},layout:windowLayout.snapshot(),picture};
  const download=()=>saveBlob(new Blob([JSON.stringify(file)],{type:'application/json'}),'LeafVein.leafvein.json');
  if(!picture){download();return}
  showDialog('将原图保存到工程中？',
    '<div class="saveWarning"><p>工程文件会包含你导入的完整原图。拿到工程的人可以提取原图，包括预览中没显示的部分。</p><p>请保存在自己的设备上，分享前先确认素材授权。</p></div>',download);
};
$('meter').onchange=()=>{state.meter=$('meter').checked;selectView('app');document.querySelector('.rl09-usage').hidden=!state.meter};
$('dots').onchange=()=>{state.dots=$('dots').checked;repaint()};
$('label').oninput=()=>{state.title=$('label').value;repaint()};
$('play').onclick=start;
$('reset').onclick=()=>{state=defaultFor(state.source);updateControls();present()};
document.querySelectorAll('#views button').forEach(b=>b.onclick=()=>selectView(b.dataset.view));
document.querySelectorAll('.tones button').forEach(b=>b.onclick=()=>{state.tone=b.dataset.tone;updateControls();present()});
$('fullscreen').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.querySelector('.stage').requestFullscreen()}
  catch{message('当前窗口不支持全屏。')}
};
$('copy').onclick=async()=>{
  const text=data.themes[state.tone].color;
  try{await navigator.clipboard.writeText(text);message('已复制配色。可在 Codex 设置的外观中导入。')}
  catch{
    if(!showDialog('复制配色','<p>请复制下列全部文字，在 Codex 的外观设置中导入。</p><textarea aria-label="Codex 配色" readonly rows="6"></textarea>'))return;
    const a=$('dialogBody').querySelector('textarea');a.value=text;a.focus();a.select();
  }
};
$('export').onclick=()=>{
  const modes=[['wallpaper','image','4K 壁纸 · PNG','用 Apply.cmd 导入，窗口布局同时生效。'],['colors','copy','Codex 配色 · TXT','只包含客户端原生配色。'],['skin','box','静态主题 · ZIP','三文件格式。其他工具可能忽略布局参数。']];
  showDialog('导出当前主题','<p>PNG 将窗口布局存为附加参数，普通看图软件显示原始排版。导出文件不含示例界面、额度数字或账号信息。</p>'+modes.map(([id,pic,title,note])=>'<button class="option" data-out="'+id+'">'+icon(pic)+'<span>'+title+'<small>'+note+'</small></span></button>').join(''));
  document.querySelectorAll('[data-out]').forEach(b=>b.onclick=async()=>{
    $('dialog').close();
    try{present();await exportCurrent(b.dataset.out);message('已提交给浏览器下载。')}catch(e){report(e)}
  });
};
$('about').onclick=()=>{
  showDialog('关于 LeafVein','<p>主题工坊完全离线，使用本机画布排版，不调用账号。额度和工作区仅为示意。</p><p>先导出 4K 壁纸，再在 Windows 包中运行 Apply.cmd 并选择 PNG。Default.cmd 换回初始壁纸。</p><p>原版工作区不开放调试端口，Restore.cmd 只暂停主题。独立窗口使用本机调试端口 9437，正常退出失败时才用 Restore.cmd 检查。请仅在可信电脑上使用。</p><p>允许正常商业工作。未经相应权利人书面许可，不得有偿分发新许可覆盖的内容。历史 MIT 权利和第三方许可保留。游戏角色、立绘、标识和音视频等不随代码授权，未获官方背书。</p><details><summary>版权声明与许可全文</summary><pre></pre></details>');
  $('dialogBody').querySelector('pre').textContent=data.notices;
};
(async()=>{
  if(data.plate)[reference,nightPlate]=await Promise.all([makeImage(data.plate),makeImage(data.night)]);
  updateControls();present(true);resize();
})().catch(report);
