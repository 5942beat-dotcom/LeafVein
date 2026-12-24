// Assemble the offline player from the same controls, clock, and transitions
// as the desktop window. Only the two bundled relative movie paths are used.
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const [, , output, edition]=process.argv;
if(!output||!['Effects','Japanese'].includes(edition))throw Error('Expected build folder and edition');
const read=name=>readFile(new URL('../studio/'+name,import.meta.url),'utf8');
const join=async names=>(await Promise.all(names.map(read))).join('\n');
const entry=await read('leaf-entry.css');
const start=entry.indexOf('@keyframes');
if(start<0)throw Error('Missing workspace animation');
const entrance=entry.slice(start).replaceAll('html[data-dream-skin="active"][data-dream-ui="wallpaper-only"]','#desk');
const controls=await join(['layout.css','settings.css'])+
  '\n.cinema{width:var(--w);height:var(--h);margin:auto}.cinema::backdrop{background:transparent}';
const player=await join(['layout-ui.js','leaf-intro.js','framing.js','movie.js']);
const jp=edition==='Japanese';
const preview=(await read('preview.html'))
  .replaceAll('{{EDITION}}',jp?'日配版':'音效版')
  .replace('/* PREVIEW_ENTRANCE */',()=>entrance)
  .replace('/* PREVIEW_PLAYER */',()=>player)
  .replace('/* PREVIEW_CONTROLS */',()=>JSON.stringify(controls));
if(preview.includes('/* PREVIEW_')||preview.split('</script>').length!==2)throw Error('Invalid offline player');
await writeFile(resolve(output,'开屏预览.html'),preview,{flag:'wx'});

// The packaged default applies only if the user has no saved preference.
if(jp){
  const path=resolve(output,'studio/settings.js');
  const source=await readFile(path,'utf8');
  const marker="const defaults={mode:'trace',";
  if(source.split(marker).length!==2)throw Error('Unknown opening default');
  await writeFile(path,source.replace(marker,"const defaults={mode:'short',"));
}
