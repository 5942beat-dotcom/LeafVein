// SPDX-License-Identifier: MIT
// Build outside the working tree. Read the existing local assets as data only.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const args = process.argv.slice(2);
if (args.length < 2 || args.length > 3 || args.some(s => !s.trim()))
  throw Error('Usage: node agy/build.mjs <base> <new-directory> [zh-approval-directory]');
const check = (value, message) => { if (!value) throw Error(message); };
function directory(dir) {
  check(fs.lstatSync(dir).isDirectory(), 'Expected a regular directory: ' + dir);
  return fs.realpathSync.native(dir);
}
function outside(root, target) {
  const rel = path.relative(root, target);
  return rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel);
}
const source = directory(path.resolve(fileURLToPath(new URL('./plugin/', import.meta.url))));
const repo = fs.realpathSync.native(path.resolve(source, '../..'));
const [baseArg, requested, approvalArg] = args.map(s => path.resolve(s));
// Keep local media off network shares, including UNC aliases of a worktree.
if (process.platform === 'win32') {
  check([baseArg, requested, approvalArg].filter(Boolean).every(s => /^[A-Za-z]:\\/.test(s)),
    'Use local drive paths for private assets');
}
const base = directory(baseArg);
const approval = approvalArg && directory(approvalArg);
const outParent = directory(path.dirname(requested));
const destination = path.join(outParent, path.basename(requested));
for (const root of [repo, baseArg, base, approvalArg, approval].filter(Boolean)) {
  check(outside(root, requested) && outside(root, destination),
    'Keep local output outside the source tree and all input directories');
}
check(!fs.lstatSync(destination, {throwIfNoEntry:false}), 'Output already exists: ' + destination);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const voices = ['ja', 'zh', 'en'];
const entries = new Map();
function stage(name, bytes) {
  check(!entries.has(name) && bytes.length, 'Empty or duplicate file: ' + name);
  entries.set(name, bytes);
}
function asset(root, key, max) {
  const f = path.join(root, key);
  const stat = fs.lstatSync(f);
  check(stat.isFile() && stat.nlink === 1 && stat.size > 0 && stat.size <= max &&
    path.relative(root, fs.realpathSync.native(f)) === path.normalize(key), 'Invalid asset: ' + key);
  const unchanged = current => current.isFile() && current.dev === stat.dev &&
    current.ino === stat.ino && current.nlink === 1 && current.size === stat.size &&
    current.mtimeMs === stat.mtimeMs && current.ctimeMs === stat.ctimeMs;
  const fd = fs.openSync(f, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) |
    (fs.constants.O_NONBLOCK ?? 0));
  try {
    check(unchanged(fs.fstatSync(fd)), 'Asset changed before read: ' + key);
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const count = fs.readSync(fd, bytes, offset, bytes.length - offset, offset);
      check(count > 0, 'Truncated asset: ' + key);
      offset += count;
    }
    check(unchanged(fs.fstatSync(fd)), 'Asset changed during read: ' + key);
    return bytes;
  } finally {
    fs.closeSync(fd);
  }
}
// The release uses the selected local takes, not arbitrary MP3/MP4 lookalikes.
// Match complete files so wrong languages, truncation and extra fields all fail.
const pinned = JSON.parse(fs.readFileSync(new URL('./local-assets.sha256.json',import.meta.url)));
function approved(name, bytes) {
  check(sha(bytes) === pinned[name], 'Unexpected local asset: ' + name);
  return bytes;
}
const read = name => asset(source, name, 8*1024*1024);
const manifest = read('plugin.json');
const spec = JSON.parse(manifest);
const old = JSON.parse(asset(base, 'plugin.json', 4096));
check(old.name === 'rhinelab-dew' && spec.name === old.name, 'Unexpected plugin');
const sidecar = read('sidecars/opening/sidecar.json');
const side = JSON.parse(sidecar);
check(typeof spec.version === 'string' && spec.version && Array.isArray(side.args) &&
  side.args.at(-1) === spec.version, 'Inconsistent versions');
const packLine = asset(base, 'panel.js', 8*1024*1024).toString('utf8')
  .split(/\r?\n/).filter(s => s.startsWith('  const pack='));
check(packLine.length === 1 && packLine[0].endsWith(';'), 'No unique local voice pack');
const pack = packLine[0].slice('  const pack='.length, -1);
approved('whispers', pack);
const template = read('panel.js').toString('utf8');
const marker = '/*__LOCAL_WHISPERS__*/null';
check(template.split(marker).length === 2, 'Unexpected template');
stage('panel.js', Buffer.from(template.replace(marker, () => pack)));
for (const name of ['LICENSE-LeafVein.txt','LICENSE-RhineLabUI.txt','README.md',
  'dew-agy-ext.js','loading.js','renderer.js','wallpaper.js','native/LocationDialog.ps1'])
  stage(name, read(name));
stage('sidecars/opening/sidecar.json', sidecar);
for (const name of ['bridge.mjs','import.mjs','layout-model.mjs','layout-png.cjs',
  'location.mjs','main.mjs','sound.mjs','usage.mjs']) {
  const k = 'sidecars/opening/' + name;
  stage(k, read(k));
}
function media(file, max, override) {
  const bytes = asset(override || base, override ? path.basename(file) : file, max);
  stage(file, approved(file, bytes));
}
for (const name of ['day.png','night.png','logo.svg']) media('assets/' + name, 12*1024*1024);
media('native/DewAudio.exe', 1024*1024);
for (const voice of voices) {
  for (const cut of ['short','full']) {
    media('media/' + (voice === 'ja' ? '' : voice + '/') + cut + '.mp4', 48*1024*1024);
  }
  const dir = 'audio/completion/' + voice + '/';
  for (const name of ['complete-01.mp3','complete-02.mp3']) media(dir+name, 512*1024);
  const chinese = voice === 'zh';
  for (const n of chinese ? ['01','02','03'] : ['01']) {
    media(dir+'approval-'+n+'.mp3', 512*1024, chinese ? approval : undefined);
  }
}
// Validate everything before reserving the new directory. Publish the manifest last.
stage('plugin.json', manifest);
check(directory(outParent) === outParent, 'Output parent changed during build');
fs.mkdirSync(destination, {mode:0o700});
const created = new Set();
for (const [key, bytes] of entries) {
  const parts = key.split('/');
  const name = parts.pop();
  let dir = destination;
  check(directory(dir) === dir, 'Output directory changed during build');
  for (const part of parts) {
    dir = path.join(dir, part);
    if (!created.has(dir)) {
      fs.mkdirSync(dir, {mode:0o700});
      created.add(dir);
    }
    check(directory(dir) === dir, 'Unsafe output directory: ' + key);
  }
  fs.writeFileSync(path.join(dir, name), bytes, {flag:'wx', mode:0o600});
}
console.log(JSON.stringify({name:spec.name, version:spec.version, files:entries.size, baseVersion:old.version,
  digests:Object.fromEntries([...entries].map(([key,bytes])=>[key,sha(bytes)]))}));
