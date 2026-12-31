// SPDX-License-Identifier: MIT
import {randomBytes,randomInt,createHmac} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {lockWorkspace} from '../workspace.mjs'
import {message} from '../public/pass-message.mjs'
import {execute} from './runner.mjs'

const day=86400000
const hex=n=>randomBytes(n).toString('hex')
const fileId=/^[0-9a-f]{32}$/
const pending=row=>row.status==='queued'||row.status==='running'
function monday(time){
  const d=new Date(time)
  return new Date(time-((d.getUTCDay()+6)%7)*day).toISOString().slice(0,10)
}
function save(path,data){
  writeFileSync(path+'.tmp',JSON.stringify(data),{mode:0o600,flush:true})
  renameSync(path+'.tmp',path)
}
export class Denied extends Error{}
const deny=code=>{throw new Denied(code)}

export function openQueue({home,wallet,clock=Date.now,run=execute}){
  const unlock=lockWorkspace(home)
  try{return makeQueue(home,wallet,clock,run,unlock)}
  catch(e){unlock();throw e}
}

function makeQueue(home,wallet,clock,run,unlock){
  const store=join(home,'ledger.json')
  const resultPath=id=>join(home,id+'.json')
  const recover=id=>JSON.parse(readFileSync(resultPath(id),'utf8'))
  const initial={version:1,config:wallet.config,key:hex(32),period:null,jobs:[]}
  const state=existsSync(store)?JSON.parse(readFileSync(store,'utf8')):initial
  if(state.version!==1||!isDeepStrictEqual(state.config,wallet.config)||!/^[0-9a-f]{64}$/.test(state.key)||
     !Array.isArray(state.jobs)||state.jobs.some(j=>!fileId.test(j.id)))throw Error('Check Lab Pass configuration and ledger.')
  let closed=false,busy=false,failed=false,refreshing=false,validUntil=0,verifying=0
  const challenges=new Map()
  function commit(){
    try{save(store,state)}
    catch(e){failed=true;throw e}
  }
  // A committed result wins even if the parent died before updating its ledger.
  // An interrupted attempt releases its quota. Queued jobs remain reserved.
  for(const j of state.jobs){
    if(j.status==='running'){
      const done=existsSync(resultPath(j.id))?recover(j.id):null
      j.status=done?'done':'failed'
      j.finished=done?.finished||clock()
    }
  }
  commit()
  function current(){
    return !closed&&!failed&&clock()<validUntil&&state.period?.week===monday(clock())
  }
  async function refresh(){
    if(closed||failed||refreshing)return
    refreshing=true
    try{
      const now=clock(),week=monday(now)
      if(state.period?.week>week)throw Error('Clock moved backwards')
      const previous=state.period?.week===week?state.period:null
      const snapshot=await wallet.snapshot(previous,now)
      if(closed||week!==monday(clock()))return
      if(previous&&(previous.hash!==snapshot.hash||previous.snapshot!==snapshot.snapshot))throw Error('Unstable snapshot')
      if(!previous){
        challenges.clear()
        state.period={...snapshot,week}
      }
      const expired=state.jobs.filter(j=>!pending(j)&&j.finished<now-28*day)
      if(expired.length)state.jobs=state.jobs.filter(j=>!expired.includes(j))
      if(!previous||expired.length)commit()
      // Never remove evidence still referenced by the durable ledger.
      for(const j of expired)if(existsSync(resultPath(j.id)))unlinkSync(resultPath(j.id))
      validUntil=now+300000
    }catch(e){validUntil=0;throw e}
    finally{refreshing=false}
  }
  function status(){
    const active=state.jobs.find(pending)?.id??null
    const latest=state.jobs.findLast(j=>j.status==='done')?.id??null
    if(!current())return {enabled:false,active,latest}
    const {week,chainId,token,snapshot,minimum}=state.period
    const open=state.jobs.filter(pending).length<4&&state.jobs.filter(j=>j.week===week&&j.status!=='failed').length<64
      &&state.jobs.filter(j=>j.created>clock()-3600000).length<16
    return {enabled:true,open,active,latest,week,chainId,token,snapshot,minimum}
  }
  function requireRoom(){
    if(!current())deny('offline')
    if(!status().open)deny('capacity')
  }
  function challenge({address,preference}){
    requireRoom()
    if(typeof address!=='string'||!['Auto','Mist','Zip','Drift'].includes(preference))deny('rejected')
    address=wallet.normalize(address)
    if(!address)deny('rejected')
    const issued=clock()
    for(const [k,v] of challenges)if(v.issued<=issued-180000)challenges.delete(k)
    if(challenges.size>=128)deny('capacity')
    const {week,snapshot}=state.period
    const c={address,preference,nonce:hex(24),issued,week,snapshot}
    challenges.set(c.nonce,c)
    return {...c}
  }
  const ensureTime=c=>{
    if(!c||clock()<c.issued||clock()>=c.issued+180000||state.period?.week!==c.week)deny('rejected')
  }
  async function request({nonce,signature}){
    const c=challenges.get(nonce)
    challenges.delete(nonce)
    ensureTime(c)
    requireRoom()
    if(typeof signature!=='string'||!/^0x[0-9a-fA-F]{130}$/.test(signature))deny('rejected')
    if(verifying>=2)deny('capacity')
    verifying++
    try{
      const address=c.address,policy=state.period
      const payload=message(wallet.config.origin,policy,c)
      const valid=await wallet.verify({address,message:payload,signature}).catch(()=>false)
      if(!valid)deny('rejected')
      const tag=createHmac('sha256',state.key).update(c.week+' '+address.toLowerCase()).digest('hex')
      const used=()=>state.jobs.some(row=>row.tag===tag&&row.status!=='failed')
      if(used())deny('quota')
      if(!await wallet.eligible(address,policy))deny('ineligible')
      // Recheck after all asynchronous RPC work. Reserve and persist without yielding.
      ensureTime(c)
      requireRoom()
      if(used())deny('quota')
      const job={id:hex(16),created:clock(),week:c.week,tag,preference:c.preference,seed:randomInt(1,0x100000000),status:'queued'}
      state.jobs.push(job)
      commit()
      setImmediate(pump)
      return {id:job.id}
    }finally{verifying--}
  }
  let events=[]
  async function pump(){
    if(closed||failed||busy)return
    const j=state.jobs.find(j=>j.status==='queued')
    if(!j)return
    events=[]
    busy=true
    try{
      j.status='running'
      commit()
      const result=await run({seed:j.seed,preference:j.preference},e=>{if(events.length<256)events.push(e)})
      j.finished=clock()
      save(resultPath(j.id),{id:j.id,created:j.created,finished:j.finished,status:'done',events,...result})
      j.status='done'
    }catch{
      j.status='failed'
      j.finished=clock()
    }finally{
      try{commit()}catch{failed=true}
      busy=false
      if(closed)unlock()
      else setImmediate(pump)
    }
  }
  function read(id){
    const j=state.jobs.find(j=>j.id===id)
    if(!j)return null
    if(j.status==='done')return recover(id)
    return {id:j.id,created:j.created,status:j.status,progress:j.status==='running'?events.at(-1)??null:null}
  }
  setImmediate(pump)
  function close(){
    if(closed)return
    closed=true
    challenges.clear()
    if(!busy)unlock()
  }
  return {status,challenge,request,read,refresh,close}
}
