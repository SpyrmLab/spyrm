// SPDX-License-Identifier: MIT
import {parentPort,workerData,threadId} from 'node:worker_threads'
import {partition,diagnose,experiment,verifyCandidates,teachers} from './engine/experiment.mjs'
import {assess} from './engine/training.mjs'
const {actor}=workerData
const emit=work=>parentPort.postMessage({work:{actor,thread:threadId,state:'working',...work}})
parentPort.on('message',job=>{
  try{
    const {task,round}=job
    const start=performance.now()
    emit({task,round,mode:teachers[actor]})
    let result,stats
    if(actor==='Pip'&&task==='split'){
      result=partition(job.train,job.epochs,job.seed)
      stats=result.stats
    }else if(actor==='Pip'&&task==='diagnose'){
      result=stats=diagnose(job.votes,job.repeats)
    }else if(actor==='Kip'&&task==='validate'){
      result=verifyCandidates(job.val,job.models,job.reference)
      stats={rows:job.val.length,count:job.models.length,lost:result.filter(r=>r.lost).length}
    }else if(actor==='Kip'&&task==='test'){
      result=assess(job.data,job.model)
      stats={rows:result.total,correct:result.correct,accuracy:result.accuracy,baseline:result.baseline,mode:job.model.mode}
    }else if(teachers[actor]&&task==='search'){
      result=experiment(actor,job,emit)
      const curve=result.steps.map(({epoch,mode,accuracy,loss,coverage})=>({epoch,mode,accuracy,loss,coverage}))
      stats={...result.stats,sample:result.sample,curve}
      delete result.sample
    }else throw Error('Unknown team task')
    emit({task:task==='search'?'fit':task,round,...stats,state:'done',ms:performance.now()-start})
    parentPort.postMessage({result})
  }catch(error){parentPort.postMessage({error:error.message})}
})
