// Attach the clock and captions to the staged desktop. Speech is optional.
// Neither the cold-start renderer nor the shareable Studio needs any speech.
import { lstat, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = dirname(dirname(fileURLToPath(import.meta.url)));
const [target, recordings, option] = process.argv.slice(2);
const voiced = recordings !== '--captions';
if (!target || !recordings || (option && option !== '--enabled')) {
  throw Error('Usage: node tools/whispers.mjs <staged-desktop> <recordings|--captions> [--enabled]');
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
const clips = [];
for (const [id, name, first, second, cue] of lines) {
  const caption = {name, first, second, cue};
  clips.push(caption);
  if (!voiced) continue;
  const file = join(recordings, id + '.mp3');
  const stat = await lstat(file);
  if (!stat.isFile() || stat.size < 1024 || stat.size > 128 * 1024) throw Error('Invalid clip: ' + name + ' (' + id + ')');
  const bytes = await readFile(file);
  if (bytes.length !== stat.size ||
      !(bytes.toString('ascii', 0, 3) === 'ID3' || (bytes.readUInt16BE(0) & 0xfffe) === 0xfffa)) {
    throw Error('Expected MPEG-1 Layer III: ' + id);
  }
  caption.mp3 = bytes.toString('base64');
}
const module = await readFile(join(source, 'studio/whispers.js'), 'utf8');
const slot = 'null /* LEAFVEIN_SPEECH */';
if (module.split(slot).length !== 2) throw Error('Unexpected speech template.');
const script = module.replace(slot, () => JSON.stringify({enabled:option === '--enabled', voiced, clips}));
await writeFile(output, original.replace(marker, () => marker + '\n' + script));
