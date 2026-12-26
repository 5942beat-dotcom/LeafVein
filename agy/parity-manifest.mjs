// Parity describes adapter preferences, not installation of a host UI.
// A null path means the feature is specific to the other host.
const adapter='agy/parity-manifest.mjs';
const typography='studio/typography.js';
function feature(id,label,category,status,codexPath,agyPath){
  return Object.freeze({id,label,category,status,codexPath,agyPath});
}

export const FEATURE_PARITY_MANIFEST=Object.freeze([
  feature('settings-tabs','设置分栏','workspace','synced','studio/settings.js',adapter),
  feature('layout-editor','窗口布局','workspace','synced','studio/layout.js',adapter),
  feature('overview-avoidance','总览避让','workspace','agy-native',null,adapter),
  feature('quota-pool-advice','配额池建议','workspace','agy-native',null,adapter),
  feature('quota-pacing','用量节奏','workspace','codex-only','studio/pacing.js',null),
  feature('usage-meter','用量仪表','workspace','codex-only','studio/leaf-usage.js',null),
  feature('hotkeys','快捷键','workspace','codex-only','studio/hotkeys.js',null),
  feature('launch-shortcuts','启动快捷方式','workspace','codex-only','engine/scripts/shortcuts.mjs',null),
  feature('theme-health','主题健康检查','workspace','codex-only','studio/health-ui.js',null),

  // These five controls share a single Codex typography model.
  feature('body-font','正文字体','appearance','synced',typography,adapter),
  feature('code-font','代码字体','appearance','synced',typography,adapter),
  feature('font-scale','阅读字号','appearance','synced',typography,adapter),
  feature('chat-backing','对话底板','appearance','synced',typography,adapter),
  feature('code-backing','代码底板','appearance','synced',typography,adapter),
  feature('thinking-softness','思考区柔化','appearance','agy-native',null,adapter),
  feature('theme-slots','主题槽位','appearance','codex-only','engine/scripts/theme-slots.mjs',null),
  feature('tone','明暗外观','appearance','codex-only','studio/appearance.js',null),
  feature('solar-schedule','日出日落切换','appearance','codex-only','studio/solar.js',null),

  feature('completion-alert','完成提醒','alerts','synced','studio/completion-alert.js',adapter),
  feature('quiet-hours','免打扰时段','alerts','synced','studio/quiet-hours-ui.js',adapter),
  feature('break-reminders','休息提醒','alerts','codex-only','studio/whispers.js',null),
  feature('completion-voices','完成语音','alerts','codex-only','engine/scripts/completion-voices.mjs',null),
  feature('opening-movie','开屏动效','alerts','codex-only','engine/scripts/opening.mjs',null),
  feature('opening-audio','开屏音频','alerts','codex-only','engine/scripts/opening-audio.mjs',null)
]);

export function getFeatureParitySummary(manifest=FEATURE_PARITY_MANIFEST){
  const byCategory={workspace:0,appearance:0,alerts:0};
  const summary={total:manifest.length,synced:0,agyNative:0,codexOnly:0,byCategory};
  for(const {status,category} of manifest){
    if(status==='synced')summary.synced++;
    if(status==='agy-native')summary.agyNative++;
    if(status==='codex-only')summary.codexOnly++;
    if(Object.hasOwn(byCategory,category))byCategory[category]++;
  }
  return summary;
}

export const DEFAULT_AGY_EXTENDED_PREFS=Object.freeze({
  bodyFont:'default',codeFont:'default',fontScale:100,chatBacking:0,codeBacking:0,thinkingSoftness:0,
  completionEnabled:false,completionMinSec:15,completionBackgroundOnly:true,completionSound:false,completionVolume:30,
  quietHoursEnabled:false,quietHoursStart:1320,quietHoursEnd:480,
  overviewAvoidance:'avoid',layoutPreset:'classic',activeTab:'workspace',quotaPoolAdvice:true
});

const choices={
  bodyFont:['default','yahei','noto','wenkai','pingfang'],
  codeFont:['default','cascadia','jetbrains','sarasa'],
  overviewAvoidance:['avoid','hide','off'],
  layoutPreset:['classic','compact','showcase','minimal'],
  activeTab:['workspace','appearance','alerts']
};
const ranges={
  fontScale:[90,125],chatBacking:[0,100],codeBacking:[0,100],thinkingSoftness:[0,100],
  completionMinSec:[15,60],completionVolume:[0,100],quietHoursStart:[0,1439],quietHoursEnd:[0,1439]
};

function record(value){
  return value!==null&&typeof value==='object'&&!Array.isArray(value)?value:{};
}

// Read only own data fields. Host accessors and inherited preferences are not settings.
function dataField(input,key){
  const field=Object.getOwnPropertyDescriptor(input,key);
  return field&&Object.hasOwn(field,'value')?field:undefined;
}

export function normalizeAgyExtendedPrefs(raw){
  const input=record(raw);
  const prefs={...DEFAULT_AGY_EXTENDED_PREFS};
  for(const key of Object.keys(prefs)){
    const value=dataField(input,key)?.value;
    if(typeof prefs[key]==='boolean'){
      if(typeof value==='boolean')prefs[key]=value;
    }else if(Object.hasOwn(choices,key)){
      if(choices[key].includes(value))prefs[key]=value;
    }else if(Number.isFinite(value)){
      const [min,max]=ranges[key];
      const bounded=Math.max(min,Math.min(max,Math.round(value)));
      // Codex offers three discrete task-duration thresholds.
      if(key!=='completionMinSec'||[15,30,60].includes(bounded))prefs[key]=bounded;
    }
  }
  return prefs;
}

function hostFields(value){
  const input=record(value);
  const result=Object.create(null);
  for(const key of Object.keys(input)){
    if(key==='__proto__'||key==='constructor'||key==='prototype')continue;
    const field=dataField(input,key);
    if(field)result[key]=field.value;
  }
  return result;
}

export function mergeAgyPrefs(existingBasePrefs,rawExtended){
  const base=hostFields(existingBasePrefs);
  const extensions=hostFields(base.extensions);
  const patch=record(rawExtended);
  // Only known keys can be patched. Missing keys retain their previously saved values.
  for(const key of Object.keys(DEFAULT_AGY_EXTENDED_PREFS)){
    const field=dataField(patch,key);
    if(field)extensions[key]=field.value;
  }
  return {...base,extensions:{...extensions,...normalizeAgyExtendedPrefs(extensions)}};
}
