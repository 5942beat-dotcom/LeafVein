import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('..',import.meta.url));
const read=f=>readFile(path.join(root,f),'utf8');
export async function buildStudio(dir,background,night,packaged=false){
  // Shared with the desktop. Read edition-specific files from its staging area.
  const shared=packaged ? f=>readFile(path.join(dir,f),'utf8') : read;
  if(Boolean(background)!==Boolean(night))throw Error('Provide both day and night prints, or neither.');
  const themes={};
  for(const tone of ['light','dark']){
    themes[tone]={css:await read('themes/'+tone+'/theme.css'),color:(await read('themes/'+tone+'/codex-theme.txt')).trim()};
  }
  const embed=async f=>f?'data:image/png;base64,'+(await readFile(f)).toString('base64'):null;
  const data={meta:JSON.parse(await read('themes/theme.json')),themes,plate:await embed(background),night:await embed(night)};
  const notices=await Promise.all(['LICENSE','THIRD_PARTY_NOTICES.md','legal/leafvein-mit.txt','legal/rhinelab-ui.txt','legal/reference-notice.txt'].map(shared));
  data.notices=notices.join('\n\n');
  data.layoutCss=await read('studio/layout.css');
  const join=async files=>(await Promise.all(files.map(f=>{
    const reader=['print.js','archive.js','studio.js'].includes(f)?read:shared;
    return reader('studio/'+f);
  }))).join('\n');
  const css=(await join(['leaf-fit.css','leaf-entry.css','leaf-usage.css']))
    .replace(/html\[data-dream-skin="active"\]\[data-dream-ui="wallpaper-only"\]/g,'.projection')
    .replace(/\.projection[^{}]* body:has\([^{]+\{[^}]*\}/g,'')
    .replace(/([0-9]+)vh/g,(_,n)=>Number(n)*10.8+'px');
  const js='const data='+JSON.stringify(data).replaceAll('<','\\u003c')+';\n'+await join([
    'leaf-intro.js','leaf-usage.js','layout-png.cjs','layout-model.js','layout-ui.js','layout.js',
    'print.js','archive.js','studio.js'
  ]);
  const version=packaged ? JSON.parse(await shared('LeafVein.build.json')).version : null;
  if(packaged && (typeof version!=='string'||!/^[0-9][0-9A-Za-z.+-]*$/.test(version)))throw Error('Missing package version');
  const template=(await read('studio/index.html')).replace('<!-- STUDIO_VERSION -->',version||'本地预览');
  const text=template.replace('/* STUDIO_CSS */',()=>css+'\n'+studioCss).replace('/* STUDIO_JS */',()=>js);
  if(text.includes('/* STUDIO_'))throw Error('Could not build preview');
  await mkdir(dir,{recursive:true});
  await writeFile(path.join(dir,'Studio.html'),text);
}
const studioCss=await read('studio/studio.css');
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const packaged=process.argv[2]==='--packaged';
  const [dir,background,night]=process.argv.slice(packaged ? 3 : 2);
  await buildStudio(path.resolve(dir||'dist'),background,night,packaged);
}
