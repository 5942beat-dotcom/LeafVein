// The portable PNG carries only a small, bounded ASCII tEXt chunk. A normal
// image viewer ignores it. No user path, account information or executable CSS.
const leafChunkName='LeafVein.Layout\0';
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  let n=i;
  for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;
  return n>>>0;
});
function crc32(data){
  let n=0xffffffff;
  for(const byte of data)n=crcTable[(n^byte)&255]^(n>>>8);
  return (n^0xffffffff)>>>0;
}
function leafStampPng(bytes,text){
  if(!text||text.length>1024||/[^\x20-\x7e]/.test(text))throw Error('布局参数无效。');
  const raw=new TextEncoder().encode('tEXt'+leafChunkName+text);
  const chunk=new Uint8Array(raw.length+8);
  const view=new DataView(chunk.buffer);
  view.setUint32(0,raw.length-4);chunk.set(raw,4);view.setUint32(raw.length+4,crc32(raw));
  const result=new Uint8Array(bytes.length+chunk.length);
  result.set(bytes.subarray(0,33));result.set(chunk,33);result.set(bytes.subarray(33),33+chunk.length);
  return result;
}
function leafReadPng(bytes){
  // Only inspect the single chunk emitted directly after IHDR by our editor.
  if(!bytes||bytes.length<64)return '';
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(view.getUint32(0)!==0x89504e47||view.getUint32(8)!==13||view.getUint32(12)!==0x49484452)return '';
  const length=view.getUint32(33),end=41+length;
  if(length>1024+leafChunkName.length||length<=leafChunkName.length||end+4>bytes.length||
     view.getUint32(37)!==0x74455874||view.getUint32(end)!==crc32(bytes.subarray(37,end)))return '';
  const data=new TextDecoder().decode(bytes.subarray(41,end));
  if(!data.startsWith(leafChunkName)||/[^\x20-\x7e]/.test(data.slice(leafChunkName.length)))return '';
  return data.slice(leafChunkName.length);
}
if(typeof module!=='undefined'&&module.exports)module.exports={leafReadPng,leafStampPng,crc32};
