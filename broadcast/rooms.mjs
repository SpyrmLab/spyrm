// SPDX-License-Identifier: MIT
// Optional, memory-only rendezvous. No network clients, storage or lab imports.
// The visitor and the host take turns. Each invitation admits just one guest.
import {randomBytes,timingSafeEqual,webcrypto} from 'node:crypto'

const kinds=new Set(['smol135','smol360','qwen05','qwen06','qwen15','qwen17','gguf','lora','router','qwen35'])
const languages=new Set(['en','es','fr','de','pt','ja','ko','zh','id'])
const publicKey=async key=>{
  if(typeof key!=='string'||!/^B[\w-]{86}$/.test(key))return false
  try{
    const bytes=Buffer.from(key,'base64url')
    if(bytes.toString('base64url')!==key)return false
    await webcrypto.subtle.importKey('raw',bytes,{name:'ECDH',namedCurve:'P-256'},false,[])
    return true
  }catch{return false}
}
const secret=()=>randomBytes(32).toString('base64url')
const valid=s=>typeof s==='string'&&/^[\w-]{43}$/.test(s)
const match=(value,token)=>valid(value)&&valid(token)&&timingSafeEqual(Buffer.from(value),Buffer.from(token))
function answer(res,status,data={}){
  if(res.destroyed||res.writableEnded)return
  res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer'})
  res.end(JSON.stringify(data))
}
const fail=(res,status=404)=>answer(res,status,{error:status===429?'busy':'ended'})
export function meetingRooms(server,{origin,directory=false,now=Date.now,life=900000,maxRooms=64,wait=12000}={}){
  if(origin&&(!origin.startsWith('https://')||new URL(origin).origin!==origin))throw Error('Use a canonical HTTPS origin for invitations.')
  const active=new Map(),rates=new Map()
  function allowed(req){
    const host=req.headers.host
    const target=origin||'http://'+host
    return (origin?host===new URL(origin).host:/^(?:localhost|127\.0\.0\.1):\d{1,5}$/.test(host))&&
      target===req.headers.origin&&(!req.headers['sec-fetch-site']||req.headers['sec-fetch-site']==='same-origin')&&
      req.headers['content-type']==='application/json'&&req.method==='POST'
  }
  function erase(room){
    active.delete(room.id)
    for(const key of ['waiting','hostWatch','guestWatch','forKey']){
      if(room[key])fail(room[key],410)
      room[key]=null
    }
    room.last=room.listing=room.peer=null
    room.host=room.guest=room.ticket=''
  }
  function sweep(){
    const time=now()
    for(const r of active.values())if(r.until<=time||r.listing&&time-r.seen>75000)erase(r)
    for(const [ip,x] of rates)if(x.until<=time)rates.delete(ip)
  }
  const schedule=setInterval(sweep,5000)
  schedule.unref()
  const close=()=>{clearInterval(schedule);for(const r of active.values())erase(r);rates.clear()}
  server.on('close',close)
  function permit(req){
    const address=req.socket.remoteAddress||'local'
    let counter=rates.get(address)
    if(!counter){
      if(rates.size>=2000)return false
      counter={until:now()+60000,total:0,creates:0}
      rates.set(address,counter)
    }
    return ++counter.total<=800&&counter
  }
  function waitFor(room,key,res,time){
    if(room[key])return fail(res,409)
    room[key]=res
    const timeout=setTimeout(()=>{
      if(room[key]===res)room[key]=null
      if(room.until<=now()){erase(room);fail(res,410)}
      else answer(res,200,{pending:true})
    },Math.min(key==='waiting'?wait:wait*2,room.until-time))
    timeout.unref()
    res.once('close',()=>{clearTimeout(timeout);if(room[key]===res)room[key]=null})
  }
  async function route(req,res){
    if(!allowed(req))return fail(res,403)
    sweep()
    const rate=permit(req)
    if(!rate)return fail(res,429)
    const length=Number(req.headers['content-length'])
    if(!Number.isSafeInteger(length)||length<2||length>32768)return fail(res,413)
    let input
    try{
      let size=0
      const chunks=[]
      for await(const chunk of req){
        size+=chunk.length
        if(size>32768)return fail(res,413)
        chunks.push(chunk)
      }
      input=JSON.parse(Buffer.concat(chunks).toString())
      if(!input||typeof input!=='object'||Array.isArray(input))throw Error()
    }catch{return fail(res,400)}
    const {op,id,token,seq,body}=input
    if(op==='browse'){
      if(!directory)return fail(res)
      const listings=[]
      for(const r of active.values())if(r.listing&&!r.guest){
        const {kind,language}=r.listing
        listings.push({id:r.id,kind,language,ttl:Math.max(0,r.until-now())})
      }
      return answer(res,200,{listings})
    }
    const offer=input.listing
    if(op==='create'&&offer!==undefined){
      if(!directory)return fail(res)
      if(!kinds.has(offer?.kind)||!languages.has(offer.language)||!await publicKey(offer.publicKey))return fail(res,400)
    }
    if(op==='request'&&(!directory||!await publicKey(input.publicKey)))return fail(res)
    const time=now()
    if(op==='create'){
      if(++rate.creates>10||active.size>=maxRooms)return fail(res,429)
      const room={id:secret(),ticket:secret(),host:secret(),guest:null,until:time+life,
        next:0,last:null,waiting:null,count:0}
      if(offer){
        room.listing={kind:offer.kind,language:offer.language,publicKey:offer.publicKey}
        room.seen=time
        room.ticket=''
      }
      active.set(room.id,room)
      return answer(res,200,{id:room.id,token:room.host,ticket:room.ticket,ttl:life})
    }
    const room=valid(id)&&active.get(id)
    if(!room||room.until<=time){if(room)erase(room);return fail(res)}
    if(op==='request'&&room.listing&&!room.guest){
      room.guest=secret()
      room.peer=input.publicKey
      if(room.forKey){answer(room.forKey,200,{publicKey:room.peer});room.forKey=null}
      return answer(res,200,{id:room.id,token:room.guest,ttl:room.until-time,publicKey:room.listing.publicKey})
    }
    if(op==='join'&&match(token,room.ticket)){
      room.ticket=''
      room.guest=secret()
      return answer(res,200,{id:room.id,token:room.guest,ttl:room.until-time})
    }
    const host=match(token,room.host)
    if(!host&&!match(token,room.guest))return fail(res)
    if(host)room.seen=time
    if(++room.count>2600){erase(room);return fail(res,429)}
    if(op==='peer'&&host&&room.listing){
      if(room.peer)return answer(res,200,{publicKey:room.peer})
      return waitFor(room,'forKey',res,time)
    }
    if(op==='stop'){erase(room);return answer(res,200)}
    // At most one silent disconnect listener per participant. There is
    // no transcript here and a listener cannot consume the other side's turn.
    if(op==='watch')return waitFor(room,host?'hostWatch':'guestWatch',res,time)
    // A guest proves possession of the invitation before human approval.
    // After that handshake there are at most 12 question/answer pairs.
    if(!Number.isSafeInteger(seq)||seq<0||seq>=26)return fail(res,400)
    const sending=host===Boolean(seq%2)
    if(op==='send'&&sending&&seq===room.next){
      if(typeof body!=='string'||body.length<38||body.length>(host?30000:4800)||!/^[\w-]+$/.test(body))return fail(res,400)
      room.last={body,seq}
      room.next++
      if(room.waiting){answer(room.waiting,200,room.last);room.waiting=null}
      return answer(res,200,{seq})
    }
    if(op!=='pull'||sending)return fail(res,409)
    if(room.last?.seq===seq)return answer(res,200,room.last)
    if(seq!==room.next||room.waiting)return fail(res,409)
    return waitFor(room,'waiting',res,time)
  }
  return {route,close}
}
