// SPDX-License-Identifier: MIT
import {choose,recipes} from './engine/arena.mjs'

// Limit parallelism on phones. Transfer no test rows until all six
// checkpoints and the winner have been selected.
export class Arena {
  #tasks=new Set()
  #stopped=false
  cancel(){
    this.#stopped=true
    for(const stop of this.#tasks)stop()
  }
  task(message,progress){
    return new Promise((resolve,reject)=>{
      if(this.#stopped)throw Error('Stopped.')
      const worker=new Worker(new URL('./arena-worker.mjs',import.meta.url),{type:'module'})
      const finish=()=>{this.#tasks.delete(stop);worker.terminate()}
      const fail=message=>{finish();reject(Error(message))}
      const stop=()=>fail('Stopped.')
      this.#tasks.add(stop)
      worker.onerror=()=>fail('The browser could not run a training worker.')
      worker.onmessage=({data})=>{
        if(data.error)return fail(data.error)
        if(data.point)return progress(data.point)
        finish()
        resolve(data)
      }
      try{worker.postMessage(message)}catch(error){fail(error.message)}
    })
  }
  async run(split,update){
    const lanes=[], queue=recipes.map((_,id)=>id)
    const limit=Math.max(1,Math.min(3,(navigator.hardwareConcurrency||3)-1))
    const pool=async fn=>{
      const pending=[...queue]
      await Promise.all(Array.from({length:limit},async()=>{
        while(pending.length){
          const id=pending.shift()
          if(this.#stopped)throw Error('Stopped.')
          await fn(id)
        }
      }))
    }
    const {train,val}=split
    try{
      await pool(async id=>{
        update(id,'Training')
        const {run}=await this.task({action:'fit',id,split:{train,val}},point=>update(id,'Training',point))
        lanes[id]=run
        update(id,'Validated')
      })
      const winner=choose(lanes)
      await pool(async id=>{
        update(id,'Testing')
        const {report}=await this.task({action:'test',model:lanes[id].model,split})
        lanes[id].report=report
        update(id,'Complete')
      })
      return {winner,lanes,split}
    }catch(error){this.cancel();throw error}
  }
}
