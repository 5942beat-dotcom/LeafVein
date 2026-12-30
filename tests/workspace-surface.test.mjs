import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createContext, runInContext} from 'node:vm';
import {
  inspectTargetWindow, probeSession, revealWorkspace, surfaceProbe, waitForCodexProbe, watchProbe,
} from '../engine/scripts/workspace-surface.mjs';
import {
  createColdOpeningGate, earlyPayloadFor, inspectTargetWindow as injectorWindow, verifySession,
} from '../engine/scripts/injector.mjs';

const contract = JSON.parse(await readFile(new URL('../engine/assets/selectors.json', import.meta.url), 'utf8'));
const selector = key => contract.selectors.find(entry => entry.key === key).selector;
const main = 'app://-/index.html';
const home = selector('home-route');
const shell = selector('shell-main');
const sidebar = selector('left-panel');
const header = '[data-testid="app-shell-header-context-menu-surface"]';
const login = '#root button.text-onboarding-body';
const thread = shell + ' ' + selector('thread-surface');
const settings = [selector('settings-panel'), selector('appearance-radio'), '[data-testid="theme-preview"]'];

// Execute the same expressions sent through Runtime.evaluate, with synthetic
// DOM matches and a by-value result across the renderer boundary.
function fixture(url = main, selectors = [], framed = false) {
  const matches = new Set(selectors);
  const pending = new Set();
  const register = fn => { pending.add(fn); return fn; };
  const cancel = fn => pending.delete(fn);
  const window = {};
  window.self = window;
  window.top = framed ? {} : window;
  const node = {
    getBoundingClientRect: () => ({x:0, y:0, width:400, height:300}),
    querySelector: () => null,
  };
  const document = {
    documentElement: {getAttribute: () => null},
    visibilityState: 'visible',
    getElementById: () => null,
    querySelector: sel => matches.has(sel) ? node : null,
    querySelectorAll: sel => matches.has(sel) ? [node] : [],
    addEventListener: (_, fn) => register(fn),
    removeEventListener: (_, fn) => cancel(fn),
  };
  const context = createContext({
    document, window, location: new URL(url), URLSearchParams,
    innerWidth:800, innerHeight:600, getComputedStyle: () => ({opacity:'1'}),
    setTimeout:register, clearTimeout:cancel, setInterval:register, clearInterval:cancel,
  });
  const session = {
    closed:false,
    async evaluate(expression) {
      return structuredClone(runInContext(expression, context));
    },
    async send(method) {
      if (method === 'Browser.getWindowForTarget') return {windowId:1};
      if (method === 'Browser.getWindowBounds') return {bounds:{width:800,height:600,windowState:'normal'}};
      throw Error('Unexpected method ' + method);
    },
  };
  const boot = () => session.evaluate(earlyPayloadFor('window.installed = true', 'fixture'));
  return {session, matches, document, window, pending, boot};
}

test('home and shell markers authorize only supported desktop workspace URLs', async () => {
  for (const url of [main, main + '?initialRoute=%2F', main + '#home', 'app://codex/', 'app://codex/index.html?view=home']) {
    const page = fixture(url, [home]);
    const probe = await probeSession(page.session);
    assert.deepEqual(probe, {
      markers:{shell:false, sidebar:false, composer:false, main:true, thread:false, generic:false},
      excludedPetSurface:false, codex:true, onboarding:false,
    });
    assert.deepEqual(await page.session.evaluate(surfaceProbe()), probe);
    assert.deepEqual(await waitForCodexProbe(page.session), probe);
    await page.boot();
    assert.equal(page.window.installed, true);
    assert.equal(page.pending.size, 0);
  }
  assert.equal((await probeSession(fixture(main, [shell, sidebar]).session)).codex, true);
  for (const marker of [shell, sidebar, selector('composer-chrome')]) {
    assert.equal((await probeSession(fixture(main, [marker]).session)).codex, false);
  }
});

test('each settings anchor works without the shell and remains visible to verification', async () => {
  for (const anchor of settings) {
    const page = fixture(main, [anchor]);
    const probe = await probeSession(page.session);
    assert.equal(probe.codex, true);
    assert.equal(probe.onboarding, false);
    assert.equal(Object.values(probe.markers).some(Boolean), false);
    page.window.__CODEX_DREAM_SKIN_STATE__ = {scope:{level:'L0', baseState:'settings'}};
    const result = await verifySession(page.session, 'settings-page');
    assert.equal(result.settingsAnchor.visible, true);
    assert.equal(result.readiness.structurePass, true);
    assert.equal(result.readiness.nativeWindowPass, true);
    assert.equal(result.pass, false);
  }
});

test('a restored thread requires its header and main app, generic controls require branding', async () => {
  const controls = ['main, [role="main"]', 'textarea, [contenteditable="true"], [role="textbox"]'];
  for (const selectors of [[shell, thread], [header, selector('thread-surface')], controls, [header, controls[0]]]) {
    assert.equal((await probeSession(fixture(main, selectors).session)).codex, false);
  }
  const restored = await probeSession(fixture(main, [shell, thread, header]).session);
  assert.equal(restored.codex, true);
  assert.equal(restored.markers.thread, true);
  assert.equal((await probeSession(fixture('app://codex/', [shell, thread, header]).session)).codex, false);
  const branded = await probeSession(fixture(main, [header, ...controls]).session);
  assert.equal(branded.codex, true);
  assert.equal(branded.markers.generic, true);
});

test('empty documents wait for a genuine workspace and tolerate navigation errors', async t => {
  let now = 0;
  const delays = [];
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
    delays.push(ms);
    now += ms;
    fn();
  });
  const page = fixture();
  const empty = await probeSession(page.session);
  assert.equal(empty.codex, false);
  assert.equal(empty.onboarding, false);
  assert.equal(empty.excludedPetSurface, false);
  assert.deepEqual(await waitForCodexProbe(page.session), empty);
  assert.equal(now, 1800);
  assert.deepEqual(delays, Array(36).fill(50));
  delays.length = 0;
  let calls = 0;
  const changing = {async evaluate(expression) {
    calls++;
    if (calls === 1) throw Error('document replaced');
    if (calls === 2) now += 1750;
    if (calls === 3) page.matches.add(home);
    return page.session.evaluate(expression);
  }};
  assert.equal((await waitForCodexProbe(changing, 35000)).codex, true);
  assert.deepEqual(delays, [50, 200]);
  const closed = {closed:true, async evaluate() { throw Error('detached'); }};
  assert.equal(await waitForCodexProbe(closed), null);
  assert.deepEqual(delays, [50, 200]);
});

test('early registration can wait for a late home without installing on an empty page', async () => {
  const page = fixture();
  await page.boot();
  assert.equal(page.window.installed, undefined);
  assert.ok(page.pending.size > 0);
  page.matches.add(home);
  const install = [...page.pending][0];
  install();
  assert.equal(page.window.installed, true);
  assert.equal(page.pending.size, 0);
});

test('login defers installation and only the watcher dismisses an unadopted plate', async () => {
  const page = fixture(main, [login]);
  let dismissed = 0;
  const plate = {adopted:false, dismiss() { dismissed++; }};
  page.document[Symbol.for('leafvein.arrival.v1')] = plate;
  const probe = await probeSession(page.session);
  assert.equal(probe.onboarding, true);
  assert.equal(probe.codex, false);
  assert.equal(dismissed, 0);
  assert.deepEqual(await waitForCodexProbe(page.session), probe);
  assert.equal(dismissed, 1);
  plate.adopted = true;
  assert.deepEqual(await page.session.evaluate(watchProbe), probe);
  await page.boot();
  assert.equal(dismissed, 1);
  assert.equal(page.window.installed, undefined);
  assert.equal(page.pending.size, 0);
  for (const other of [fixture(main, [login, shell]), fixture('app://codex/', [login]), fixture(main, [login], true)]) {
    assert.equal((await probeSession(other.session)).onboarding, false);
  }
  const mounted = await probeSession(fixture(main, [login, home]).session);
  assert.equal(mounted.codex, true);
  assert.equal(mounted.onboarding, false);
});

test('pet routes win over workspace and login markers before early registration or cold arrival', async () => {
  const gate = createColdOpeningGate({enabled:true, native:true, now:() => 0});
  for (const url of [
    main + '?initialRoute=/avatar-overlay',
    main + '?initialRoute=%2Favatar-overlay%2Fwidget',
    'app://codex/?initialRoute=%2Favatar-overlay',
    'app://-/avatar-overlay-composition-surface.html',
  ]) {
    const page = fixture(url, [home, shell, sidebar, login]);
    const probe = await probeSession(page.session);
    assert.equal(probe.excludedPetSurface, true);
    assert.equal(probe.codex, false);
    assert.equal(probe.onboarding, false);
    assert.deepEqual(await waitForCodexProbe(page.session), probe);
    assert.equal((await probeSession(fixture(url, [login]).session)).onboarding, false);
    await page.boot();
    assert.equal(page.window.installed, undefined);
    assert.equal(Object.hasOwn(page.window, '__CODEX_DREAM_SKIN_EARLY_GENERATION__'), false);
    assert.equal(page.pending.size, 0);
    assert.equal(gate.appliesTo(url, false, 'leafvein'), false);
  }
  const similar = main + '?initialRoute=%2Favatar-overlay-settings';
  assert.equal((await probeSession(fixture(similar, [home]).session)).codex, true);
  assert.equal(gate.appliesTo(similar, false, 'leafvein'), true);
  assert.equal(gate.appliesTo('app://codex/', false, 'leafvein'), false);
});

test('other documents and embedded frames never register the early payload', async () => {
  for (const [url, framed] of [
    ['about:blank'], ['https://example.test/index.html'], ['app://-/viewer.html'],
    ['app://tools/index.html'], ['app://-/index.html.bak'], ['app://codex/other.html'], [main, true],
  ]) {
    const page = fixture(url, [home, shell, sidebar, header, thread, settings[0]], framed);
    const probe = await probeSession(page.session);
    assert.equal(probe.codex, false, url);
    assert.equal(probe.onboarding, false, url);
    assert.equal(probe.excludedPetSurface, false, url);
    await page.boot();
    assert.equal(page.window.installed, undefined);
    assert.equal(Object.hasOwn(page.window, '__CODEX_DREAM_SKIN_EARLY_GENERATION__'), false);
    assert.equal(page.pending.size, 0);
  }
});

test('the injector retains native window inspection and uses current bounds', async () => {
  assert.equal(injectorWindow, inspectTargetWindow);
  const calls = [];
  let bounds = {width:320, height:240};
  const session = {async send(method, params) {
    calls.push([method, params]);
    if (method === 'Browser.getWindowForTarget') {
      return {windowId:7, bounds:{width:800, height:600, windowState:'normal'}};
    }
    return {bounds};
  }};
  assert.deepEqual(await injectorWindow(session, 'bad/id'), {pass:false, bound:false, reason:'invalid-target-id'});
  assert.equal(calls.length, 0);
  assert.equal((await injectorWindow(session, 'page-1')).pass, true);
  assert.deepEqual(calls, [
    ['Browser.getWindowForTarget', {targetId:'page-1'}],
    ['Browser.getWindowBounds', {windowId:7}],
  ]);
  bounds = {width:319};
  assert.equal((await injectorWindow(session, 'page-1')).reason, 'window-bounds-too-small');
  bounds = {height:239};
  assert.equal((await injectorWindow(session, 'page-1')).reason, 'window-bounds-too-small');
  bounds = {windowState:'minimized'};
  assert.equal((await injectorWindow(session, 'page-1')).reason, 'window-not-visible');
  for (const windowState of ['maximized', 'fullscreen']) {
    bounds = {windowState};
    assert.equal((await injectorWindow(session, 'page-1')).pass, true);
  }
  const invalid = await injectorWindow({async send() { return {windowId:0}; }}, 'page-1');
  assert.equal(invalid.reason, 'invalid-window-binding');
});

test('only known unavailable native window errors allow renderer verification', async () => {
  for (const [cdpCode, reason, unsupported] of [
    [-32601, 'browser-window-api-unavailable', true],
    [-32000, 'browser-window-not-found', true],
    [-32001, 'target-window-unavailable', false],
  ]) {
    const session = {async send() { throw Object.assign(Error('synthetic failure'), {cdpCode}); }};
    assert.deepEqual(await inspectTargetWindow(session, 'page-1'), {pass:false, bound:false, unsupported, reason});
  }
});

test('tray recall uses only the unique original Codex desktop page and rechecks visibility',async()=>{
  const desktopUserAgent='Codex Desktop/26.1218.102019 (Windows NT 10.0; x64)';
  function make(url=main, framed=false, version=desktopUserAgent) {
    const page=fixture(url,[shell,sidebar],framed);
    page.document.hidden=true;
    page.window.electronBridge={windowType:'electron',desktopUserAgent:version};
    return page;
  }
  let count=0;
  const original=make();
  original.window.open=(...args)=>{
    ++count;
    assert.deepEqual(args,['https://chatgpt.com/codex/open-app?target=launch','_blank','noopener,noreferrer']);
    original.document.hidden=false;
  };
  assert.equal(await revealWorkspace([original.session,make().session]),false);
  assert.equal(count,0);
  assert.equal(await revealWorkspace([original.session]),true);
  assert.equal(await revealWorkspace([original.session]),true);
  assert.equal(count,1);
  for(const page of [make('https://example.invalid'),make(main+'?initialRoute=%2Favatar-overlay'),
    make('app://-/viewer.html'),make(main,true),make(main,false,'unverified')]){
    page.window.open=()=>assert.fail('no launch here');
    assert.equal(await revealWorkspace([page.session]),false);
  }
  const closed=make();
  closed.window.open=()=>{closed.session.closed=true};
  assert.equal(await revealWorkspace([closed.session]),false);
});
