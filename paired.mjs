// SPDX-License-Identifier: MIT
// Optional private comparisons. Only the offline installer can register weights.
import {createHash,randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {lstatSync,readFileSync} from 'node:fs'
import {open,lstat,mkdir,writeFile,rm} from 'node:fs/promises'
import {constants} from 'node:fs'
import {members} from './engine/members.mjs'
import {chatPrompt} from './engine/field-lessons.mjs'

export const pairRoot=process.env.SPYRM_PAIRS||join(import.meta.dirname,'runtime','pairs')
const systems={
  writing:'You are a helpful writing assistant. Follow the brief and return the finished piece directly.',
  languages:'Answer the user directly, in the language requested or in the same language as the question. Follow all constraints. Avoid inventing details.',
  tables:'Read the given table. Return only the short answer to the question. Use an exact cell value or give the count in digits. No explanation.',
  entailment:'Use the passage only. Does the claim follow? Reply with exactly one word. Use yes if it follows, no if it conflicts with the passage, or unknown if there is not enough information.'
}
const lessons=['writing','languages','plain','styled','tables','entailment']
const sha=data=>createHash('sha256').update(data).digest('hex')
const isHash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
const need=v=>{if(!v)throw Error('Invalid comparison or mismatched weights.')}
const keys=(obj,list)=>obj&&Object.keys(obj).length===list.length&&list.every(key=>Object.hasOwn(obj,key))

export function pairKey(member,lesson){
  need(members.includes(member)&&lessons.includes(lesson))
  return [member,lesson].join('/')
}
export function validatePairs(rows){
  need(Array.isArray(rows)&&rows.length>=1&&rows.length<=members.length*lessons.length)
  const seen=new Set()
  for(const row of rows){
    need(keys(row,['member','lesson','before','after']))
    const key=pairKey(row.member,row.lesson)
    need(!seen.has(key)&&isHash(row.before)&&isHash(row.after)&&row.before!==row.after)
    seen.add(key)
  }
  return rows
}
function registry(root){
  try{
    const file=join(root,'index.json')
    const info=lstatSync(file)
    need(info.isFile()&&info.size<=24000&&lstatSync(root).isDirectory())
    const data=JSON.parse(readFileSync(file,'utf8'))
    need(data.format==='spyrm-pairs-1')
    return validatePairs(data.pairs)
  }catch{return []}
}
async function bytes(dir,name,limit=16384){
  const file=join(dir,name)
  need((await lstat(file)).isFile())
  const handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW)
  try{
    const info=await handle.stat()
    need(info.isFile()&&info.size>0&&info.size<=limit)
    const data=await handle.readFile()
    need(data.length===info.size)
    return data
  }finally{await handle.close()}
}

export async function readAdapter(folder){
  need((await lstat(folder)).isDirectory())
  const record=await bytes(folder,'generative.json')
  const config=await bytes(folder,'adapter_config.json')
  const weights=await bytes(folder,'adapters.safetensors',32*1024*1024)
  const meta=JSON.parse(record)
  need(meta.format==='spyrm-generative-1'&&meta.bos===false&&
    meta.base?.['model.safetensors']==='fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe'&&
    meta.config===sha(config)&&meta.weights===sha(weights)&&JSON.parse(config).fine_tune_type==='lora')
  const files={'generative.json':record,'adapter_config.json':config,'adapters.safetensors':weights}
  return {meta,files}
}

export function checkLineage(a,b){
  need(a.weights!==b.weights&&b.parent===a.weights&&a.config===b.config)
  need(keys(a.base,Object.keys(b.base))&&Object.keys(b.base).every(k=>a.base[k]===b.base[k]))
}

export class PairBench{
  constructor(team,root=pairRoot){
    this.team=team
    this.root=root
    this.entries=registry(root)
  }
  status(){
    const {gen,current}=this.team
    return {busy:!!(gen.busy||current),pairs:gen.available&&gen.field?this.entries:[]}
  }
  async draft(data,emit,signal){
    signal.throwIfAborted()
    const {busy,pairs}=this.status()
    need(!busy&&keys(data,['lesson','member','prompt','before','after','mode','limit']))
    const {member,lesson,before,after,prompt,limit,mode}=data
    need(pairs.some(p=>p.member===member&&p.lesson===lesson&&p.before===before&&p.after===after))
    need(typeof prompt==='string'&&prompt.trim()&&prompt.length<=3000&&!/[\0\uD800-\uDFFF]|<\||\|>/u.test(prompt))
    need([8,40,128,256,384,512,896,1024].includes(limit)&&(mode==='greedy'||mode==='prose'&&!['tables','entailment'].includes(lesson)))
    const content=chatPrompt({system:{writing:systems[lesson]||systems.writing}},'writing',prompt)
    const {gen}=this.team
    const id='draft-'+randomUUID(),dir=join(gen.root,id)
    const ctrl=gen.acquire(id)
    const stop=()=>ctrl.abort()
    signal.addEventListener('abort',stop,{once:true})
    let made=false
    try{
      const folder=side=>join(this.root,data[side])
      need((await lstat(this.root)).isDirectory())
      const a=(await readAdapter(folder('before'))).meta
      const b=(await readAdapter(folder('after'))).meta
      need(a.weights===before&&b.weights===after)
      checkLineage(a,b)
      ctrl.signal.throwIfAborted()
      await mkdir(dir,{mode:0o700})
      made=true
      const path=join(dir,'prompts.jsonl')
      await writeFile(path,JSON.stringify({prompt:content})+'\n',{mode:0o600,flag:'wx'})
      for(const side of ['before','after']){
        ctrl.signal.throwIfAborted()
        emit({kind:'start',side})
        const start=performance.now()
        const args=['predict','--stream',...(mode==='prose'?['--prose']:[]),'--adapter',folder(side),'--prompts',path,'--max-tokens',String(limit)]
        ctrl.signal.throwIfAborted()
        const result=await gen.run(args,ctrl,part=>{
          if(part.kind==='partial'&&!ctrl.signal.aborted)emit({kind:'partial',side,text:part.text,tokens:part.tokens})
        },gen.field.base)
        ctrl.signal.throwIfAborted()
        const text=result.predictions?.[0],tokens=result.tokens?.[0]
        need(typeof text==='string'&&text.length<=65536&&Number.isInteger(tokens)&&tokens>=0&&tokens<=limit)
        emit({kind:'answer',side,text,tokens,ms:Math.round(performance.now()-start)})
      }
      ctrl.signal.throwIfAborted()
      emit({kind:'done'})
    }catch(error){
      if(signal.aborted)throw error
      throw Error(/^Each example must fit /.test(error.message)?'Shorten the prompt.':'Could not complete this comparison.')
    }finally{
      signal.removeEventListener('abort',stop)
      try{if(made)await rm(dir,{recursive:true,force:true})}finally{gen.release(id)}
    }
  }
}
