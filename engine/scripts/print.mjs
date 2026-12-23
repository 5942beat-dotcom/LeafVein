// Both the studio and the desktop render the same print and meter.
import fs from 'node:fs/promises';
import path from 'node:path';
import pngLayout from '../../studio/layout-png.cjs';
import { openingModes } from './opening.mjs';

// A cold document can show the seal or receive its one selected film while
// the workspace boots. No desktop bindings, layout or usage data run here.
export async function loadArrival(root) {
  const modes=await openingModes(root);
  const [base,controls,ui,settings,framing,movie]=await Promise.all(
    ['layout.css','settings.css','layout-ui.js','settings.js','framing.js','movie.js'].map(file=>
      fs.readFile(path.join(root,'..','studio',file),'utf8')));
  return `(() => {
    if(location.protocol!=='app:'||location.host!=='-'||location.pathname!=='/index.html'||window.top!==window.self)return false;
    const route=new URLSearchParams(location.search).get('initialRoute')||'';
    if(route==='/avatar-overlay'||route.startsWith('/avatar-overlay/'))return false;
    ${ui}
    ${settings}
    ${framing}
    ${movie}
    return leafArrival(${JSON.stringify(base+'\n'+controls)},${JSON.stringify(modes)});
  })()`;
}

// When the active image is the bundled day print, follow the app's native
// appearance without recoloring the portrait. A custom import stays fixed.
export async function paperStyle(root, active) {
  if (active.theme.id !== 'leafvein' || !active.imageBytes) return active.safeCssRuntime;
  const dir = path.resolve(root, '..', 'themes');
  const day = await fs.readFile(path.join(dir,'background.png'));
  const auto = active.imageBytes.equals(day);
  const shell = 'html[data-dream-skin="active"][data-dream-ui="wallpaper-only"]';
  const dark = shell+'[data-dream-shell="dark"]';
  const light = shell+'[data-dream-shell="light"]';
  const print = ' #leafvein-print';
  // Keep the reading tint on the print while the app swaps scroll containers.
  // The host controls its own text colors, even with an imported print.
  const paper = '@layer dreamskin-community {\n'+
    shell+' [data-ds-part="thread"] { background-color: transparent !important; }\n'+
    light+print+' > .lv-paper { background-color: rgba(251, 250, 247, 0.47) !important; }\n'+
    dark+print+' > .lv-paper { background-color: rgba(19, 27, 26, 0.56) !important; }\n}';
  if (auto) {
    const night = await fs.readFile(path.join(dir,'dark','background.png'));
    if (night.length > 10485760 || night.subarray(0,8).toString('hex') !== '89504e470d0a1a0a') {
      throw new Error('Bundled night print is missing or damaged');
    }
    return dark+print+' { --dream-skin-art:url("data:image/png;base64,'+night.toString('base64')+'") !important; }\n'+paper;
  }
  const mismatch = active.safeCss?.includes('rgba(19, 27, 26,') ? light : dark;
  // Keep the fixed artwork as a softly inset panel. Apply contrast correction
  // only to the small left logo, never to the face or the rest of the image.
  return mismatch+print+'::before { filter:invert(1) hue-rotate(180deg); }\n'+
    mismatch+print+'::after { mask-image:linear-gradient(transparent,black 9%,black 91%,transparent),linear-gradient(to right,transparent,black 9%,black 91%,transparent);mask-composite:intersect; }\n'+paper;
}

export async function loadPrint(root, meter, image) {
  const read = file => fs.readFile(path.join(root, '..', 'studio', file), 'utf8');
  const [template, modes, fit, entry, usage, intro, panel, css, model, ui, layout, settings, framing, movie, controls] = await Promise.all([
    fs.readFile(path.join(root,'assets','renderer-inject.js'),'utf8'),
    openingModes(root),
    ...['leaf-fit.css','leaf-entry.css','leaf-usage.css','leaf-intro.js','leaf-usage.js',
        'layout.css','layout-model.js','layout-ui.js','layout.js','settings.js','framing.js','movie.js','settings.css'].map(read)
  ]);
  const token = '/* LEAFVEIN_PRINT */';
  if (template.split(token).length !== 2) throw new Error('Unexpected renderer');
  return template.replace(token, () => [
    'const leafVeinMeter = ' + Boolean(meter) + ';',
    'if (rl09Entry) cssText = ' + JSON.stringify([fit,entry,usage].join('\n')) + ' + cssText;',
    'const leafLayoutCss = ' + JSON.stringify(css+'\n'+controls) + ';',
    'const leafOpeningModes = ' + JSON.stringify(modes) + ';',
    'const leafLayoutSeed = ' + JSON.stringify(pngLayout.leafReadPng(image)).replaceAll('_','\\u005f') + ';',
    intro, panel, model, ui, layout, settings, framing, movie
  ].join('\n'));
}
