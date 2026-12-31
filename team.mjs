// SPDX-License-Identifier: MIT
// Echo owns scheduling and admission. Five persistent specialists exchange
// structured-cloned results. No sleep, replay timer or generated job status.
import {Worker,workerData,parentPort,threadId} from 'node:worker_threads'
import {readFileSync} from 'node:fs'
import {validate} from './engine/data.mjs'
import {teachers,recipes,selectCandidate} from './engine/experiment.mjs'
import {better} from './engine/training.mjs'
import {trace} from './engine/trace.mjs'

const {config,data,privateData,prior,generation}=workerData
const start=performance.now(),workers=[]
const notify=work=>parentPort.postMessage({kind:'team',work:{actor:'Echo',thread:threadId,state:'working',...work,time:Date.now()}})
function specialist(actor){
  const worker=new Worker(new URL('./specialist.mjs',import.meta.url),{workerData:{actor}})
  workers.push(worker)
  let pending,failed
  function fail(error){failed=error;pending?.reject(error);pending=null}
  worker.on('error',fail)
  worker.on('exit',()=>fail(Error(actor+' stopped.')))
  worker.on('message',msg=>{
    if(msg.work)return notify(msg.work)
    if(msg.error)return fail(Error(msg.error))
    pending.resolve(msg.result)
    pending=null
  })
  return job=>new Promise((resolve,reject)=>{
    if(failed)throw failed
    if(pending)throw Error('Duplicate task for '+actor)
    pending={resolve,reject}
    worker.postMessage(job)
  })
}

async function learn(){
  notify({task:'plan',round:0,generation})
  validate(data)
  const {train,val}=data
  const profile=specialist('Pip'),check=specialist('Kip')
  const trainers=Object.keys(teachers).map(specialist)
  let incumbent,model,steps,source=prior?'memory':null,priorStats
  if(prior){
    model=JSON.parse(readFileSync(prior.file,'utf8'))
    steps=prior.steps
    ;[incumbent]=await check({task:'validate',round:0,models:[model],val})
    priorStats=incumbent.metrics
  }
  const rounds=[]
  let anchors,weakness,before=priorStats,fitCount=0
  for(let round=0;round<3;round++){
    const seed=(config.seed+Math.imul(generation-1,104729)+Math.imul(round,65537))>>>0
    const {folds,stats}=await profile({task:'split',round,train,seed,epochs:config.epochs})
    const grids=trainers.map((_,i)=>recipes(round,anchors?.[i],weakness))
    const jobs=grids.reduce((n,g)=>n+g.length*folds.length*stats.orders,0)
    notify({task:'compare',round,total:jobs})
    const candidates=await Promise.all(trainers.map((fit,i)=>fit({
      task:'search',round,configs:grids[i],config,train,val,folds,orders:stats.orders,privateData
    })))
    anchors=candidates.map(c=>c.model.recipe)
    fitCount+=jobs+candidates.length
    const [errors,checks]=await Promise.all([
      profile({task:'diagnose',round,votes:candidates.map(c=>c.misses),repeats:stats.repeats*stats.orders}),
      check({task:'validate',round,models:candidates.map(c=>c.model),reference:incumbent?.correct,val})
    ])
    weakness=errors
    const pick=selectCandidate(checks,incumbent?.metrics)
    const bench=checks.map(({metrics,gained,lost},i)=>({
      ...metrics,gained,lost,...candidates[i].model.recipe,cv:candidates[i].stats.cv,
      decision:pick===i?'accepted':lost?'regression':'held'
    }))
    if(pick>=0){
      const winner=candidates[pick]
      incumbent=checks[pick]
      model={...winner.model,attempts:candidates.map(c=>c.best),epochs:config.epochs,seed:config.seed,memory:[]}
      source=round
      let best
      steps=candidates.flatMap(c=>c.steps).map((step,i)=>{
        if(better(step,best))best=step
        return {...step,step:i+1,total:config.epochs*3,bestMode:best.mode,bestScore:best.score,
          bestEpoch:best.epoch,bestAccuracy:best.accuracy}
      })
    }
    before??=incumbent.metrics
    rounds.push({round,seed,stats,errors,bench,search:candidates.map(c=>c.summary),pick})
    notify({task:pick<0?'retain':'accept',round,mode:model.mode,accuracy:incumbent.metrics.accuracy,
      correct:incumbent.metrics.correct,rows:val.length,bench})
  }
  // No worker gets the held-out test rows until the checkpoint is locked.
  notify({task:'lock',round:2,mode:model.mode,epoch:model.epoch,fits:fitCount})
  const report=await check({task:'test',round:2,data,model})
  notify({task:'lock',round:2,state:'done',mode:model.mode,epoch:model.epoch,fits:fitCount,
    row:0,sample:trace(train[0][0],model,privateData)})
  return {model,report,steps,study:{rounds,source,before,after:incumbent.metrics,fitCount},computeMs:Math.round(performance.now()-start)}
}

try{parentPort.postMessage({kind:'done',...await learn()})}
catch(e){parentPort.postMessage({kind:'error',message:e.message})}
finally{await Promise.all(workers.map(w=>w.terminate()))}
