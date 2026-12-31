// SPDX-License-Identifier: MIT
// The 4B instructor follows the same input path as a user in the lab.
// These results are never part of the paired 0.5B engine comparison.
import {createHash} from 'node:crypto'
import {createReadStream,existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {Composer} from '../compose.mjs'
import {Generation} from '../generative.mjs'
import {spanText,locateQuote,readingRequest,quotePrompt} from '../engine/reading.mjs'
import {teacher} from '../local.mjs'

const hash=text=>createHash('sha256').update(text).digest('hex')
const digests=['16690392c1f4f95daa4e1073eedea9dffb6efec2b34c94117f56f321374e0d28',
  'a07764e1276ab626727a2dad4f1abee8979abceeaec29726f1813ecadcdc1c76']
const read=path=>JSON.parse(readFileSync(path,'utf8'))
const save=(path,obj)=>{
  writeFileSync(path+'.tmp',JSON.stringify(obj,null,2)+'\n',{mode:0o600})
  renameSync(path+'.tmp',path)
}
function cases(root){
  const [member,bridge]=['member-tests.json','bridge-tests.json'].map((file,i)=>{
    const raw=readFileSync(join(root,file))
    if(hash(raw)!==digests[i])throw Error('Unexpected passage set.')
    return JSON.parse(raw)
  })
  return [...member.reading.id,...member.reading.ko,...bridge.test]
}
const followup='5eb10d3696dcd987be05da8fcc0a3e84d9596e0b5199b6d4031979fd3a460c99'
async function run(work,root,dest,{confirm,original}){
  const checksum=createHash('sha256')
  for await(const bytes of createReadStream(teacher))checksum.update(bytes)
  const sources=['compose.mjs','engine/reading.mjs','engine/output-language.mjs']
  const meta={format:1,task:'reading',model:checksum.digest('hex'),tests:confirm?[followup]:digests,limit:128,seed:42,
    method:original?'original':'sourceBound',
    source:sources.map(name=>hash(readFileSync(new URL('../'+name,import.meta.url))))}
  let refs
  if(confirm){
    const bytes=readFileSync(confirm)
    if(hash(bytes)!==followup)throw Error('Expected the independent confirmation split.')
    refs=JSON.parse(bytes).test
  }else refs=cases(root)
  mkdirSync(work,{recursive:true,mode:0o700})
  const log=join(work,'reading.json')
  const record=existsSync(log)?read(log):{meta,rows:[]}
  if(JSON.stringify(record.meta)!==JSON.stringify(meta)||record.rows.length>refs.length)throw Error('Use a fresh work directory.')
  const temp=mkdtempSync(join(tmpdir(),'spyrm-passages-'))
  const ctrl=new AbortController(),stop=()=>ctrl.abort()
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
  try{
    // This experiment isolates the revised prompt and grammar. The
    // additional support review has its own disjoint evaluation.
    const composer=new Composer({gen:new Generation({dir:temp})},{checkQuote:false})
    const results=[]
    for(const [i,row] of refs.entries()){
      const parts=row.question.split('\n\n')
      if(parts.length!==3)throw Error('Expected a passage and question.')
      const [,passage,prompt]=parts
      const request=(original?readingRequest:quotePrompt)(prompt,passage),input=hash(request)
      if(!record.rows[i]){
        const start=Date.now()
        let answer
        if(original){
          const stats={}
          const text=await composer.teach('reading',request,join(temp,'input'),meta.limit,ctrl,()=>{},'',stats)
          answer={...stats,text,stats:{quote:text.trim()!=='∅'&&locateQuote(passage,text)}}
        }else{
          await composer.draft({task:'reading',mode:'echo',prompt,passage,limit:meta.limit},
            event=>{if(event.kind==='done')answer=event.first},ctrl.signal)
          if(!answer?.sourceBound)throw Error('Missing source constraint.')
        }
        if(!answer?.text?.trim())throw Error('Missing response.')
        record.rows.push({key:row.key,input,text:answer.text,output:hash(answer.text),tokens:answer.tokens,
          elapsed:Date.now()-start,clipped:answer.clipped,found:!!answer.stats.quote})
        save(log,record)
        if((i+1)%8===0)console.log('reading',i+1,'/',refs.length)
      }
      const r=record.rows[i]
      if(r.input!==input||r.key!==row.key||r.output!==hash(r.text)||r.found!==!!(r.text.trim()!=='∅'&&locateQuote(passage,r.text)))
        throw Error('Invalid cached response.')
      results.push({id:row.key,group:row.lang==='en'?row.kind:row.lang,hash:r.output,found:r.found,
        abstained:r.text.trim()==='∅',exact:spanText(r.text)===spanText(row.answer),clipped:r.clipped,tokens:r.tokens,ms:r.elapsed})
    }
    const summary={}
    for(const group of ['id','ko','bridge','comparison',...(confirm?['present','absent']:[])]){
      const rows=results.filter(r=>r.group===group)
      if(rows.length!==(confirm?64:32))throw Error('Incomplete group.')
      const count=k=>rows.filter(r=>r[k]).length
      summary[group]={count:rows.length,exact:count('exact'),found:count('found'),abstained:count('abstained'),clipped:count('clipped')}
    }
    save(dest,{meta,summary,results})
    console.log(summary)
  }finally{
    process.off('SIGINT',stop)
    process.off('SIGTERM',stop)
    rmSync(temp,{recursive:true,force:true})
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [work,root,dest,...options]=process.argv.slice(2)
  const original=options[0]==='--original'
  if(original)options.shift()
  const confirm=options[0]==='--confirm'&&options[1]
  if(!work||!root||!dest||options.length!==(confirm?2:0))
    throw Error('Use PRIVATE_WORK_DIRECTORY BENCHMARK_DATA_DIRECTORY REPORT.json [--original] [--confirm FILE]')
  await run(resolve(work),resolve(root),resolve(dest),{confirm,original})
}
