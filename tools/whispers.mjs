// Attach the clock and captions to the staged desktop. Speech is optional.
// Neither the cold-start renderer nor the shareable Studio needs any speech.
import { lstat, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const [target, recordings, option, ...inputs] = process.argv.slice(2);
const trilingual = option === '--trilingual';
const expressions = inputs[0] && !inputs[0].startsWith('--') ? inputs.shift() : null;
const extra = new Map();
while (inputs.length) {
  const [flag,path] = inputs.splice(0,2);
  if (!trilingual || !['--portrait-ja','--speaking-art'].includes(flag) || extra.has(flag) || !path || path.startsWith('--')) {
    throw Error('Expected one local Trilingual input directory per flag.');
  }
  extra.set(flag,path);
}
const portraitJa = extra.get('--portrait-ja'), speaking = extra.get('--speaking-art');
const voiced = recordings !== '--captions';
const source = trilingual ? join(root, 'editions/Trilingual') : root;
if (!target || !recordings || (option && !['--enabled','--trilingual'].includes(option)) || (trilingual && !voiced) ||
    (!trilingual && expressions) || (speaking && !expressions)) {
  throw Error('Usage: node tools/whispers.mjs <staged-desktop> <recordings|--captions> [--enabled|--trilingual [expressions [--speaking-art dir]] [--portrait-ja clips]]');
}
const template = 'engine/assets/renderer-inject.js';
const output = join(target, template);
const dest = await lstat(output);
if (!dest.isFile() || dest.nlink !== 1 || await realpath(output) === await realpath(join(source, template))) {
  throw Error('Use a separate, regular copy of the desktop template.');
}
const marker = '/* LEAFVEIN_PRINT */';
const original = await readFile(output, 'utf8');
if (original.split(marker).length !== 2 || original !== await readFile(join(source, template), 'utf8')) {
  throw Error('Expected an unmodified desktop template from this build.');
}
if (voiced && !(await lstat(recordings)).isDirectory()) throw Error('Expected a local recordings directory.');

// Only the named lines are included. Ignore source takes, file metadata sidecars
// and any other recordings in the folder. Never interpret external strings as JS.
const lines = [
  ['walk',     '散步', '别太拼啦。', '一起出去散散步吧。', 2900],
  ['water',    '喝水', '平时也要记得多喝水哦。'],
  ['care',     '休息', '欸，最近有好好休息吗？'],
  ['candy',    '糖果', '要来颗糖吗？'],
  ['rest',     '歇脚', '要是走累了，', '就坐下来歇一歇吧。', 2210],
  ['umbrella', '撑伞', '辛苦啦。', '要我帮你撑伞吗？', 1580],
  ['pause',    '烦恼', '要是有烦心事，', '先放一放吧。', 2250],
  ['break',    '放松', '好好休息哦。']
];
async function readClip(folder,id) {
  const file = join(folder, id + '.mp3');
  const stat = await lstat(file);
  if (!stat.isFile() || stat.size < 1024 || stat.size > 128 * 1024) throw Error('Invalid clip: ' + id);
  const bytes = await readFile(file);
  if (bytes.length !== stat.size ||
      !(bytes.toString('ascii', 0, 3) === 'ID3' || (bytes.readUInt16BE(0) & 0xfffe) === 0xfffa)) {
    throw Error('Expected MPEG-1 Layer III: ' + id);
  }
  return bytes.toString('base64');
}
async function makeClips(lang) {
 const clips=[];
 const folder=trilingual?join(recordings,lang):recordings;
 const localized=lang!=='ja';
 const cues=localized?JSON.parse(await readFile(join(folder,'cues.json'),'utf8')):null;
 if(localized&&(!cues||Object.keys(cues).length!==lines.length))throw Error('Expected eight cues for '+lang);
 const validLine=s=>typeof s==='string'&&s.trim().length>0&&s.length<=32&&!/[<>\x00-\x1f]/.test(s);
 for (const [id, name, first, second, cue] of lines) {
  const line=localized?cues[id]:{first,second,cue};
  if(!line||!validLine(line.first)||(line.second!=null
      ? !validLine(line.second)||!Number.isInteger(line.cue)||line.cue<1||line.cue>8500
      : line.cue!=null))throw Error('Invalid caption: '+lang+'/'+id);
  const caption = {name, first:line.first, second:line.second, cue:line.cue};
  clips.push(caption);
  if (!voiced) continue;
  caption.mp3 = await readClip(folder,id);
 }
 return clips;
}
const pack={enabled:option==='--enabled',voiced};
if(trilingual){
  pack.languages={};
  for(const lang of ['ja','zh','en'])pack.languages[lang]=await makeClips(lang);
}else pack.clips=await makeClips('ja');
// Only the ten approved tap positions. Never include masters or other takes.
if (portraitJa) {
  if (!(await lstat(portraitJa)).isDirectory()) throw Error('Expected a Japanese portrait clips directory.');
  pack.portraitJa=[];
  for(let tap=3;tap<=21;tap+=2)pack.portraitJa.push(await readClip(portraitJa,String(tap).padStart(2,'0')));
}
// Optional local layers, selected by name. Never include the full art source.
async function layer(folder,name,body=false) {
  const src=join(folder,name), stat=await lstat(src);
  if(!stat.isFile()||stat.size<33||stat.size>(body?1024*1024:192*1024))throw Error('Invalid portrait layer: '+name);
  const data=await readFile(src);
  // The 2x print must fully cover both brows, the hairline, eyes and jaw.
  // Reject old, partial 128 x 112 crops instead of scaling them over a whole head.
  const w=body?768:384,h=body?2160:288;
  if(data.length!==stat.size||data.subarray(0,16).toString('hex')!=='89504e470d0a1a0a0000000d49484452'||
     data.readUInt32BE(16)!==w||data.readUInt32BE(20)!==h||data[25]!==6)
    throw Error('Expected a '+w+' x '+h+' RGBA portrait layer: '+name);
  return data.toString('base64');
}
if (expressions) {
  if (!trilingual || !(await lstat(expressions)).isDirectory()) throw Error('Expected Trilingual expression input.');
  if(speaking) {
    if(!(await lstat(speaking)).isDirectory())throw Error('Expected a local speaking artwork directory.');
    pack.speaking={body:await layer(speaking,'portrait.png',true),faces:{}};
  }
  pack.expressions={};
  for(let id=2;id<=11;id++){
    const pair=pack.expressions[id]={};
    for(const key of ['day','night'])pair[key]=await layer(expressions,key+'-'+id+'.png');
    if(speaking)pack.speaking.faces[id]=await layer(speaking,'face-'+id+'.png');
  }
}
const map = JSON.parse(await readFile(join(root,'tools/core-parts.json'),'utf8'));
// The voice edition controls reminder accrual while quiet hours are active.
const module = trilingual ? await readFile(join(source,'studio/whispers.js'),'utf8')
  : (await Promise.all(map['studio/whispers.js'].map(p=>readFile(join(root,p),'utf8')))).join('\n');
const slot = 'null /* LEAFVEIN_SPEECH */';
if (module.split(slot).length !== 2) throw Error('Unexpected speech template.');
const script = module.replace(slot, () => JSON.stringify(pack));
await writeFile(output, original.replace(marker, () => marker + '\n' + script));
