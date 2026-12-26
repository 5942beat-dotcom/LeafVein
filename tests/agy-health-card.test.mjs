import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHealthStatus,
  formatHealthSummaryText,
  sanitizeSummaryLine,
  createHealthCardModel
} from '../agy/health-card.js';

const healthyInput={
  version:'0.4.0 β2',
  connected:true,
  wallpaperEnabled:true,
  clearedCanvases:3,
  quotaPhase:'ready',
  quotaAgeMs:1200,
  leftGutterPx:24,
  rightGutterPx:28,
  overviewAvoided:true,
  browserHole:false,
  quiet:false,
  speedEnabled:true
};

function item(status,key){
  return status.items.find(entry=>entry.key===key);
}

test('exports the four AGY health-card APIs',()=>{
  assert.equal(typeof buildHealthStatus,'function');
  assert.equal(typeof formatHealthSummaryText,'function');
  assert.equal(typeof sanitizeSummaryLine,'function');
  assert.equal(typeof createHealthCardModel,'function');
});

test('builds an all-clear status with bounded structured items',()=>{
  const status=buildHealthStatus(healthyInput);
  assert.equal(status.overall,'ok');
  assert.equal(status.badge,'正常');
  assert.equal(status.items.length,10);
  assert.deepEqual(item(status,'connected'),{key:'connected',label:'连接',value:'已连接',level:'ok'});
  assert.deepEqual(item(status,'quota'),{key:'quota',label:'额度',value:'正常',level:'ok'});
  assert.deepEqual(item(status,'gutter'),{key:'gutter',label:'左右留白',value:'24 × 28 像素',level:'ok'});
  for(const entry of status.items){
    assert.deepEqual(Object.keys(entry),['key','label','value','level']);
    assert.ok(['ok','warn','idle'].includes(entry.level));
  }
});

test('missing and stale quota are reported independently as warnings',()=>{
  const missing=buildHealthStatus({...healthyInput,quotaPhase:'missing',quotaAgeMs:null});
  assert.equal(item(missing,'quota').value,'缺失');
  assert.equal(item(missing,'quota').level,'warn');
  assert.equal(missing.overall,'warn');

  const stale=buildHealthStatus({...healthyInput,quotaPhase:'ready',quotaAgeMs:5*60*1000+1});
  assert.equal(item(stale,'quota').value,'已过期');
  assert.equal(item(stale,'quota').level,'warn');
  assert.equal(stale.overall,'warn');
});

test('negative, NaN, and infinite numeric metrics never appear as valid values',()=>{
  const status=buildHealthStatus({
    ...healthyInput,
    clearedCanvases:NaN,
    leftGutterPx:-1,
    rightGutterPx:Infinity,
    quotaAgeMs:-10
  });
  assert.deepEqual(item(status,'canvases'),{
    key:'canvases',label:'画布清理',value:'未知',level:'warn'
  });
  assert.deepEqual(item(status,'gutter'),{
    key:'gutter',label:'左右留白',value:'未知',level:'warn'
  });
  assert.deepEqual(item(status,'quota'),{
    key:'quota',label:'额度',value:'缺失',level:'warn'
  });
  const summary=formatHealthSummaryText(status);
  assert.doesNotMatch(summary,/NaN|Infinity|-1/);
});

test('warning fields include connection, wallpaper, canvas, gutter, and overview failures',()=>{
  const status=buildHealthStatus({
    ...healthyInput,
    connected:false,
    wallpaperEnabled:false,
    clearedCanvases:-1,
    leftGutterPx:'24',
    rightGutterPx:undefined,
    overviewAvoided:false
  });
  for(const key of ['connected','wallpaper','canvases','gutter','overview']){
    assert.equal(item(status,key).level,'warn',key);
  }
  assert.equal(status.overall,'warn');
});

test('browser-hole is surfaced as a warning without leaking its details',()=>{
  const status=buildHealthStatus({...healthyInput,browserHole:true});
  assert.deepEqual(item(status,'browserHole'),{
    key:'browserHole',label:'浏览器空洞',value:'已发现',level:'warn'
  });
  assert.equal(status.overall,'warn');
});

test('quiet mode and disabled speed produce idle status when no warning exists',()=>{
  const status=buildHealthStatus({...healthyInput,quiet:true,speedEnabled:false});
  assert.equal(item(status,'quiet').value,'免打扰中');
  assert.equal(item(status,'quiet').level,'idle');
  assert.equal(item(status,'speed').value,'未启用');
  assert.equal(item(status,'speed').level,'idle');
  assert.equal(status.overall,'idle');
  assert.equal(status.badge,'闲置');
});

test('summary includes overview avoidance and selected safe health values',()=>{
  const summary=formatHealthSummaryText(buildHealthStatus(healthyInput));
  assert.match(summary,/LeafVein 健康摘要/);
  assert.match(summary,/状态：正常/);
  assert.match(summary,/总览规避：已规避/);
  assert.match(summary,/浏览器空洞：未发现/);
  assert.match(summary,/左右留白：24 × 28 像素/);
  assert.doesNotMatch(summary,/undefined|null|NaN/);
});

test('formatted text strictly excludes paths, URLs, identifiers, and secrets',()=>{
  const status=buildHealthStatus({
    ...healthyInput,
    version:'C:\\Users\\person\\secret-token-abc',
    connected:false
  });
  const summary=formatHealthSummaryText(status);
  assert.doesNotMatch(summary,/C:|\\|\//);
  assert.doesNotMatch(summary,/https?:|www\.|conversation|thread|token|key|secret|password|cookie|凭据/i);
  assert.doesNotMatch(summary,/\x00|\x1b/);

  const forged={overall:'ok',items:[
    {key:'version',value:'v1.2.3'},
    {key:'connected',value:'已连接'},
    {key:'canvases',value:'1 个'},
    {key:'quota',value:'正常'}
  ]};
  const forgedSummary=formatHealthSummaryText(forged);
  assert.doesNotMatch(forgedSummary,/https?:|C:|token|secret/i);
});

test('sanitizeSummaryLine removes controls and normalizes whitespace',()=>{
  assert.equal(sanitizeSummaryLine('  状态\t：\u0000 正常\n\r  '),'状态 ： 正常');
  assert.equal(sanitizeSummaryLine(null),'');
});

test('card model updates, returns current summary, and copies successfully',async()=>{
  const copied=[];
  const model=createHealthCardModel({onCopy:text=>{copied.push(text);return true}});
  const status=model.update(healthyInput);
  assert.equal(status.overall,'ok');
  assert.equal(model.getSummaryText(),formatHealthSummaryText(status));
  assert.equal(await model.copy(),true);
  assert.equal(copied.length,1);
  assert.equal(copied[0],model.getSummaryText());
});

test('card model converts clipboard absence, rejection, and false into safe failure',async()=>{
  const absent=createHealthCardModel();
  absent.update(healthyInput);
  assert.equal(await absent.copy(),false);

  const rejected=createHealthCardModel({onCopy:async()=>{throw new Error('private clipboard detail')}});
  assert.equal(await rejected.copy(),false);

  const declined=createHealthCardModel({onCopy:()=>false});
  assert.equal(await declined.copy(),false);
});

test('empty and null summaries are clean and non-sensitive',()=>{
  for(const input of [null,undefined,{},'']){
    const summary=formatHealthSummaryText(input);
    assert.equal(typeof summary,'string');
    assert.match(summary,/LeafVein 健康摘要/);
    assert.doesNotMatch(summary,/undefined|null|NaN|Infinity/);
    assert.doesNotMatch(summary,/C:|\\|\/|https?:/i);
  }
});

test('invalid input uses safe defaults and does not throw',()=>{
  const status=buildHealthStatus(null);
  assert.equal(status.overall,'warn');
  assert.ok(status.items.every(entry=>typeof entry.value==='string'));
  assert.doesNotThrow(()=>formatHealthSummaryText(undefined));
});

test('copy never throws for malformed options or rejecting callbacks',async()=>{
  const malformed=createHealthCardModel(null);
  assert.equal(await malformed.copy(),false);
  const throwingOptions=createHealthCardModel(Object.create(null));
  assert.equal(await throwingOptions.copy(),false);
  const rejecting=createHealthCardModel({onCopy(){return Promise.reject(new Error('nope'))}});
  await assert.doesNotReject(()=>rejecting.copy());
  assert.equal(await rejecting.copy(),false);
});

for(const [quotaPhase,level,value] of [['loading','idle','等待更新'],['ready','ok','正常']]){
  test(`fresh quota in ${quotaPhase} reports ${level}`,()=>{
    const status=buildHealthStatus({...healthyInput,quotaPhase});
    assert.equal(item(status,'quota').value,value);
    assert.equal(item(status,'quota').level,level);
    assert.equal(status.overall,level);
  });
}

for(const [quotaPhase,expected] of Object.entries({
  error:'查询失败',timeout:'查询超时',invalid:'数据无效',empty:'暂无数据',failed:'查询失败',unexpected:'缺失'
})){
  test(`fresh quota in ${quotaPhase} warns instead of reporting normal`,()=>{
    const status=buildHealthStatus({...healthyInput,quotaPhase});
    assert.equal(item(status,'quota').level,'warn');
    assert.equal(item(status,'quota').value,expected);
    assert.ok(formatHealthSummaryText(status).includes('额度：'+expected));
    assert.equal(status.overall,'warn');
    assert.notEqual(status.badge,'正常');
    assert.doesNotMatch(formatHealthSummaryText(status),/额度：正常/);
  });
}
