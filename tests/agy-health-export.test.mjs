import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHealthStatus,formatHealthSummaryText} from '../agy/health-card.js';

test('health export uses only approved labels and values',()=>{
  const summary=formatHealthSummaryText({
    overall:'warn',badge:'SYNTH_BADGE',
    items:[
      {key:'SYNTH_KEY',label:'SYNTH_LABEL',value:'SYNTH_VALUE'},
      {key:'version',label:'SYNTH_VERSION',value:'v1.2.3'},
      {key:'connected',value:'已连接'},
      {key:'quota',label:'SYNTH_QUOTA_LABEL',value:'正常\nSYNTH_QUOTA_DETAIL'}
    ]
  });
  assert.deepEqual(summary.split('\n'),[
    'LeafVein 健康摘要','状态：注意','版本：v1.2.3','连接：已连接',
    '壁纸：未知','画布清理：未知','额度：未知','左右留白：未知',
    '总览规避：未知','浏览器空洞：未知','免打扰：未知','速度：未知'
  ]);
});

test('fresh quota errors never export an all-clear status',()=>{
  const input={
    version:'1.2.3',connected:true,wallpaperEnabled:true,clearedCanvases:1,
    leftGutterPx:24,rightGutterPx:24,overviewAvoided:true,speedEnabled:true,
    quotaAgeMs:1000
  };
  const summary=quotaPhase=>formatHealthSummaryText(buildHealthStatus({...input,quotaPhase}));
  assert.match(summary('ready'),/^额度：正常$/m);
  const failed=summary('error');
  assert.match(failed,/^额度：.+$/m);
  assert.doesNotMatch(failed,/^(?:状态|额度)：正常/m);
});
