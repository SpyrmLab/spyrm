// SPDX-License-Identifier: MIT
// Local stdio only. No filesystem tools, shell, arbitrary paths, or lab API.
import {readFile} from 'node:fs/promises'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {checkCatalog} from '../public/market-core.mjs'
import {predict} from '../engine/features.mjs'
import {EvidenceIndex} from '../public/library/evidence.mjs'
import {propose} from './repair.mjs'
import {capabilities} from '../local.mjs'

const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
const str=maxLength=>({type:'string',minLength:1,maxLength})
const tool=(name,description,properties,execute)=>({name,description,execute,
  inputSchema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},
  annotations:{readOnlyHint:true,openWorldHint:false}})
const read=async path=>JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'))
const error=(id,code,message)=>({jsonrpc:'2.0',id,error:{code,message}})
export async function session(){
  const {version}=await read('../package.json')
  const rows=await checkCatalog(await read('../public/market.json'))
  const tools=[
    tool('spyrm_models','List the checked starter classifiers, label sets and license information.',{},()=>
      rows.map(({title,id,license,model,benchmark})=>({title,id,license,labels:model.labels,benchmark}))),
    tool('spyrm_route','Classify a message. An oos decision needs human review. Scores are estimates.',
      {id:{type:'string',enum:rows.map(r=>r.id)},text:str(512)},({id,text})=>{
        const {model}=rows.find(r=>r.id===id)
        return {...predict(text,model),threshold:model.cut}
      }),
    tool('spyrm_evidence','Find up to four matching passages in text supplied for this one call.',
      {question:str(512),text:str(24000)},({question,text})=>{
        const index=new EvidenceIndex()
        const parts=text.split(/\n+/).map((text,i)=>({unit:'paragraph',n:i+1,text}))
        index.add({id:'input',name:'Selection',parts})
        return index.lookup(question).map(({quote,n})=>({paragraph:n,quote}))
      })
  ]
  if(capabilities.teacher)tools.push(tool('spyrm_repair_js','Draft a syntax-checked JavaScript edit with the local model. Review before applying. No code runs.',
    {source:str(2400),issue:str(600)},propose))
  let phase=0
  return async (req,signal)=>{
    const {id,method,params={}}=req||{}
    if(!req||req.jsonrpc!=='2.0'||typeof method!=='string'||(id!==undefined&&typeof id!=='string'&&!Number.isSafeInteger(id)))
      return error(null,-32600,'Invalid Request')
    if(id===undefined){
      if(method==='notifications/initialized'&&phase===1)phase=2
      return
    }
    const send=result=>({jsonrpc:'2.0',id,result})
    if(method==='ping')return send({})
    if(!params||typeof params!=='object'||Array.isArray(params))return error(id,-32602,'Invalid params')
    if(method==='initialize'&&!phase){
      phase=1
      return send({protocolVersion:versions.includes(params.protocolVersion)?params.protocolVersion:versions[0],
        capabilities:{tools:{}},serverInfo:{name:'spyrm',version}})
    }
    if(phase!==2)return error(id,-32002,'Initialize the session first')
    if(method==='tools/list')return send({tools:tools.map(({execute,...info})=>info)})
    if(method!=='tools/call')return error(id,-32601,'Method not found')
    const t=tools.find(row=>row.name===params.name)
    if(!t)return error(id,-32602,'Unknown tool')
    const args=params.arguments===undefined?{}:params.arguments
    const fields=Object.entries(t.inputSchema.properties)
    if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).length!==fields.length||
      !fields.every(([k,s])=>Object.hasOwn(args,k)&&typeof args[k]==='string'&&args[k].trim()&&
        (s.enum?s.enum.includes(args[k]):args[k].length<=s.maxLength)))return error(id,-32602,'Invalid tool input')
    try{
      const value=await t.execute(args,signal)
      return send({content:[{type:'text',text:JSON.stringify(value)}]})
    }catch{return send({isError:true,content:[{type:'text',text:'Tool failed locally. Check the input and installed runtime.'}]})}
  }
}
export async function serve(input,output){
  const dispatch=await session()
  const reply=async msg=>{
    if(msg&&!output.write(JSON.stringify(msg)+'\n'))await once(output,'drain')
  }
  // A long draft must not block cancellation, pings or classification.
  let draft
  async function handle(msg){
    if(msg?.jsonrpc==='2.0'&&msg.method==='notifications/cancelled'&&msg.id===undefined){
      if(draft&&msg.params?.requestId===draft.id)draft.controller.abort()
      return
    }
    if(msg?.method!=='tools/call'||msg.params?.name!=='spyrm_repair_js'||msg.id===undefined)
      return reply(await dispatch(msg))
    if(draft)return reply(error(msg.id,-32000,'One draft at a time'))
    const controller=new AbortController()
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(120000)])
    draft={id:msg.id,controller}
    draft.done=dispatch(msg,signal).then(res=>controller.signal.aborted?undefined:reply(res))
      .catch(()=>controller.abort()).finally(()=>{draft=undefined})
  }
  let pending='',skip=false
  input.setEncoding('utf8')
  const stop=()=>input.destroy()
  const signals=input===process.stdin?['SIGINT','SIGTERM']:[]
  for(const name of signals)process.once(name,stop)
  try{
    for await(const chunk of input){
      let pos=0
      while(pos<chunk.length){
        const end=chunk.indexOf('\n',pos)
        if(!skip)pending+=chunk.slice(pos,end<0?chunk.length:end)
        if(pending.length>131072){skip=true;pending=''}
        if(end<0)break
        if(skip)await reply(error(null,-32600,'Message too long'))
        else if(pending.trim()){
          let msg
          try{msg=JSON.parse(pending)}catch{await reply(error(null,-32700,'Parse error'))}
          if(msg!==undefined)await handle(msg)
        }
        pending='';skip=false;pos=end+1
      }
    }
  }finally{
    for(const name of signals)process.removeListener(name,stop)
    if(draft){draft.controller.abort();await draft.done}
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url))await serve(process.stdin,process.stdout)
