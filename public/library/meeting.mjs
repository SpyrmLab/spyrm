// SPDX-License-Identifier: MIT
// Web Crypto, single-use invitations. A private link is a bearer credential.
// Both participants trust the page and the origin serving this module.
import {encode,decode} from './card.mjs'
const enc=new TextEncoder()
const decoder=new TextDecoder('utf-8',{fatal:true})
const random=n=>crypto.getRandomValues(new Uint8Array(n))
const importKey=raw=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])
const aad=(id,seq)=>enc.encode('spyrm/1/'+id+'/'+seq)
const check=ok=>{if(!ok)throw Error('ended')}

export async function wrap(key,id,seq,payload){
  const iv=random(12)
  const raw=enc.encode(JSON.stringify(payload))
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(id,seq)},key,raw)
  const bytes=new Uint8Array(12+cipher.byteLength)
  bytes.set(iv)
  bytes.set(new Uint8Array(cipher),12)
  return encode(bytes)
}
export async function unwrap(key,id,seq,body){
  check(typeof body==='string'&&body.length<=30000)
  const bytes=decode(body)
  const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),
    additionalData:aad(id,seq)},key,bytes.slice(12))
  return JSON.parse(decoder.decode(raw))
}
async function exchange(payload,signal,keepalive=false){
  const r=await fetch('/rooms',{method:'POST',credentials:'same-origin',redirect:'error',signal,keepalive,
    headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store',referrerPolicy:'no-referrer'})
  if(r.status===429)throw Error('busy')
  check(r.ok)
  return r.json()
}
export const validInvite=code=>typeof code==='string'&&/^v1(?:\.[\w-]{43}){3}$/.test(code)
export const validListing=code=>typeof code==='string'&&/^open\.[\w-]{43}$/.test(code)
export async function directory(signal){
  const result=await exchange({op:'browse'},signal)
  check(Array.isArray(result.listings)&&result.listings.length<=64)
  return result.listings.filter(row=>row&&validListing('open.'+row.id)&&
    typeof row.kind==='string'&&/^[a-z0-9]{3,9}$/.test(row.kind)&&/^[a-z]{2}$/.test(row.language)&&
    typeof row.ttl==='number'&&row.ttl>0&&row.ttl<=900000)
}
// Private invitations never send a key to the service. For directory peers,
// use ephemeral Web Crypto keys. A listing provides no proof of identity.
const ecdh={name:'ECDH',namedCurve:'P-256'}
async function sharedKey(pair,raw,id){
  const peer=await crypto.subtle.importKey('raw',decode(raw),ecdh,false,[])
  const shared=await crypto.subtle.deriveBits({name:'ECDH',public:peer},pair.privateKey,256)
  const material=await crypto.subtle.importKey('raw',shared,'HKDF',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:enc.encode(id),info:enc.encode('Spyrm guest chat v1')},
    material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function meeting(code,signal,listing){
  const host=!code,listed=!!listing||validListing(code)
  if(code)check(validInvite(code)||validListing(code))
  const [,id,ticket,sk]=code?.split('.')||[]
  let secret,key,pair,publicKey,boot
  if(listed){
    pair=await crypto.subtle.generateKey(ecdh,false,['deriveBits'])
    publicKey=encode(new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey)))
    boot=await exchange(host?{op:'create',listing:{...listing,publicKey}}:{op:'request',id,publicKey},signal)
    if(!host)key=await sharedKey(pair,boot.publicKey,boot.id)
  }else{
    secret=sk?decode(sk):random(32)
    key=await importKey(secret)
    boot=await exchange(host?{op:'create'}:{op:'join',id,token:ticket},signal)
  }
  const auth={id:boot.id,token:boot.token}
  const stop=()=>exchange({op:'stop',...auth},undefined,true).catch(()=>{})
  if(signal.aborted){stop();throw Error('ended')}
  signal.addEventListener('abort',stop,{once:true})
  let seq=0
  const fresh=()=>{signal.throwIfAborted();check(seq>=0&&seq<26)}
  const send=async event=>{
    fresh()
    check(host===Boolean(seq%2))
    const body=await wrap(key,boot.id,seq,event)
    const reply=await exchange({...auth,op:'send',body,seq},signal)
    check(reply.seq===seq)
    seq++
  }
  const read=async()=>{
    fresh()
    while(!key&&host&&listed){
      const peer=await exchange({...auth,op:'peer'},signal)
      if(!peer.pending)key=await sharedKey(pair,peer.publicKey,boot.id)
    }
    check(host!==Boolean(seq%2))
    for(;;){
      const reply=await exchange({...auth,op:'pull',seq},signal)
      if(reply.pending)continue
      check(reply.seq===seq)
      const event=await unwrap(key,boot.id,seq,reply.body)
      seq++
      return event
    }
  }
  const watch=async()=>{
    while(!signal.aborted){
      const reply=await exchange({...auth,op:'watch'},signal)
      check(reply.pending===true)
    }
  }
  return {watch,listed,code:host&&!listed?['v1',boot.id,boot.ticket,encode(secret)].join('.'):null,
    send,read,ttl:boot.ttl,get remaining(){return Math.min(12,Math.ceil((26-seq)/2))}}
}
