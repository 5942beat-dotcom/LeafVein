// Only three fixed UTF-8 paths ever enter a generated theme. Store PNG
// directly to keep the standalone editor dependency-free and completely local.
const names=['theme.json','theme.css','background.png'];
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  for(let k=0;k<8;k++) i=i&1?0xedb88320^(i>>>1):i>>>1;
  return i>>>0;
});
function crc32(data){
  let n=0xffffffff;
  for(const x of data)n=crcTable[(n^x)&255]^(n>>>8);
  return (n^0xffffffff)>>>0;
}
function archive(meta,css,png){
  const files=[],dir=[],utf8=new TextEncoder();
  const u16=v=>[v&255,(v>>>8)&255],u32=v=>[...u16(v),...u16(v>>>16)];
  let start=0,dirSize=0;
  for(const [k,data] of [utf8.encode(meta),utf8.encode(css),png].entries()){
    const name=utf8.encode(names[k]);
    const h=[...u16(20),...u16(2048),0,0,0,0,33,0,...u32(crc32(data)),...u32(data.length),...u32(data.length),...u16(name.length),0,0];
    const local=Uint8Array.of(...u32(0x04034b50),...h,...name);
    const central=Uint8Array.of(...u32(0x02014b50),20,0,...h,...u16(0),...u16(0),...u16(0),...u32(0),...u32(start),...name);
    files.push(local,data);dir.push(central);
    start+=local.length+data.length;dirSize+=central.length;
  }
  return new Blob([...files,...dir,Uint8Array.of(...u32(0x06054b50),...u32(0),...u16(3),...u16(3),...u32(dirSize),...u32(start),...u16(0))],{type:'application/zip'});
}
function saveBlob(blob,name){
  const a=document.createElement('a');
  const url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function pngBlob(){
  return new Promise((ok,bad)=>art.toBlob(b=>b?ok(b):bad(Error('无法导出图像。')),'image/png'));
}
async function exportCurrent(kind){
  const name='LeafVein-'+state.tone;
  const theme=data.themes[state.tone],meta={...data.meta,name:'LeafVein · '+(state.title||'Archive')};
  if(kind==='colors'){saveBlob(new Blob([theme.color],{type:'text/plain;charset=utf-8'}),name+'.txt');return}
  const png=await pngBlob();
  if(kind==='wallpaper'){saveBlob(png,name+'.png');return}
  if(png.size>10485760)throw Error('主题 PNG 超过 10 MiB，请缩小立绘后再试。');
  saveBlob(archive(JSON.stringify(meta,null,2),theme.css,new Uint8Array(await png.arrayBuffer())),name+'.zip');
}
