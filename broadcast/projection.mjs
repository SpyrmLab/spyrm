// SPDX-License-Identifier: MIT
import {createHash} from 'node:crypto'
// Producer side only. Start every public document from an explicit set of
// scalar fields. Private run handles, imports and model memory stay in Lab.
const names=['Echo','Pip','Mist','Zip','Drift','Kip']
const sets=['tools','travel','inbox']
const credits=new Map([['PolyAI/banking77','CC-BY-4.0'],['clinc/clinc_oos','CC-BY-3.0'],['sonos-nlu-benchmark/snips_built_in_intents','CC0-1.0']])
export const modelKey=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const fieldKey=value=>typeof value==='string'&&/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(value)
const fields=(input,allowed)=>Object.fromEntries(allowed.split(' ').flatMap(name=>{
  const v=input?.[name]
  return typeof v==='string'&&v.length<=512||typeof v==='boolean'||Number.isFinite(v)||v===null?[[name,v]]:[]
}))
const strings=(v,max=36)=>Array.isArray(v)?v.filter(x=>typeof x==='string'&&x.length<=512).slice(0,max):[]
const numbers=v=>Array.isArray(v)?v.filter(Number.isFinite).slice(0,60):[]
const mapActors=(s,fn)=>Object.fromEntries(names.filter(a=>s?.[a]).map(a=>[a,fn(s[a])]))
function status(x){
  const out=fields(x,'actor task time decisions action mode accuracy done total count rows cycle name seq thread ms vocabulary label missed problem')
  if(x.last)out.last=fields(x.last,'action cycle time ms')
  for(const key of ['options','topics'])if(x[key])out[key]=strings(x[key])
  return out
}
function trace(x){
  const sample=x.sample
  if(!sample||sample.private)return null
  return {...fields(x,'time cycle'),sample:{...fields(sample,'mode count classes cut logNormalizer held'),
    private:true,features:sample.features.map(f=>fields(f,'index value')),
    outputs:sample.outputs.map(o=>({...fields(o,'index logit probability residual'),weights:numbers(o.weights)}))}}
}
function history(h,details=false){
  const metrics=row=>fields(row,'mode correct total score loss accuracy review epoch gained lost slice stress reason unknownSent unknown wrong cut baseline fresh')
  const entry=fields(h,'dataset cycle goal chosen improved sliceSize stressSize started time duration outcome problem legacy')
  if(h.weak)entry.weak=fields(h.weak,'label index total errors')
  if(h.before)entry.before=metrics(h.before)
  if(h.test)entry.test=metrics(h.test)
  if(h.rows)entry.rows=h.rows.map(metrics)
  if(h.actions)entry.actions=fields(h.actions,names.join(' '))
  if(details){
    entry.events=(h.events||[]).filter(e=>names.includes(e.actor)).map(status)
    entry.curves=mapActors(h.curves,numbers)
  }
  return entry
}
function external(source){
  const {repo,url,license}=source
  if(!credits.has(repo)||credits.get(repo)!==license||url!=='https://huggingface.co/datasets/'+repo||
     !modelKey(source.digest)||!/^[a-f\d]{40}$/.test(source.revision))throw Error('Unapproved provenance')
  return fields(source,'key name description url repo license attribution revision digest fetchedAt licenseUrl modification')
}
export function projectArchive(o){
  const sources=o.sources.filter(x=>fieldKey(x.id)).map(x=>({
    ...external(x),id:x.id,counts:fields(x.counts,'train val test')
  }))
  const allow=new Set([...sets,...sources.map(x=>x.id)])
  const cycles=o.cycles.filter(h=>!h.dataset||allow.has(h.dataset)).slice(0,80).map(h=>history(h,true))
  const reports=o.reports.slice(0,90).map(r=>({
    ...fields(r,'date cycles promoted retained failed interrupted decisions discovered partial fresh reused'),
    datasets:r.datasets.filter(d=>allow.has(d.id)).map(d=>fields(d,'id name correct total experiments wrongOutside outside lastCycle'))
  }))
  return {sources,cycles,reports}
}
export function projectState(s,archive){
  const allow=new Set([...sets,...archive.sources.map(x=>x.id)])
  if(s.dataset&&!allow.has(s.dataset))throw Error('Source not indexed')
  const state=fields(s,'seq cycle enabled available phase problem dataset next started completed networkDiscovery goal')
  state.titles=fields(s.titles,[...allow].join(' '))
  state.agents=mapActors(s.agents,status)
  if(Object.keys(state.agents).length!==6)throw Error('Incomplete roster')
  state.samples=mapActors(s.samples,trace)
  state.curves=mapActors(s.curves,numbers)
  state.history=s.history.filter(h=>allow.has(h.dataset)).slice(0,2).map(h=>history(h))
  state.log=s.log.filter(e=>names.includes(e.actor)).slice(0,96).map(status)
  if(s.discovery)state.discovery=fields(s.discovery,'status name count time next id rows problem')
  return state
}
export function projectGallery(index,archive){
  const datasets=index.datasets.flatMap(d=>{
    const listed=archive.sources.find(s=>s.id===d.id)
    if(!listed&&!sets.includes(d.id))return []
    if(listed&&external(d.source).digest!==listed.digest)throw Error('Inconsistent catalog')
    const source=listed?external(d.source):d.id==='travel'?
      {name:'CLINC150 · Larson et al. (2019) · eight intents',license:'CC BY 3.0',url:'https://github.com/clinc/oos-eval'}:
      {name:'Spyrm',license:'MIT',url:null}
    return [{...fields(d,'id name description sample'),source,samples:strings(d.samples,6),labels:strings(d.labels,24),
      models:d.models.filter(m=>modelKey(m.id)).slice(0,8).map(m=>fields(m,'id name cut mode cycle actor champion correct total accuracy split'))}]
  })
  return {lab:true,datasets}
}
export function checkWeights(model,dataset){
  const allowed='format mode labels vocab scale novelty weights cut source'.split(' ')
  if(Object.keys(model).some(k=>!allowed.includes(k))||model.format!=='spyrm-router-v1'||
    !Array.isArray(model.labels)||JSON.stringify(model.labels)!==JSON.stringify(dataset.labels)||
    model.scale.length*model.labels.length!==model.weights.length||!model.weights.every(Number.isFinite)||
    !model.scale.every(Number.isFinite)||!Object.values(model.vocab).every(Number.isSafeInteger)||
    !Number.isFinite(model.cut)||!Number.isFinite(model.novelty))throw Error('Invalid public checkpoint')
  if(!sets.includes(dataset.id)&&external(model.source).digest!==dataset.source.digest)throw Error('Unknown training source')
  return {...model,source:dataset.source}
}

// Only the filtered, independently identified payload crosses the visitor boundary.
export function projectCheckpoint(raw,inputId,dataset){
  const hash=data=>createHash('sha256').update(data).digest('hex')
  if(hash(raw)!==inputId)throw Error('Invalid model digest')
  const safe=checkWeights(JSON.parse(raw),dataset)
  const body=JSON.stringify(safe)
  return {safe,body,id:hash(body)}
}
