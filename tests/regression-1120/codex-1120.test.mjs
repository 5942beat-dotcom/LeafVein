import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {decodeStderr, isScriptBlocked, locationRequest} from '../../engine/scripts/location.mjs';
import {attemptColdArrival, createColdOpeningGate} from '../../engine/scripts/injector.mjs';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\r/g, '');

test('C-01: location script block classifier distinguishes strong policy evidence from generic errors', async () => {
  assert.equal(isScriptBlocked('PSSecurityException: running scripts is disabled on this system'), true);
  assert.equal(isScriptBlocked('File C:\\Test\\LocationDialog.ps1 is not digitally signed.'), true);
  assert.equal(isScriptBlocked('AuthorizationManager check failed.'), true);
  assert.equal(isScriptBlocked('无法加载文件 LocationDialog.ps1，因为在此系统上禁止运行脚本。'), true);
  assert.equal(isScriptBlocked('未对文件 C:\\Test\\LocationDialog.ps1 进行数字签名。'), true);
  // 1207: PowerShell 5.1 hard-wraps strong evidence across CRLF/LF depending on path length.
  assert.equal(isScriptBlocked('无法加载文件 Desktop.ps1，因为在此系统上禁止运\r\n行脚本。\r\n    + CategoryInfo : SecurityError: (:) [], ParentContainsErrorRecordException\r\n    + FullyQualifiedErrorId : UnauthorizedAccess'), true);
  assert.equal(isScriptBlocked('无法加载文件 Desktop.ps1，因为在此系统上禁止运行脚\r\n本。'), true);
  assert.equal(isScriptBlocked('无法加载文件 Desktop.ps1，因为在此系统上禁止运\n行脚本。'), true);
  assert.equal(isScriptBlocked('File C:\\a\\b.ps1 cannot be loaded because running scri\r\npts is disabled on this system.'), true);
  assert.equal(isScriptBlocked('File C:\\a\\b.ps1 cannot be loaded because running scripts\r\nis disabled on this system.'), true);
  assert.equal(isScriptBlocked('File C:\\a\\b.ps1 cannot be loaded because running\nscripts is\ndisabled.'), true);
  assert.equal(isScriptBlocked('The file C:\\a\\b.ps1 is not digi\r\ntally\nsigned.'), true);
  assert.equal(isScriptBlocked('PSSecur\r\nityException'), true);
  assert.equal(isScriptBlocked('未对文件 C:\\very\\long\r\npath\\LocationDialog.ps1 进\r\n行数字签名。'), true);
  assert.equal(isScriptBlocked('CategoryInfo : SecurityError: (:) [], ParentContainsErrorRecordException\r\nFullyQualifiedErrorId : UnauthorizedAccess'), false);
  assert.equal(isScriptBlocked('SecurityError'), false);
  assert.equal(isScriptBlocked('execution\r\npolicy'), false);
  assert.equal(isScriptBlocked('远程\r\n文件'), false);
  assert.equal(isScriptBlocked('System.UnauthorizedAccessException: Access to the path C:\\Test\\out.txt is denied.'), false);
  assert.equal(isScriptBlocked('UnauthorizedAccess'), false);
  assert.equal(isScriptBlocked('无法读取远程文件'), false);
  assert.equal(isScriptBlocked('execution policy'), false);
  assert.equal(isScriptBlocked('执行策略'), false);
  assert.equal(isScriptBlocked('some unrelated crash'), false);
  assert.equal(isScriptBlocked(''), false);

  // Decode UTF-8 BOM and non-UTF-8 prefix buffers without dropping ASCII policy evidence.
  const utf8Bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('PSSecurityException', 'utf8')]);
  assert.equal(decodeStderr(utf8Bom), 'PSSecurityException');
  const legacyBytes = Buffer.concat([Buffer.from([0xce, 0xde, 0xb7, 0xa8]), Buffer.from(' PSSecurityException', 'ascii')]);
  assert.equal(isScriptBlocked(decodeStderr(legacyBytes)), true);

  const id = 'cd'.repeat(12);
  const results = [];
  const page = {
    document: {hidden: false, hasFocus: () => true},
    navigator: {userActivation: {isActive: true}},
    location: {protocol: 'app:', host: '-', pathname: '/index.html'},
    ticket: {id, dark: false}
  };
  const loc = {
    take(){ const v = page.ticket; page.ticket = null; return v; },
    finish(reqId, val){ if (reqId !== id) return false; results.push(structuredClone(val)); return true; }
  };
  page.window = {__CODEX_DREAM_SKIN_STATE__: {opening: {location: loc}}};
  page.window.top = page.window;
  const session = new EventEmitter();
  session.ws = new EventTarget();
  session.evaluate = async expr => vm.runInNewContext(expr, page);
  await locationRequest(session, 'fixed', async () => ({status: 'blocked'})).request();
  assert.deepEqual(results, [{status: 'waiting'}, {status: 'blocked'}]);
});

// Public links must still work while the next Windows build is under review.
function stableVersion() {
  const home = read('../../README.md');
  const stable = home.match(/<strong>叶脉 · Codex · (\d+\.\d+\.\d+)<\/strong>/);
  assert.ok(stable, 'missing public Windows version');
  assert.ok(home.includes('/releases/tag/v' + stable[1] + '"'), 'missing matching release page');
  return stable[1];
}

test('C-02: a build ahead of the public release is explicitly marked as unpublished', () => {
  const build = read('../../tools/build.ps1').match(/\[string\]\$Version\s*=\s*'(\d+\.\d+\.\d+)'/);
  assert.ok(build, 'missing Windows build version');
  assert.ok(read('../../docs/development.md').includes('脚本默认构建版本为 `' + build[1] + '`'));
  if (build[1] !== stableVersion()) {
    assert.ok(read('../../README.md').includes('**' + build[1] + '（未发布）**'));
  }
});

test('C-02: the public homepage offers both current EXEs and both workspace previews', () => {
  const page = read('../../README.md');
  const version = stableVersion();
  for (const [name, suffix, label] of [['voice', '-Voice', '三语版'], ['download', '', '纯音效版']]) {
    const href = `https://github.com/5942beat-dotcom/LeafVein/releases/download/v${version}/LeafVein-${version}${suffix}-win-x64.exe`;
    assert.ok(page.includes('<a href="' + href + '"><img src="docs/' + name + '.svg" width="154" alt="下载' + label + ' EXE">'));
    const svg = read('../../docs/' + name + '.svg');
    assert.match(svg, /width="154"\s+height="46"/);
    assert.ok(svg.includes('下载' + label + ' EXE'));
    assert.match(read('../../docs/' + name + '-dark.svg'), /width="154"\s+height="46"/);
  }
  assert.ok(page.includes('](docs/workspace.png)'));
  assert.ok(page.includes('](docs/workspace-dark.png)'));
});

test('C-06: layout editor handles Meta and Ctrl shortcuts and preserves number input undo', () => {
  const layout = read('../../studio/layout.js');
  const start = layout.indexOf('  function keys(e){');
  const end = layout.indexOf('\n  dialog.addEventListener', start);
  assert.ok(start > 0 && end > start);
  assert.match(layout.slice(start, end), /e\.ctrlKey\|\|e\.metaKey/);
  const events = [];
  const root = {activeElement: null};
  const dialog = {open: true};
  const ctx = {
    root, dialog, main: {isConnected: true}, document: {querySelector: () => null},
    editing: null, arrows: {},
    enable: () => events.push('enable'),
    close: save => events.push(save ? 'save' : 'cancel'),
    rewind: forward => events.push(forward ? 'redo' : 'undo'),
    commitEdit: () => events.push('commit'),
    choose: () => events.push('choose'),
    nudge: () => events.push('nudge')
  };
  const keys = vm.runInNewContext(layout.slice(start, end) + '\nkeys', ctx);
  const dispatch = props => {
    let prevented = false, stopped = false;
    keys({
      isComposing: false, defaultPrevented: false, ctrlKey: false, metaKey: false,
      altKey: false, shiftKey: false, repeat: false, key: '', code: '',
      preventDefault: () => { prevented = true; },
      stopImmediatePropagation: () => { stopped = true; },
      ...props
    });
    return {prevented, stopped};
  };
  assert.equal(dispatch({metaKey: true, key: 'Enter'}).prevented, true);
  assert.equal(dispatch({metaKey: true, code: 'KeyZ'}).prevented, true);
  assert.equal(dispatch({metaKey: true, shiftKey: true, code: 'KeyZ'}).prevented, true);
  assert.equal(dispatch({ctrlKey: true, key: 'Enter'}).prevented, true);
  assert.deepEqual(events, ['save', 'undo', 'redo', 'save']);

  // Keep native undo while actively editing a number input.
  ctx.editing = {key: 'logo'};
  root.activeElement = {tagName: 'INPUT', type: 'number', blur: () => events.push('blur')};
  assert.equal(dispatch({metaKey: true, code: 'KeyZ'}).prevented, false);
  assert.equal(dispatch({key: 'Enter'}).prevented, true);
  assert.deepEqual(events.slice(-2), ['commit', 'blur']);
});

test('C-08: cold opening gate retries once on plate failure within window and protects onboarding', () => {
  let now = 1000;
  const mainUrl = 'app://-/index.html';
  const gate = createColdOpeningGate({enabled: true, port: 9437, now: () => now, windowMs: 10000, maxPlateRetries: 1});
  // Avatar overlay is never claimed.
  assert.equal(gate.tryBegin('app://-/index.html?initialRoute=/avatar-overlay', false, 'leafvein'), false);
  // First attempt fails before showing plate -> one bounded retry allowed.
  assert.equal(gate.tryBegin(mainUrl, false, 'leafvein'), true);
  assert.equal(gate.tryBegin(mainUrl, false, 'leafvein'), false); // concurrent window blocked
  assert.equal(gate.recordFailure(), true);
  now += 2000;
  assert.equal(gate.tryBegin(mainUrl, false, 'leafvein'), true);
  gate.markSettled();
  assert.equal(gate.tryBegin(mainUrl, false, 'leafvein'), false); // never plays twice

  // Second failure exceeds retry budget.
  const g2 = createColdOpeningGate({enabled: true, port: 9437, now: () => now, windowMs: 10000, maxPlateRetries: 1});
  assert.equal(g2.tryBegin(mainUrl, false, 'leafvein'), true);
  assert.equal(g2.recordFailure(), true);
  assert.equal(g2.tryBegin(mainUrl, false, 'leafvein'), true);
  assert.equal(g2.recordFailure(), false);
  assert.equal(g2.tryBegin(mainUrl, false, 'leafvein'), false);

  // Past original 10 s window does not retry.
  const g3 = createColdOpeningGate({enabled: true, port: 9437, now: () => now, windowMs: 10000, maxPlateRetries: 1});
  assert.equal(g3.tryBegin(mainUrl, false, 'leafvein'), true);
  now += 10001;
  assert.equal(g3.recordFailure(), false);

  // Onboarding permanently yields.
  const g4 = createColdOpeningGate({enabled: true, port: 9437, now: () => now, windowMs: 10000, maxPlateRetries: 1});
  assert.equal(g4.tryBegin(mainUrl, false, 'leafvein'), true);
  g4.markOnboarding();
  assert.equal(g4.tryBegin(mainUrl, false, 'leafvein'), false);
});

function makeMockSession({
  onboarding = false,
  hidden = false,
  focused = true,
  seen = false,
  plateResult = true,
  onWatchProbe = null,
  onStateProbe = null
} = {}){
  const state = {onboarding, hidden, focused, seen, suppressed: false, plates: 0, closed: false, watchProbes: 0, stateProbes: 0};
  return {
    state,
    get closed(){ return state.closed; },
    async evaluate(expr){
      if (expr.includes('document[Symbol.for("leafvein.intro.v1")] = true')) {
        state.seen = true;
        state.suppressed = true;
        return true;
      }
      if (expr.includes('Boolean(document[Symbol.for("leafvein.intro.v1")]||document[Symbol.for("leafvein.arrival.v1")])')) {
        return state.seen;
      }
      if (expr.includes('focused:')) {
        state.stateProbes++;
        if (onStateProbe) return onStateProbe(state.stateProbes, state);
        return {hidden: state.hidden, focused: state.focused, seen: state.seen};
      }
      if (expr.includes('PLATE_CODE')) {
        state.plates++;
        if (plateResult instanceof Error) throw plateResult;
        return plateResult;
      }
      state.watchProbes++;
      if (onWatchProbe) return onWatchProbe(state.watchProbes, state);
      return {codex: false, onboarding: state.onboarding, excludedPetSurface: false};
    }
  };
}

test('C-08: attemptColdArrival retries same window, blocks rival window, and enforces 10s deadline & host state', async () => {
  const mainUrl = 'app://-/index.html';

  // 1. Single window: first loadArrival fails, retries once on same window and plays once.
  let now1 = 1000, loads1 = 0, opens1 = 0;
  const gate1 = createColdOpeningGate({enabled: true, port: 9437, now: () => now1, windowMs: 10000, maxPlateRetries: 1});
  const s1 = makeMockSession();
  const r1 = await attemptColdArrival({
    session: s1, target: {id: 'win-1', url: mainUrl}, coldGate: gate1,
    loadArrivalFn: async () => (++loads1 === 1 ? null : 'PLATE_CODE'),
    sendOpeningFn: async () => { opens1++; },
    sleep: async ms => { now1 += ms; }
  });
  assert.deepEqual(r1, {status: 'shown', first: true});
  assert.equal(loads1, 2);
  assert.equal(s1.state.plates, 1);
  assert.equal(opens1, 1);

  // 2. Concurrent second window cannot steal window 1's retry.
  let now2 = 1000, loads2a = 0, loads2b = 0, opens2a = 0, opens2b = 0;
  const gate2 = createColdOpeningGate({enabled: true, port: 9437, now: () => now2, windowMs: 10000, maxPlateRetries: 1});
  const w1 = makeMockSession(), w2 = makeMockSession();
  let r2b;
  const r2a = await attemptColdArrival({
    session: w1, target: {id: 'win-1', url: mainUrl}, coldGate: gate2,
    loadArrivalFn: async () => (++loads2a === 1 ? null : 'PLATE_CODE'),
    sendOpeningFn: async () => { opens2a++; },
    sleep: async ms => {
      now2 += ms;
      r2b = await attemptColdArrival({
        session: w2, target: {id: 'win-2', url: mainUrl}, coldGate: gate2,
        loadArrivalFn: async () => { loads2b++; return 'PLATE_CODE'; },
        sendOpeningFn: async () => { opens2b++; },
        sleep: async () => {}
      });
    }
  });
  assert.deepEqual(r2a, {status: 'shown', first: true});
  assert.deepEqual(r2b, {status: 'not-claimed', first: false});
  assert.equal(loads2b, 0);
  assert.equal(opens2a, 1);
  assert.equal(opens2b, 0);

  // 3. First read delayed to 10,100 ms does NOT play and suppresses late opening.
  let now3 = 1000, opens3 = 0;
  const gate3 = createColdOpeningGate({enabled: true, port: 9437, now: () => now3, windowMs: 10000, maxPlateRetries: 1});
  const s3 = makeMockSession();
  const r3 = await attemptColdArrival({
    session: s3, target: {id: 'win-1', url: mainUrl}, coldGate: gate3,
    loadArrivalFn: async () => { now3 += 10100; return 'PLATE_CODE'; },
    sendOpeningFn: async () => { opens3++; },
    sleep: async () => {}
  });
  assert.deepEqual(r3, {status: 'expired', first: false});
  assert.equal(s3.state.plates, 0);
  assert.equal(opens3, 0);
  assert.equal(s3.state.suppressed, true);

  // 4. Losing focus before or during read suppresses popup without evaluating plate.
  let now4 = 1000;
  const gate4 = createColdOpeningGate({enabled: true, port: 9437, now: () => now4, windowMs: 10000, maxPlateRetries: 1});
  const s4 = makeMockSession();
  const r4 = await attemptColdArrival({
    session: s4, target: {id: 'win-1', url: mainUrl}, coldGate: gate4,
    loadArrivalFn: async () => { s4.state.focused = false; return 'PLATE_CODE'; },
    sendOpeningFn: async () => { throw Error('should not send'); },
    sleep: async () => {}
  });
  assert.deepEqual(r4, {status: 'unfocused', first: false});
  assert.equal(s4.state.plates, 0);
  assert.equal(s4.state.suppressed, true);

  // 5. Onboarding permanently yields.
  let now5 = 1000;
  const gate5 = createColdOpeningGate({enabled: true, port: 9437, now: () => now5, windowMs: 10000, maxPlateRetries: 1});
  const s5 = makeMockSession({onboarding: true});
  const r5 = await attemptColdArrival({
    session: s5, target: {id: 'win-1', url: mainUrl}, coldGate: gate5,
    loadArrivalFn: async () => 'PLATE_CODE',
    sendOpeningFn: async () => { throw Error('should not send'); },
    sleep: async () => {}
  });
  assert.deepEqual(r5, {status: 'onboarding', first: false});
  assert.equal(gate5.state().claimed, true);

  // 6. Already played/skipped does not evaluate plate.
  let now6 = 1000;
  const gate6 = createColdOpeningGate({enabled: true, port: 9437, now: () => now6, windowMs: 10000, maxPlateRetries: 1});
  const s6 = makeMockSession({seen: true});
  const r6 = await attemptColdArrival({
    session: s6, target: {id: 'win-1', url: mainUrl}, coldGate: gate6,
    loadArrivalFn: async () => { throw Error('should not load'); },
    sendOpeningFn: async () => { throw Error('should not send'); },
    sleep: async () => {}
  });
  assert.deepEqual(r6, {status: 'already-shown', first: false});

  // 7. Exhausted retries settle gate and suppress late opening so theme still attaches cleanly.
  let now7 = 1000, loads7 = 0;
  const gate7 = createColdOpeningGate({enabled: true, port: 9437, now: () => now7, windowMs: 10000, maxPlateRetries: 1});
  const s7 = makeMockSession();
  const r7 = await attemptColdArrival({
    session: s7, target: {id: 'win-1', url: mainUrl}, coldGate: gate7,
    loadArrivalFn: async () => { loads7++; return null; },
    sendOpeningFn: async () => { throw Error('should not send'); },
    sleep: async ms => { now7 += ms; }
  });
  assert.deepEqual(r7, {status: 'failed', first: false});
  assert.equal(loads7, 2);
  assert.equal(gate7.state().claimed, true);
  assert.equal(s7.state.suppressed, true);

  // 8. Fast-boot (plate returns false) stays eligible for attachOpening without setting seen.
  let now8 = 1000, opens8 = 0;
  const gate8 = createColdOpeningGate({enabled: true, port: 9437, now: () => now8, windowMs: 10000, maxPlateRetries: 1});
  const s8 = makeMockSession({plateResult: false});
  const r8 = await attemptColdArrival({
    session: s8, target: {id: 'win-1', url: mainUrl}, coldGate: gate8,
    loadArrivalFn: async () => 'PLATE_CODE',
    sendOpeningFn: async () => { opens8++; },
    sleep: async () => {}
  });
  assert.deepEqual(r8, {status: 'skipped', first: true});
  assert.equal(opens8, 0);
  assert.equal(s8.state.suppressed, false);

  // 9. Second watchProbe delayed past 10 s deadline must NOT play and must suppress late opening.
  let now9 = 1000, opens9 = 0;
  const gate9 = createColdOpeningGate({enabled: true, port: 9437, now: () => now9, windowMs: 10000, maxPlateRetries: 1});
  const s9 = makeMockSession({
    onWatchProbe: n => {
      if (n === 2) now9 += 10100;
      return {codex: false, onboarding: false, excludedPetSurface: false};
    }
  });
  const r9 = await attemptColdArrival({
    session: s9, target: {id: 'win-1', url: mainUrl}, coldGate: gate9,
    loadArrivalFn: async () => 'PLATE_CODE',
    sendOpeningFn: async () => { opens9++; },
    sleep: async () => {}
  });
  assert.deepEqual(r9, {status: 'expired', first: false});
  assert.equal(s9.state.plates, 0);
  assert.equal(opens9, 0);
  assert.equal(s9.state.suppressed, true);

  // 10. Second coldArrivalStateExpr delayed past 10 s deadline must NOT play and must suppress late opening.
  let now10 = 1000, opens10 = 0;
  const gate10 = createColdOpeningGate({enabled: true, port: 9437, now: () => now10, windowMs: 10000, maxPlateRetries: 1});
  const s10 = makeMockSession({
    onStateProbe: (n, st) => {
      if (n === 2) now10 += 10100;
      return {hidden: st.hidden, focused: st.focused, seen: st.seen};
    }
  });
  const r10 = await attemptColdArrival({
    session: s10, target: {id: 'win-1', url: mainUrl}, coldGate: gate10,
    loadArrivalFn: async () => 'PLATE_CODE',
    sendOpeningFn: async () => { opens10++; },
    sleep: async () => {}
  });
  assert.deepEqual(r10, {status: 'expired', first: false});
  assert.equal(s10.state.plates, 0);
  assert.equal(opens10, 0);
  assert.equal(s10.state.suppressed, true);

  // 11. Second watchProbe returning null conservatively settles without playing.
  let now11 = 1000, opens11 = 0;
  const gate11 = createColdOpeningGate({enabled: true, port: 9437, now: () => now11, windowMs: 10000, maxPlateRetries: 1});
  const s11 = makeMockSession({
    onWatchProbe: n => (n === 2 ? null : {codex: false, onboarding: false, excludedPetSurface: false})
  });
  const r11 = await attemptColdArrival({
    session: s11, target: {id: 'win-1', url: mainUrl}, coldGate: gate11,
    loadArrivalFn: async () => 'PLATE_CODE',
    sendOpeningFn: async () => { opens11++; },
    sleep: async () => {}
  });
  assert.deepEqual(r11, {status: 'unknown-state', first: false});
  assert.equal(s11.state.plates, 0);
  assert.equal(opens11, 0);
  assert.equal(s11.state.suppressed, true);
  assert.equal(gate11.state().claimed, true);

  // 12. Second coldArrivalStateExpr throwing conservatively settles without playing.
  let now12 = 1000, opens12 = 0;
  const gate12 = createColdOpeningGate({enabled: true, port: 9437, now: () => now12, windowMs: 10000, maxPlateRetries: 1});
  const s12 = makeMockSession({
    onStateProbe: (n, st) => {
      if (n === 2) throw Error('state probe lost');
      return {hidden: st.hidden, focused: st.focused, seen: st.seen};
    }
  });
  const r12 = await attemptColdArrival({
    session: s12, target: {id: 'win-1', url: mainUrl}, coldGate: gate12,
    loadArrivalFn: async () => 'PLATE_CODE',
    sendOpeningFn: async () => { opens12++; },
    sleep: async () => {}
  });
  assert.deepEqual(r12, {status: 'unknown-state', first: false});
  assert.equal(s12.state.plates, 0);
  assert.equal(opens12, 0);
  assert.equal(s12.state.suppressed, true);
  assert.equal(gate12.state().claimed, true);

  // 13. Normal warm-up window (codex: false, onboarding: false) still shows plate once without retrying.
  let now13 = 1000, loads13 = 0, opens13 = 0;
  const gate13 = createColdOpeningGate({enabled: true, port: 9437, now: () => now13, windowMs: 10000, maxPlateRetries: 1});
  const s13 = makeMockSession();
  const r13 = await attemptColdArrival({
    session: s13, target: {id: 'win-1', url: mainUrl}, coldGate: gate13,
    loadArrivalFn: async () => { loads13++; return 'PLATE_CODE'; },
    sendOpeningFn: async () => { opens13++; },
    sleep: async () => {}
  });
  assert.deepEqual(r13, {status: 'shown', first: true});
  assert.equal(loads13, 1);
  assert.equal(s13.state.plates, 1);
  assert.equal(opens13, 1);
});

test('C-09: custom wallpaper and retry state force compact card background in whispers', () => {
  const whispers = read('../../studio/whispers.js');
  const start = whispers.indexOf('  let compact=');
  const end = whispers.indexOf('  function describe()', start);
  assert.ok(start > 0 && end > start);
  const attrs = new Map();
  const note = {
    style: '',
    toggleAttribute(k, v){ if (v) attrs.set(k, true); else attrs.delete(k); },
    getAttribute(k){ return k === 'style' ? this.style : null; },
    setAttribute(k, v){ if (k === 'style') this.style = v; }
  };
  const retry = {hidden: true};
  const run = (custom) => {
    const scope = vm.createContext({
      custom, note, retry, menu: {open: false}, ui: {dialog: {open: false}},
      room: false, describe: () => {}, blocked: () => false, resume: () => {}, suspend: () => {}
    });
    const api = vm.runInContext(
      whispers.slice(start, end) + '\n({anchor, place, position})',
      scope
    );
    api.anchor(18, 17, 1600, false);
    api.place({compact: false, w: 1600, h: 900, left: 0, top: 0, scale: 1},
      {show: true, missing: false, opacity: 1, width: 320, height: 600, left: 1240, top: 100});
    return api;
  };
  run(false);
  assert.equal(attrs.has('data-compact'), false);
  // Autoplay denied retry forces card background even on wide built-in print.
  const builtIn = run(false);
  retry.hidden = false;
  builtIn.position();
  assert.equal(attrs.has('data-compact'), true);
  // Reset for custom wallpaper check.
  retry.hidden = true;
  attrs.clear();
  run(true);
  assert.equal(attrs.has('data-compact'), true);

  // Check renderer & settings pass custom flag through.
  assert.match(read('../../engine/assets/renderer-inject.js'), /custom:customWallpaper/);
  assert.match(read('../../studio/settings.js'), /custom=false/);
});

test('C-12: both current downloads share one release and preserve historical license evidence', () => {
  const dev = read('../../docs/development.md');
  const home = read('../../README.md');
  const version = stableVersion();
  for (const dir of ['', 'editions/Effects/', 'editions/Trilingual/']) {
    const notices = read('../../' + dir + 'THIRD_PARTY_NOTICES.md');
    assert.match(notices, /releases\/tag\/v0\.4\.0-beta\.3-license\)/);
    assert.match(notices, /legal\/leafvein-mit\.txt/);
    assert.match(notices, /tree\/v0\.4\.0-beta\.3\)/);
    assert.doesNotMatch(notices, /releases\/tag\/v0\.4\.0-beta\.[123](?:-jp)?\)|beta\.3-license-jp/);
  }
  for (const edition of ['', '-Voice']) {
    assert.ok(home.includes(`/releases/download/v${version}/LeafVein-${version}${edition}-win-x64.zip`));
  }
  for (const [, tag] of home.matchAll(/\/releases\/download\/v([^/]+)\//g)) {
    assert.equal(tag, version);
  }
  assert.ok(dev.includes(`/blob/v${version}/tools/whispers.mjs`));
  assert.ok(dev.includes(`/blob/v${version}/studio/workspace-reminders.js`));
  assert.match(read('../../docs/guide.md'), /v0\.3\.0-beta\.1/);
});
