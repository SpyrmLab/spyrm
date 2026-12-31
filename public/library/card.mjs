// SPDX-License-Identifier: MIT
// The portable format is data. Never load code from a model or conversation.
import {hex} from './catalog.mjs'

const check=(v,reason='badCard')=>{if(!v)throw Error(reason)}
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)
const nonempty=s=>typeof s==='string'&&s.length&&s.length<=1024&&!/[\p{Cc}\p{Cf}]/u.test(s)
const num=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b
export const maxCard=24*1024**2
function credit(source){
  if(source===undefined)return
  check(obj(source)&&nonempty(source.name)&&nonempty(source.license))
  const clean={}
  for(const k of ['name','license','url','licenseUrl','modification','attribution','repo','revision','digest','description','key']){
    const v=source[k]
    if(v==null)continue
    check(nonempty(v))
    if(k==='url'||k==='licenseUrl')check(/^https:\/\/[^@\s]+$/.test(v))
    clean[k]=v
  }
  if(Number.isSafeInteger(source.fetchedAt))clean.fetchedAt=source.fetchedAt
  return clean
}
export function portable(input){
  check(obj(input))
  const {format,mode,labels,vocab,scale,novelty,weights,cut}=input
  check(format==='spyrm-router-v1'&&['Mixed','Words','Pieces'].includes(mode))
  check(Array.isArray(labels)&&labels.length>=2&&labels.length<=24&&new Set(labels).size===labels.length)
  for(const label of labels)check(typeof label==='string'&&label.trim()===label&&
    /^[\p{L}\p{N}][\p{L}\p{N}_ -]{0,39}$/u.test(label)&&!['constructor','prototype','oos'].includes(label))
  check(obj(vocab)&&Array.isArray(scale)&&scale.length>0&&scale.length<=90000&&scale.every(n=>num(n,.00001,64)))
  check(Array.isArray(weights)&&weights.length===scale.length*labels.length&&weights.length<=750000&&
    weights.every(n=>num(n,-10000,10000))&&num(novelty,.00001,64)&&num(cut,0,1))
  const seen=new Set(),entries=Object.entries(vocab)
  check(entries.length===scale.length)
  for(const [k,i] of entries){
    check(k.length<=1100&&/^(?:w\.[\p{L}\p{N}]+|b\.[\p{L}\p{N}]+ [\p{L}\p{N}]+|c\.[\p{L}\p{N}^$]{3})$/u.test(k))
    check(Number.isSafeInteger(i)&&i>=0&&i<scale.length&&!seen.has(i))
    seen.add(i)
  }
  return {format,mode,labels,vocab:Object.fromEntries(entries),scale,novelty,weights,cut,source:credit(input.source)}
}
export const digest=async data=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',data)))
export async function readCard(file){
  check(file instanceof Blob&&file.size>0&&file.size<=maxCard,'size')
  const raw=await file.arrayBuffer()
  let input
  try{input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))}
  catch{throw Error('badCard')}
  const model=portable(input)
  const bytes=new TextEncoder().encode(JSON.stringify(model))
  const data=new File([bytes],'spyrm-router.json',{type:'application/json'})
  return {model,data,sha:await digest(bytes),incoming:await digest(raw)}
}
export const encode=b=>btoa(Array.from(b,n=>String.fromCharCode(n)).join('')).replaceAll('/','_').replaceAll('+','-').replace(/=+$/,'')
export const decode=s=>Uint8Array.from(atob(s.replaceAll('_','/').replaceAll('-','+')),c=>c.charCodeAt(0))
const maxLink=16000
export async function cardCode(file){
  check(file.size<=256*1024&&typeof CompressionStream==='function','largeCard')
  const stream=file.stream().pipeThrough(new CompressionStream('gzip'))
  const bytes=new Uint8Array(await new Response(stream).arrayBuffer())
  check(bytes.length<=maxLink,'largeCard')
  return 'v1.'+await digest(bytes)+'.'+encode(bytes)
}
export async function unpack(code){
  check(typeof code==='string'&&code.length<=21600&&/^v1\.[a-f0-9]{64}\.[\w-]+$/.test(code))
  const [,sha,data]=code.split('.')
  const b=decode(data)
  check(b.length<=maxLink&&await digest(b)===sha,'digest')
  const stream=new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))
  const r=stream.getReader()
  const chunks=[]
  let n=0
  try{
    for(;;){
      const {value,done}=await r.read()
      if(done)break
      n+=value.length
      check(n<=256*1024,'size')
      chunks.push(value)
    }
  }finally{await r.cancel().catch(()=>{})}
  return readCard(new Blob(chunks))
}
