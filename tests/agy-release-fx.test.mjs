import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const source = new URL('../agy/plugin/sidecars/opening/', import.meta.url);
const FX = '/*__DEW_FX__*/';
const RELEASE = '/*__DEW_RELEASE__*/';
const modes = ['short', 'full'];
const selections = ['ja', 'zh', 'en'].flatMap(voice => modes.map(mode => [voice, mode]));

// Load each fixture in a fresh process so neither the module cache nor user settings leak in.
const probe = `
  import assert from 'node:assert/strict';
  import {readFileSync} from 'node:fs';
  import {data, openingFile, settings} from './sidecars/opening/bridge.mjs';
  assert.equal(data, process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR);
  const pairs = JSON.parse(readFileSync(0, 'utf8'));
  const result = pairs === null ? settings() : pairs.map(([voice, mode]) => {
    const clip = openingFile(voice, mode);
    if (clip === null) return null;
    assert.equal(typeof clip.file, 'string');
    return clip.file;
  });
  process.stdout.write(JSON.stringify(result));
`;

function fixture(t, ...markers) {
  const sandbox = mkdtempSync(join(tmpdir(), 'agy-release-fx-'));
  t.after(() => rmSync(sandbox, {recursive: true, force: true, maxRetries: 3}));
  const base = realpathSync.native(sandbox);
  const plugin = join(base, 'plugin');
  const opening = join(plugin, 'sidecars', 'opening');
  const data = join(base, 'data');
  mkdirSync(opening, {recursive: true});
  mkdirSync(data);
  copyFileSync(new URL('layout-model.mjs', source), join(opening, 'layout-model.mjs'));
  let bridge = readFileSync(new URL('bridge.mjs', source), 'utf8');
  for (const marker of markers) {
    const parts = bridge.split(marker);
    assert.equal(parts.length, 2, `Expected one ${marker} marker in bridge.mjs`);
    assert.match(parts[0], /\bfalse\s*$/, `Expected false before ${marker}`);
    bridge = parts[0].replace(/\bfalse(?=\s*$)/, 'true') + marker + parts[1];
  }
  writeFileSync(join(opening, 'bridge.mjs'), bridge);

  function inspect(pairs) {
    return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '--eval', probe], {
      cwd: plugin,
      env: {ANTIGRAVITY_EXECUTABLE_DATA_DIR: data},
      input: JSON.stringify(pairs),
      encoding: 'utf8',
      timeout: 15000,
      windowsHide: true
    }));
  }
  return {
    media: join(plugin, 'media'),
    openings: (pairs = selections) => inspect(pairs),
    settings(saved) {
      if (saved !== undefined) writeFileSync(join(data, 'settings.json'), JSON.stringify(saved));
      return inspect(null);
    }
  };
}

function writeClips(media, ...folders) {
  const bytes = Buffer.alloc(96);
  bytes.writeUInt32BE(24, 0);
  bytes.write('ftypisom', 4, 'ascii');
  for (const folder of folders) {
    const directory = join(media, folder);
    mkdirSync(directory, {recursive: true});
    for (const mode of modes) writeFileSync(join(directory, mode + '.mp4'), bytes);
  }
}

test('FX resolves both cuts at the media root for every voice, even with localized copies', t => {
  const {media, openings} = fixture(t, FX, RELEASE);
  const expected = selections.map(([, mode]) => join(media, mode + '.mp4'));
  writeClips(media, '');
  assert.deepEqual(openings(), expected);
  writeClips(media, 'zh', 'en');
  assert.deepEqual(openings(), expected);
});

test('FX rejects unknown voices, non-film modes and path-like selections', t => {
  const {media, openings} = fixture(t, FX);
  writeClips(media, '', 'zh', 'en', 'fr');
  const invalid = [
    ['fr', 'short'], ['JA', 'full'], ['', 'short'], [null, 'full'],
    ['.', 'short'], ['../media', 'full'], [['zh'], 'short'],
    ['ja', 'off'], ['zh', 'trace'], ['en', 'SHORT'], ['ja', null],
    ['zh', './short'], ['en', '../media/full'], ['ja', 'zh/short'], ['en', ['full']]
  ];
  assert.deepEqual(openings(invalid), invalid.map(() => null));
});

test('FX never substitutes localized clips for missing, truncated or corrupt root files', t => {
  const {media, openings} = fixture(t, FX, RELEASE);
  writeClips(media, 'zh', 'en');
  const unavailable = selections.map(() => null);
  assert.deepEqual(openings(), unavailable);

  const truncated = Buffer.alloc(16);
  truncated.write('ftyp', 4, 'ascii');
  for (const invalid of [truncated, Buffer.alloc(96)]) {
    for (const mode of modes) writeFileSync(join(media, mode + '.mp4'), invalid);
    assert.deepEqual(openings(), unavailable);
  }
});

for (const [edition, markers] of [['source', []], ['release', [RELEASE]]]) {
  test(`Trilingual ${edition} keeps Japanese at root and Chinese and English in their own directories`, t => {
    const {media, openings} = fixture(t, ...markers);
    writeClips(media, '', 'zh', 'en');
    assert.deepEqual(openings(), selections.map(([voice, mode]) =>
      join(media, voice === 'ja' ? '' : voice, mode + '.mp4')));
  });
}

for (const [edition, markers] of [['trilingual', [RELEASE]], ['FX', [FX, RELEASE]]]) {
  test(`${edition} release starts muted and preserves saved voice, zero reminder volumes and explicit sound`, t => {
    const {settings} = fixture(t, ...markers);
    assert.equal(settings().muted, true);

    const legacy = settings({voice: 'zh', muted: true, volume: 1, whisperVolume: 0, ext: {completionVolume: 0}});
    assert.equal(legacy.voice, 'zh');
    assert.equal(legacy.volume, 1);
    assert.equal(legacy.muted, true);
    assert.equal(legacy.whisperVolume, 0);
    assert.equal(legacy.ext.completionVolume, 0);

    const audible = settings({voice: 'en', muted: false, effectsAudio: {muted: false}, volume: 65});
    assert.equal(audible.voice, 'en');
    assert.equal(audible.muted, false);
    assert.equal(audible.volume, 65);
  });
}
test('effect sounds cannot consent to voice playback, and app settings still round-trip', async t => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'dew-editions-')));
  t.after(() => rmSync(root, {recursive:true, force:true, maxRetries:3}));
  const switches = p => [p.muted, p.whispers, p.ext.completionSound];
  function edition(quiet, patch = {}) {
    const dest = join(root, 'sidecars', 'opening');
    mkdirSync(dest, {recursive:true});
    copyFileSync(new URL('layout-model.mjs', source), join(dest, 'layout-model.mjs'));
    const bridge = readFileSync(new URL('bridge.mjs', source), 'utf8')
      .replace('false '+FX, String(quiet)).replace('false '+RELEASE, 'true');
    writeFileSync(join(dest, 'bridge.mjs'), bridge);
    const code = `
      import {settings,store} from './sidecars/opening/bridge.mjs';
      const prefs=settings();
      const patch=JSON.parse(process.argv[1]);
      const next={...prefs,...patch,ext:{...prefs.ext,...patch.ext}};
      store('settings', next);
      process.stdout.write(JSON.stringify(settings()));
    `;
    return JSON.parse(execFileSync(process.execPath, ['--input-type=module','-e',code,JSON.stringify(patch)],{
      cwd:root,env:{ANTIGRAVITY_EXECUTABLE_DATA_DIR:root},encoding:'utf8',windowsHide:true,timeout:15000
    }));
  }
  const on = {muted:false,whispers:true,ext:{completionSound:true}};
  assert.deepEqual(switches(edition(true,{...on,look:'dark'})),[false,true,true]);
  const firstVoice=edition(false,{voice:'en'});
  assert.deepEqual(switches(firstVoice),[true,false,false]);
  assert.equal(firstVoice.look,'dark');
  assert.deepEqual(switches(edition(true)),[false,true,true]);
  const previous=edition(false,{...on,voice:'zh',whisperVolume:0});
  assert.deepEqual(switches(previous),[false,true,true]);
  const fx=edition(true,{muted:true,whispers:false,ext:{completionSound:false}});
  assert.deepEqual(switches(fx),[true,false,false]);
  assert.equal(fx.voice,'zh');
  assert.equal(fx.whisperVolume,0);
  assert.deepEqual(switches(edition(false)),[false,true,true]);
  const legacy=JSON.parse(readFileSync(join(root,'settings.json'),'utf8'));
  assert.deepEqual(switches(legacy),[false,true,true]);
  const lockedTest=`
    import fs from 'node:fs';
    import assert from 'node:assert/strict';
    import {store,settings} from './sidecars/opening/bridge.mjs';
    const original=fs.readFileSync;
    fs.readFileSync=()=>{throw Object.assign(new Error('locked'),{code:'EBUSY'})};
    const fallback=settings();
    fs.readFileSync=original;
    assert.equal(fallback.muted,true);
    assert.throws(()=>store('settings',fallback),/Reload settings/);
    assert.equal(settings().voice,'zh');
  `;
  execFileSync(process.execPath,['--input-type=module','-e',lockedTest],{
    cwd:root,env:{ANTIGRAVITY_EXECUTABLE_DATA_DIR:root},windowsHide:true,timeout:15000
  });
  assert.deepEqual(JSON.parse(readFileSync(join(root,'settings.json'),'utf8')),legacy);
  const corrupt=Buffer.from('{"muted":false,"voice":"ja",');
  writeFileSync(join(root,'settings.json'),corrupt);
  const recovered=edition(true,{look:'dark'});
  assert.equal(recovered.look,'dark');
  assert.deepEqual(switches(recovered),[true,false,false]);
  const broken=readdirSync(root).filter(f=>f.startsWith('settings.json.invalid-'));
  assert.equal(broken.length,1);
  assert.deepEqual(readFileSync(join(root,broken[0])),corrupt);
  assert.deepEqual(switches(edition(false)),[true,false,false]);
});
