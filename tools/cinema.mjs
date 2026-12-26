// Assemble the offline player from the same controls, clock, and transitions
// as the desktop window. Only the two bundled relative movie paths are used.
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const [, , output, edition]=process.argv;
if(!output||!['Effects','Japanese','Trilingual'].includes(edition))throw Error('Expected build folder and edition');
// Use the same player and style sheets that the packaged desktop loads.
const read=name=>readFile(name==='preview.html' ? new URL('../studio/preview.html',import.meta.url) : resolve(output,'studio',name),'utf8');
const join=async names=>(await Promise.all(names.map(read))).join('\n');
const entry=await read('leaf-entry.css');
const start=entry.indexOf('@keyframes');
if(start<0)throw Error('Missing workspace animation');
const entrance=entry.slice(start).replaceAll('html[data-dream-skin="active"][data-dream-ui="wallpaper-only"]','#desk');
const controls=await join(['layout.css','settings.css'])+
  '\n.cinema{width:var(--w);height:var(--h);margin:auto}.cinema::backdrop{background:transparent}';
const player=await join(['layout-ui.js','leaf-intro.js','framing.js','movie.js']);
const tri=edition==='Trilingual';
const languages=tri?{zh:'中配',ja:'日配',en:'英配'}:null;
const options=tri?'<div class="opt"><span>配音</span><div class="group" id="voice" role="group" aria-label="开屏配音">'+
  Object.entries(languages).map(([id,title])=>'<button data-value="'+id+'" aria-pressed="'+(id==='ja')+'">'+title+'</button>').join('')+'</div></div>':'';
const preview=(await read('preview.html'))
  .replaceAll('{{EDITION}}',tri?'三语版':edition==='Japanese'?'日配版':'音效版')
  .replace('<!-- VOICE_CHOICES -->',options)
  .replace('/* PREVIEW_ENTRANCE */',()=>entrance)
  .replace('/* PREVIEW_PLAYER */',()=>player)
  .replace('/* PREVIEW_CONTROLS */',()=>JSON.stringify(controls));
if(preview.includes('/* PREVIEW_')||preview.split('</script>').length!==2)throw Error('Invalid offline player');
await writeFile(resolve(output,'开屏预览.html'),preview,{flag:'wx'});

// The packaged default applies only if the user has no saved preference.
if(edition!=='Effects'){
  const path=resolve(output,'studio/settings.js');
  const source=await readFile(path,'utf8');
  const marker="const defaults={mode:'trace',";
  if(source.split(marker).length!==2)throw Error('Unknown opening default');
  const slot='null /* VOICE_LANGUAGES */';
  if(source.split(slot).length!==2)throw Error('Unknown voice language marker');
  await writeFile(path,source.replace(marker,"const defaults={mode:'short',").replace(slot,JSON.stringify(languages)));
}
