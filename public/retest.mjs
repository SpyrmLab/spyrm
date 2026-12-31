// SPDX-License-Identifier: MIT
// Both runs of every question stay together. MoMA instructions referring
// to the same artwork share a cluster. No prose likelihood is transferred
// from the older floating point decoder to Pythia 1.5.
const specs={brief:[48,96,192],writing:[24,256,80],external:[24,256,80],math:[64,256,160],dialogue:[16,256,64]}
const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
const need=ok=>{if(!ok)throw Error('Invalid native version comparison.')}
const hashes={
  'languages':'2383ca6f9e021c16509229a8556abe539da6fba259508d52b2f5bb0c999e5e5f',
  'languages-retest':'24d9bfcb0bcfe46f2d8a59f9e5a8be4634e229be6acaae21d1b210aef7d3ec9f',
  'notebooks':'fa4033f26c46134d3ff62b202a53527ab981430ca2e6e937ed170903fbda6d60',
  'notebooks-retest':'bcfd037226135b2a253ffcb38c5174a376a1560bf623f02977497ada1b4e3db4',
  field:'b1535a69c954934540eb563b55c72795b514c2c368e1d2aaac324d9ef8f30635',
  retest:'ad3d1680d3479130f3a5a09f2a68dd1115fc64b51127dc83e7e1495968c2c296'
}
export function referenceHash(key){
  need(Object.hasOwn(hashes,key))
  return hashes[key]
}
export function verifiedFiles(field,retest){
  need(field===hashes.field&&retest===hashes.retest)
}
// Web Crypto is optional on a local, non-secure development origin.
// The build checks both files, and the scored pairs are validated below.
export async function readEvidence(which,text){
  need(Object.hasOwn(hashes,which)&&typeof text==='string'&&text.length<2000000)
  if(globalThis.crypto?.subtle){
    const value=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
    need(Array.from(new Uint8Array(value),b=>b.toString(16).padStart(2,'0')).join('')===hashes[which])
  }
  return JSON.parse(text)
}
const sum=(rows,f)=>rows.reduce((n,r)=>n+Number(f(r)),0)
export const metricFor=task=>task==='math'?'number':['writing','dialogue'].includes(task)?'prose':'exact'

export function pairedStats(task,left,right){
  const k=metricFor(task),seen=new Map(),first=left[0].cases
  need(left.length===2&&right.length===2&&first.length===specs[task][0])
  let wins=0,losses=0
  for(const [i,a] of left.entries()){
    const b=right[i]
    need(a.seed===[42,91][i]&&(b.seed===a.seed||b.seed===0))
    need(a.cases.length===first.length&&b.cases.length===first.length)
    for(const [j,x] of a.cases.entries()){
      const y=b.cases[j]
      need(x.id===y.id&&x.id===first[j].id&&typeof x[k]==='boolean'&&typeof y[k]==='boolean')
      const cluster=task==='brief'?x.id.slice(0,x.id.lastIndexOf('-')):x.id
      seen.set(cluster,1+(seen.get(cluster)||0))
      wins+=Number(x[k]&&!y[k])
      losses+=Number(y[k]&&!x[k])
    }
  }
  const n=first.length*2
  need(new Set(first.map(c=>c.id)).size===first.length)
  need(Array.from(seen.values()).every(count=>count===(task==='brief'?4:2)))
  return {wins,losses,clusters:seen.size,n,delta:(wins-losses)/n}
}
function gap(task,left,right,data){
  const actual=pairedStats(task,left,right)
  need(Object.keys(actual).every(k=>actual[k]===data[k]))
  need([data.low,data.high].every(n=>Number.isFinite(n)&&Math.abs(n)<=1)&&data.low<=data.high)
}

export function readRetest(data,field){
  const {protocol:p,training,results,gaps}=data
  need(data.format===1&&data.version==='1.5.0'&&data.commit==='ff593a045a01fc65825b304f70214a842672d15d'&&
    data.reference===hashes.field&&
    data.model==='fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe'&&
    data.questions===176&&data.answers===1056&&data.adapters===8&&hash(data.fingerprint))
  need(p.format===1&&p.version===data.version&&p.commit===data.commit&&p.model===data.model&&hash(p.binary)&&p.cpu===true&&
    p.seeds.join(',')==='42,91'&&p.repeat.join(',')==='1,1.1'&&p.temperature===0&&training.length===8&&results.length===30)
  const fits=new Map()
  for(const {meta,adapter,selectedStep,initial,validation} of training){
    const {task,seed,recipe}=meta,key=task+'-'+seed
    need(Object.hasOwn(specs,task)&&task!=='external'&&[42,91].includes(seed)&&meta.engine==='pythia'&&meta.base===data.model)
    need(!fits.has(key)&&hash(adapter)&&adapter!==data.model&&recipe.limit===specs[task][1]&&recipe.batch===2&&
       recipe.epochs===(task==='brief'?3:2)&&Object.entries(p.recipe[task]).every(([k,v])=>recipe[k]===v))
    need(meta.steps===specs[task][2]&&Number.isInteger(selectedStep)&&selectedStep>0&&selectedStep<=meta.steps&&
       selectedStep%(meta.steps/recipe.epochs)===0&&[initial,validation].every(n=>Number.isFinite(n)&&n>0))
    need(meta.lessons===(task==='dialogue'?p.dialogue:p.lessons)&&meta.train===p.inputs[task]['train.jsonl']&&
       meta.validation===p.inputs[task]['validation.jsonl'])
    fits.set(key,adapter)
  }
  need(new Set(fits.values()).size===8)
  const lengths=data.referenceLengths
  need(lengths.format===1&&lengths.reference===data.reference&&lengths.limit===256&&lengths.results.length===12)
  const comparisons={}
  for(const [task,[count,limit]] of Object.entries(specs)){
    const k=metricFor(task)
    const original=engine=>[0,42,91].map(seed=>field.results.find(r=>r.task===task&&r.seed===seed&&r.engine===engine))
    const old=original('pythia'),spyrm=original('spyrm')
    const source=task==='external'?'writing':task
    const native=repeat=>[0,42,91].map((seed,i)=>{
      const r=results.find(v=>v.task===task&&v.seed===seed&&v.repeat===repeat)
      need(r&&r.source===source&&r.limit===limit&&r.cases.length===count&&hash(r.prompts)&&hash(r.raw)&&
        r.checkpoint===(seed?fits.get(source+'-'+seed):data.model))
      need(r.cases.every((c,j)=>c.id===old[i].cases[j].id&&c.id===spyrm[i].cases[j].id&&hash(c.hash)&&
        typeof c[k]==='boolean'&&Number.isInteger(c.generated)&&c.generated>=0&&c.generated<=limit&&c.capped===(c.generated===limit)))
      need(sum(r.cases,c=>c[k])===r.passed&&sum(r.cases,c=>c.capped)===r.capped&&
        r.cases.filter((c,j)=>c.hash===old[i].cases[j].hash).length===r.same)
      return r
    })
    const first=native('1'),second=native('1.1'),g=gaps[task]
    need(new Set([...first,...second].map(r=>r.prompts)).size===1)
    gap(task,spyrm.slice(1),first.slice(1),g.primary)
    gap(task,spyrm.slice(1),second.slice(1),g.loops)
    gap(task,first.slice(1),old.slice(1),g.version)
    gap(task,second.slice(1),first.slice(1),g.penalty)
    gap(task,first.slice(1),[first[0],first[0]],g.learning)
    const withCounts=runs=>runs.map(row=>{
      if(k!=='prose')return row
      const side=lengths.results.find(e=>e.engine===row.engine&&e.seed===row.seed&&e.task===task)
      need(side&&side.checkpoint===row.checkpoint&&side.cases.length===count)
      const cases=row.cases.map((c,i)=>{
        const v=side.cases[i]
        need(v.id===c.id&&v.hash===c.hash&&Number.isInteger(v.generated)&&v.generated>=0&&
          v.generated<=limit&&v.capped===(v.generated===limit))
        return {...c,capped:v.capped}
      })
      return {...row,cases}
    })
    comparisons[task]=[withCounts(spyrm),withCounts(old),first,second]
  }
  return (task,seed)=>{
    need(Object.hasOwn(comparisons,task)&&[0,42,91].includes(seed))
    const score=arms=>{
      const answers=arms.flatMap(r=>r.cases)
      const k=metricFor(task)
      const result={n:answers.length,ok:sum(answers,c=>c[k])}
      if(k==='prose'){
        result.capped=sum(answers,c=>c.capped)
        result.below=sum(answers,c=>c.prose&&!c.capped)
      }
      return result
    }
    return {gap:seed?null:gaps[task].primary,rows:comparisons[task].map(([base,...fits],i)=>{
      const trained=seed?fits.filter(r=>r.seed===seed):fits
      return {engine:['Spyrm','1.3.1','1.5.0','1.5.0'][i],repeat:i===3?'1.1':'1.0',base:score([base]),...score(trained)}
    })}
  }
}
