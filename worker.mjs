import {workerData, parentPort} from "node:worker_threads"
import {train} from "./engine/index.mjs"

if(workerData.verify){
  const {verify}=await import('./scripts/verify.mjs')
  const {id,home}=workerData.verify
  try{parentPort.postMessage(verify(id,home))}
  catch(err){parentPort.postMessage({error:err.message})}
}else{
const {data, config}=workerData
const cadence = new Int32Array(new SharedArrayBuffer(4))
const started=performance.now()
let wait=0
try {
  const out=train(data,config,p=>{
    parentPort.postMessage({kind:'progress',...p})
    // Opt-in observation mode spaces actual optimizer passes for inspection.
    if (config.observe && p.step<p.total) {
      const t=performance.now()
      Atomics.wait(cadence,0,0,Math.min(300,9000/p.total))
      wait+=performance.now()-t
    }
  })
  parentPort.postMessage({kind:'done',...out,computeMs:Math.round(performance.now()-started-wait)})
} catch (e) {parentPort.postMessage({kind:'error',message:e.message})}
}
