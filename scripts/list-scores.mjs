// SPDX-License-Identifier: MIT
// Offline and independent of the two main studies. Uses the native
// completions as saved by field_predict.py, with no answer repairs.
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {deepStrictEqual,ok} from 'node:assert/strict'
import {listCheck,grounded} from '../engine/list-check.mjs'

const lessons='ba3348703b3f07f44d49c55147313c8a3a81d66c2ed0da738d1f985a9017ac36'
const model='fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe'
const pythia='04020392c7a817b6311912d6ad229c1c6ff83e9e'
const engines=['spyrm','pythia']
const hash=b=>createHash('sha256').update(b).digest('hex')
const recipe={batch:2,epochs:1,rate:.000075,window:432,limit:192}
const task='lists',seeds=[42,91]

export function summarizeLists(cases){
  const summary={}
  for(const key of ['extracted','formatted']){
    const group=cases.filter(c=>c.group===key)
    summary[key]={passed:group.filter(c=>c.pass).length,total:group.length}
  }
  return summary
}

// Pair by question and average the two seeds before resampling.
export function listDifference(runs,group){
  const deltas=new Map()
  for(const run of runs){
    if(!run.seed)continue
    const sign=run.engine==='spyrm'?1:-1
    for(const c of run.cases)if(c.group===group)
      deltas.set(c.id,(deltas.get(c.id)??0)+sign*Number(c.pass)/seeds.length)
  }
  const pairs=[...deltas.values()],n=pairs.length
  if(!n)throw Error('No list pairs.')
  let state=23
  const draw=()=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0
    return pairs[Math.floor(n*state/4294967296)]
  }
  const samples=Array.from({length:5000},()=>pairs.reduce(s=>s+draw(),0)/n).sort((a,b)=>a-b)
  return {task:group,metric:'exact',n,delta:pairs.reduce((a,b)=>a+b,0)/n,low:samples[125],high:samples[4875]}
}

export function scoreLists(lessonsPath,work){
  const raw=readFileSync(lessonsPath)
  deepStrictEqual(hash(raw),lessons)
  const {train,validation,test}=JSON.parse(raw).lessons.lists
  const keys=test.map(r=>r.key)
  const bytes=file=>readFileSync(join(work,'lists',file))
  const json=file=>JSON.parse(bytes(file))
  deepStrictEqual(json('tokens.json').map(x=>x.key),train.concat(validation).map(x=>x.key))
  const training=[],results=[]
  for(const seed of [0,...seeds])for(const engine of engines){
    const name=engine+'-'+seed
    let checkpoint=model
    if(seed){
      const saved=json(name+'.json')
      const weights=engine==='spyrm'?'adapters.safetensors':'adapter_model.safetensors'
      checkpoint=hash(bytes(join(name,weights)))
      deepStrictEqual(saved.adapter,checkpoint)
      deepStrictEqual(saved.meta,{task,seed,engine,steps:64,recipe,base:model,lessons,
        train:hash(bytes('train.jsonl')),validation:hash(bytes('validation.jsonl'))})
      const {trainSeconds,selectedStep,initial,validation:loss}=saved
      ok([trainSeconds,selectedStep,initial,loss].every(v=>Number.isFinite(v)&&v>0))
      training.push({task,seed,engine,checkpoint,trainSeconds,selectedStep,initial,validation:loss})
    }
    const run=json('lists-'+name+'-answers.json')
    deepStrictEqual(run.meta,{task,engine,seed,source:task,checkpoint,lessons,limit:recipe.limit})
    deepStrictEqual(run.keys,keys)
    deepStrictEqual(run.answers.length,keys.length)
    const cases=run.answers.map((text,i)=>{
      const {key:id,answer,mode}=test[i]
      ok(listCheck(mode,answer,answer))
      return {id,group:grounded(mode)?'extracted':'formatted',mode,hash:hash(text.trim()),pass:listCheck(mode,answer,text)}
    })
    results.push({engine,seed,checkpoint,summary:summarizeLists(cases),cases})
  }
  const matched=results[0].cases.filter((row,i)=>results[1].cases[i].hash===row.hash).length
  const differences=['extracted','formatted'].map(group=>listDifference(results,group))
  return {format:1,task,model,pythia,lessons,recipe,seeds,differences,matched,total:keys.length,training,results}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [path,work,out]=process.argv.slice(2)
  if(!out)throw Error('Expected LIST_TESTS WORK OUTPUT.')
  const report=scoreLists(path,work)
  for(const {seed,engine,summary} of report.results)console.log(engine,seed,summary)
  console.log('Base completions matching after trim',report.matched,'/',report.total)
  writeFileSync(out,JSON.stringify(report,null,2)+'\n')
}
