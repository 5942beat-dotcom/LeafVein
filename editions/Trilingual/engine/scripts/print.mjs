// Both the studio and the desktop render the same print and meter.
import fs from 'node:fs/promises';
import path from 'node:path';
import pngLayout from '../../studio/layout-png.cjs';
import { openingModes } from './opening.mjs';
import { loadAlertLanguages } from './completion-voices.mjs';
import { loadThemeSlotSummary } from './theme-slot-summary.mjs';
import { lintThemeRepository } from './theme-lint.mjs';

// A cold document can show the seal or receive its one selected film while
// the workspace boots. No desktop bindings, layout or usage data run here.
export async function loadArrival(root) {
  const modes=await openingModes(root);
  const [base,controls,ui,settings,completion,framing,movie,cities,solar,appearanceMode]=await Promise.all(
    ['layout.css','settings.css','layout-ui.js','settings.js','completion-alert.js','framing.js','movie.js','cities.js','solar.js','appearance-mode.js'].map(file=>
      fs.readFile(path.join(root,'..','studio',file),'utf8')));
  return `(() => {
    if(location.protocol!=='app:'||location.host!=='-'||location.pathname!=='/index.html'||window.top!==window.self)return false;
    const route=new URLSearchParams(location.search).get('initialRoute')||'';
    if(route==='/avatar-overlay'||route.startsWith('/avatar-overlay/'))return false;
    ${ui}
    ${settings}
    ${completion}
    ${framing}
    ${movie}
    ${cities}
    ${solar}
    ${appearanceMode}
    return leafArrival(${JSON.stringify(base+'\n'+controls)},${JSON.stringify(modes)});
  })()`;
}

// Initialize-LeafTheme replaces this template on launch. Both versions
// identify a night import, with the original bytes as its v1 layout identity.
export function nightLayoutCss(css) {
  const original = '[data-ds-part="thread"] { background-color: rgba(19, 27, 26, 0.56); }';
  const current = '[data-ds-part="thread"] { background-color: rgba(24, 24, 24, 0.30); }';
  const line = css?.trimEnd();
  if (line === original) return css;
  return line === current ? original + css.slice(line.length) : null;
}

// Stop every wallpaper rule at the native tool boundary. Cards, menus and
// overlays in those panes can use the exact same classes as the thread.
// A normal Dot page can use the right-panel portal as a display:contents
// wrapper. Only reading rules may cross a verified active Dot wrapper.
const toolBoundaries = (reading = false) => `
    [data-viewer-placement], [data-browser-sidebar-browser-tab-id], [data-artifact-generation-boundary],
    [data-app-block-preview], [data-testid="image-preview-dismiss-area"], [data-right-panel-composer-overlay-content]${reading ? ':not(.contents[data-lv-dot="layer"])' : ''},
    .xterm, .monaco-editor, .cm-editor`;
export function workspaceStyle(css) {
  // Inside @scope, "html …" would look for a second html below the root.
  const rules = css.replaceAll('html[data-dream-skin="active"]', ':scope[data-dream-skin="active"]')
    .replace(/^:root \{/gm, ':scope {');
  return `@scope (html) to (pre, ${toolBoundaries()}) {\n${rules}\n}`;
}

// Only built-in reading rules may reach a conversation's pre. Keep wallpaper
// and community CSS in the narrower scope above. Keep native Markdown and
// code metrics stable across cached lanes. A changing scope boundary here
// invalidates every syntax token even when all reading presets are off.
function readingStyle(css) {
  return `@layer dreamskin-accessibility {
    @scope (html[data-dream-skin="active"][data-dream-ui="wallpaper-only"]) to (
      ${toolBoundaries(true)},
      dialog, [role="dialog"], [role="menu"], [popover], [contenteditable="true"]
    ) {\n${css}\n}
  }`;
}

// When the active image is the bundled day print, follow the app's native
// appearance without recoloring the portrait. A custom import stays fixed.
export async function paperStyle(root, active) {
  if (active.theme.id !== 'leafvein' || !active.imageBytes) return {css:active.safeCssRuntime};
  const dir = path.resolve(root, '..', 'themes');
  const day = await fs.readFile(path.join(dir,'background.png'));
  const auto = active.imageBytes.equals(day);
  const nightImport = !auto && nightLayoutCss(active.safeCss) !== null;
  const shell = 'html[data-dream-skin="active"][data-dream-ui="wallpaper-only"]';
  const dark = shell+'[data-dream-shell="dark"]';
  const light = shell+'[data-dream-shell="light"]';
  const print = ' #leafvein-print';
  // Keep the reading tint on the print while the app swaps scroll containers.
  // The host controls its own text colors, even with an imported print.
  const paper = '@layer dreamskin-community {\n'+
    shell+' [data-ds-part="thread"] { background-color: transparent !important; }\n'+
    light+print+' > .lv-paper { background-color: rgba(251, 250, 247, 0.47) !important; }\n'+
    dark+print+' > .lv-paper { background-color: rgb(from var(--lv-surface,#181818) r g b / '+
      (auto || nightImport ? '.30' : '.56')+') !important; }\n}';
  if (auto) {
    const night = await fs.readFile(path.join(dir,'dark','background.png'));
    if (night.length > 10485760 || night.subarray(0,8).toString('hex') !== '89504e470d0a1a0a') {
      throw new Error('Bundled night print is missing or damaged');
    }
    // The two 4K prints share the renderer's blob lifecycle. A large data URL
    // can exceed Chromium's custom property limit and silently inherit the day print.
    return {css:paper,night};
  }
  const mismatch = nightImport ? light : dark;
  // Keep the fixed artwork as a softly inset panel. Apply contrast correction
  // only to the small left logo, never to the face or the rest of the image.
  return {css:mismatch+print+'::before { filter:invert(1) hue-rotate(180deg); }\n'+
    mismatch+print+'::after { mask-image:linear-gradient(transparent,black 9%,black 91%,transparent),linear-gradient(to right,transparent,black 9%,black 91%,transparent);mask-composite:intersect; }\n'+paper};
}

export function buildThemeHealth({ lint, voices, slots, build }) {
  return {
    themeOk: lint?.ok === true,
    themeErrors: Array.isArray(lint?.errors) ? lint.errors.length : 0,
    completeVoiceCount: Array.isArray(voices?.complete) ? voices.complete.length : 0,
    approvalVoiceCount: Array.isArray(voices?.approval) ? voices.approval.length : 0,
    slotCount: slots.slots?.length || 1,
    version: build?.schema===1 && build.host==='codex' && build.edition==='voice' &&
      typeof build.version==='string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(build.version)
        ? '三语版 '+build.version : '未知'
  };
}

export async function loadPrint(root, meter, image) {
  const read = file => fs.readFile(path.join(root, '..', 'studio', file), 'utf8');
  const [template, modes, voices, slots, build, lint, fit, entry, usage, intro, panel, pacing, breakSchedule, css, model, ui, layout, settings, completion, framing, movie, controls,
         cities, solar, appearanceMode, appearance, typography, reading, hotkeys, hotkeysUi, quietHoursUi, themeSlotsUi, healthUi] = await Promise.all([
    fs.readFile(path.join(root,'assets','renderer-inject.js'),'utf8'),
    openingModes(root),
    loadAlertLanguages(root),
    loadThemeSlotSummary(root),
    fs.readFile(path.join(root,'..','LeafVein.build.json'),'utf8').then(JSON.parse).catch(()=>null),
    lintThemeRepository({ root: path.resolve(root, '..') }).catch(() => ({ ok: false, errors: [] })),
    ...['leaf-fit.css','leaf-entry.css','leaf-usage.css','leaf-intro.js','leaf-usage.js','pacing.js','break-schedule.js',
        'layout.css','layout-model.js','layout-ui.js','layout.js','settings.js','completion-alert.js','framing.js','movie.js','settings.css',
        'cities.js','solar.js','appearance-mode.js','appearance.js','typography.js','typography.css',
        'hotkeys.js','hotkeys-ui.js','quiet-hours-ui.js','theme-slots-ui.js','health-ui.js'].map(read)
  ]);
  const health = buildThemeHealth({ lint, voices:voices.ja, slots, build });
  const token = '/* LEAFVEIN_PRINT */';
  // The shared entry also runs without our observer in the standalone UI.
  // In the desktop viewer guard, subscribe only to hidden dialog boundaries.
  const desktopEntry = entry.replace('[data-app-shell-active-page="false"]', '[data-lv-inactive-viewer]');
  const groups = reading.split('/* @panels */');
  if (groups.length !== 2 || groups.some(group => !group.trim())) throw new Error('Invalid reading stylesheet');
  if (template.split(token).length !== 2) throw new Error('Unexpected renderer');
  return template.replace(token, () => [
    'const leafVeinMeter = ' + Boolean(meter) + ';',
    'const leafWorkspaceLimited = ' + (process.env.LEAFVEIN_WORKSPACE_LIMITED==='1') + ';',
    'const leafCompletionVoices = ' + JSON.stringify(voices) + ';',
    'const leafThemeSlots = ' + JSON.stringify(slots) + ';',
    'const leafThemeHealth = ' + JSON.stringify(health) + ';',
    'if (rl09Entry) cssText = ' + JSON.stringify([fit,desktopEntry,usage].join('\n')) + ' + cssText;',
    'const [leafFontCss, leafPanelCss] = ' + JSON.stringify(groups.map(readingStyle)) + ';',
    'const leafLayoutCss = ' + JSON.stringify(css+'\n'+controls) + ';',
    'const leafOpeningModes = ' + JSON.stringify(modes) + ';',
    'const leafLayoutSeed = ' + JSON.stringify(pngLayout.leafReadPng(image)).replaceAll('_','\\u005f') + ';',
    intro,
    'const {computeQuotaPacing,classifyQuotaAlert,normalizePacingPreferences}=(()=>{\n' +
      pacing.replace(/^export\s+/gm, '') +
      '\nreturn {computeQuotaPacing,classifyQuotaAlert,normalizePacingPreferences};})();',
    'const {normalizeBreakSchedule,isInQuietHours,computeNextBreakAt}=(()=>{\n' +
      breakSchedule.replace(/^export\s+/gm, '') +
      '\nreturn {normalizeBreakSchedule,isInQuietHours,computeNextBreakAt};})();',
    panel, model, ui, layout, settings, completion, framing, movie, cities, solar, appearanceMode, appearance, typography,
    hotkeys, hotkeysUi, quietHoursUi, themeSlotsUi, healthUi
  ].join('\n'));
}
