import fs from 'node:fs'
import path from 'node:path'
import {data,store,replaceData} from './bridge.mjs'
import {leafLayoutModel} from './layout-model.mjs'
import png from './layout-png.cjs'
const model=leafLayoutModel()
const limit=10*1024*1024
export const encodedLimit=Math.ceil(limit/3)*4
const dest=path.resolve(data,'wallpaper.png')
export function checkImage(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length>limit||bytes.length<64||
     bytes.readBigUInt64BE()!==0x89504e470d0a1a0an||bytes.readUInt32BE(8)!==13||
     bytes.readUInt32BE(16)!==3840||bytes.readUInt32BE(20)!==2160)throw Error('size')
  let pixels=false,end=false
  for(let p=8;p<=bytes.length-12;){
    const n=bytes.readUInt32BE(p),tag=bytes.toString('ascii',p+4,p+8),last=p+n+12
    if(last>bytes.length||end||((p===8)!==(tag==='IHDR'))||tag==='acTL')throw Error('chunk')
    if(png.crc32(bytes.subarray(p+4,last-4))!==bytes.readUInt32BE(last-4))throw Error('checksum')
    if(tag==='IDAT')pixels=true
    if(tag==='IEND')end=last===bytes.length&&n===0
    p=last
  }
  if(!pixels||!end)throw Error('png')
  const params=png.leafReadPng(bytes)
  const layout=params?model.parse(params):model.defaults()
  if(!layout)throw Error('layout')
  return layout
}
export function stock(values){
  let layout
  try{layout=model.read(JSON.parse(fs.readFileSync(path.join(data,'builtin-layout.json'),'utf8')))}catch{}
  return {...values,custom:false,wallpaper:true,layout:layout||model.defaults()}
}
export function importFromPanel(encoded,values){
  if(typeof encoded!=='string'||encoded.length>encodedLimit||!encoded.startsWith('iVBORw0KGgo'))throw Error('payload')
  const bytes=Buffer.from(encoded,'base64')
  const layout=checkImage(bytes)
  const next={...values,custom:true,wallpaper:true,layout}
  const previous=fs.lstatSync(dest,{throwIfNoEntry:false})
  if(previous&&(!previous.isFile()||previous.size>limit))throw Error('invalid previous wallpaper')
  if(!values.custom)store('builtin-layout',values.layout)
  // A locked settings file must not silently replace a previously saved
  // wallpaper. Keep its bounded bytes only for the duration of this save.
  const before=previous?fs.readFileSync(dest):null
  replaceData(dest,bytes)
  try{store('settings',next)}catch(error){
    if(before)replaceData(dest,before)
    else fs.unlinkSync(dest)
    throw error
  }
  return next
}
export function customBytes(){
  const current=fs.lstatSync(dest)
  if(!current.isFile()||current.size>limit)throw Error('size')
  const bytes=fs.readFileSync(dest)
  checkImage(bytes)
  return bytes.toString('base64')
}
