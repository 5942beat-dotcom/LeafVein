// Read-only health status plate. It consumes only the small, already-computed
// theme health snapshot and never inspects page, message, or filesystem text.
function leafHealthSnapshot(info){
  const source=info&&typeof info==='object'?info:
    (typeof leafThemeHealth!=='undefined'&&leafThemeHealth&&typeof leafThemeHealth==='object'?leafThemeHealth:{});
  const count=(value,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(value)&&value>=0&&value<=max?value:0;
  const errors=Array.isArray(source.themeErrors)?source.themeErrors.length:count(source.themeErrors);
  // The loader accepts up to eight voices per category. Older snapshots only kept the sum.
  const maxVoices=8;
  const legacy=Object.hasOwn(source,'voiceCount')&&!Object.hasOwn(source,'completeVoiceCount')&&
    !Object.hasOwn(source,'approvalVoiceCount');
  const voiceCounts=legacy?{voiceCount:count(source.voiceCount,maxVoices*2)}:{
    completeVoiceCount:count(source.completeVoiceCount,maxVoices),
    approvalVoiceCount:count(source.approvalVoiceCount,maxVoices)
  };
  const rawVersion=typeof source.version==='string'?source.version.trim():'';
  const version=rawVersion&&rawVersion.length<=40&&!/[\\/]|[\x00-\x1f\x7f]/u.test(rawVersion)?rawVersion:'未知';
  const appearances={auto:'自动',light:'浅色',dark:'深色',none:'无',暖白:'暖白',石墨:'石墨',自动:'自动',浅色:'浅色',深色:'深色',无:'无'};
  return {
    themeOk:source.themeOk===true,
    themeErrors:errors,
    ...voiceCounts,
    slotCount:count(source.slotCount),
    version,
    appearance:typeof source.appearance==='string'&&Object.hasOwn(appearances,source.appearance)?appearances[source.appearance]:'自动'
  };
}

function leafHealthVoiceRows(state){
  if(Object.hasOwn(state,'voiceCount'))return [['未分类语音',state.voiceCount]];
  return [['完成语音',state.completeVoiceCount],['审批语音',state.approvalVoiceCount]];
}

function formatHealthSummary(snapshot){
  const state=leafHealthSnapshot(snapshot);
  return [
    'LeafVein 健康摘要',
    '版本：'+state.version,
    '主题校验：'+(state.themeOk?'正常':'异常')+'（'+state.themeErrors+' 项）',
    ...leafHealthVoiceRows(state).map(([label,count])=>label+'：'+count+' 条'),
    '主题槽位：'+state.slotCount+' 个',
    '窗口外观：'+state.appearance
  ].join('\n');
}

function leafHealthUI({ui,body,info}={}){
  const state=leafHealthSnapshot(info);
  const make=(tag,parent,cls='',text='')=>{
    if(ui&&typeof ui.el==='function')return ui.el(tag,parent,cls,text);
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text)node.textContent=text;
    parent.append(node);return node;
  };
  const makeButton=(parent,id,title,symbol='')=>{
    if(ui&&typeof ui.button==='function')return ui.button(parent,id,title,symbol,true);
    const node=document.createElement('button');
    node.id='lv-'+id;node.type='button';node.textContent=title;parent.append(node);return node;
  };
  const section=make('section',body,'health');
  const head=make('div',section,'switch health-head');
  const options=makeButton(head,'health-options','主题自检','protect');
  const badge=make('span',options,'health-badge',state.themeOk?'正常':'异常');
  badge.dataset.state=state.themeOk?'ok':'error';
  const arrow=make('span',options,'health-arrow','⌄');arrow.setAttribute('aria-hidden','true');
  const controls=make('div',section,'health-controls');controls.id='lv-health-controls';controls.hidden=true;
  options.setAttribute('aria-controls',controls.id);options.setAttribute('aria-expanded','false');
  const dimensions=()=>{
    const width=typeof innerWidth==='number'?innerWidth:
      typeof window!=='undefined'&&typeof window.innerWidth==='number'?window.innerWidth:0;
    const height=typeof innerHeight==='number'?innerHeight:
      typeof window!=='undefined'&&typeof window.innerHeight==='number'?window.innerHeight:0;
    return width>0&&height>0?width+' × '+height:'未知尺寸';
  };
  const status=(label,value,flag)=>{
    const row=make('div',controls,'health-row');
    if(flag)row.setAttribute('data-state',flag);
    make('span',row,'health-label',label);
    return make('span',row,'health-value',value);
  };
  status('主题校验',state.themeOk?'正常':'异常'+(state.themeErrors?' · '+state.themeErrors+' 项':''),state.themeOk?'ok':'error');
  const voiceValues=leafHealthVoiceRows(state).map(([label,count])=>status(label+'条数',count+' 条'));
  status('主题槽位数',state.slotCount+' 个');
  const windowValue=status('窗口尺寸与外观',dimensions()+' · '+state.appearance);
  status('版本',state.version);
  const copy=makeButton(controls,'health-copy','复制状态摘要','');
  const copyLabel='复制状态摘要';
  let feedbackTimer=0,request=0,disposed=false;
  function syncWindow(){
    if(disposed)return;
    // Report the actual LeafVein window, even when the native caption uses
    // another theme. The host attribute is set by the layout's syncAppearance.
    const host=ui?.root?.host;
    if(host)state.appearance=host.hasAttribute('data-dark')?'深色':'浅色';
    const value=dimensions()+' · '+state.appearance;
    if(windowValue.textContent!==value)windowValue.textContent=value;
  }
  function setVoiceCounts(counts){
    if(disposed||Object.hasOwn(state,'voiceCount'))return;
    const {completeVoiceCount,approvalVoiceCount}=counts??{};
    const next=leafHealthSnapshot({completeVoiceCount,approvalVoiceCount});
    state.completeVoiceCount=next.completeVoiceCount;
    state.approvalVoiceCount=next.approvalVoiceCount;
    leafHealthVoiceRows(state).forEach(([,count],index)=>{
      voiceValues[index].textContent=count+' 条';
    });
  }
  function feedback(text){
    if(disposed)return;
    if(feedbackTimer)clearTimeout(feedbackTimer);
    copy.textContent=text;
    feedbackTimer=setTimeout(()=>{feedbackTimer=0;if(!disposed)copy.textContent=copyLabel},1600);
  }
  async function copySummary(){
    if(disposed)return false;
    syncWindow();
    const current=++request;
    const clipboard=typeof navigator!=='undefined'?navigator.clipboard:null;
    if(!clipboard||typeof clipboard.writeText!=='function'){
      feedback('无法复制');return false;
    }
    try{
      await clipboard.writeText(formatHealthSummary(state));
      if(current!==request||disposed)return false;
      feedback('已复制');return true;
    }catch{
      if(current!==request||disposed)return false;
      feedback('无法复制');return false;
    }
  }
  options.onclick=()=>{
    if(disposed)return;
    if(controls.hidden)syncWindow();
    controls.hidden=!controls.hidden;
    options.setAttribute('aria-expanded',String(!controls.hidden));
  };
  copy.onclick=copySummary;
  function remove(){
    if(disposed)return;
    disposed=true;request++;
    if(feedbackTimer){clearTimeout(feedbackTimer);feedbackTimer=0}
    options.onclick=null;copy.onclick=null;
  }
  return {section,head,options,controls,copy,snapshot:state,setVoiceCounts,syncWindow,copySummary,remove};
}
