// SPDX-License-Identifier: MIT
// Exercise the real workers on the three bundled datasets only.
// Keep checkpoints local, emit a concise record without run IDs or paths.
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Lab} from '../lab.mjs'
import {Autonomy} from '../autonomy.mjs'
import {verify} from './verify.mjs'
import {examine} from '../public/field-test.mjs'
import {predict} from '../engine/features.mjs'

const dir=mkdtempSync(join(tmpdir(),'spyrm-agent-check-'))
let agents
try{
  const lab=new Lab(dir,false)
  agents=new Autonomy(lab,{enabled:true,scout:null})
  if(!agents.state.available)throw Error('Configure SPYRM_TEACHER with local Qwen weights.')
  const cycles=[],results={}
  for(let i=0;i<6;i++){
    await agents.run()
    const s=agents.state,h=s.history[0]
    if(s.problem||s.completed!==6||h?.cycle!==i+1)throw Error(s.problem||'Incomplete cycle')
    const {cycle,dataset,goal,actions,chosen,seed,before,rows}=h
    cycles.push({cycle,dataset,goal,actions,chosen,seed,validation:before.total,priorCorrect:before.correct,
      rows:rows.map(({mode,correct,gained,lost,reason,probes})=>({mode,correct,gained,lost,reason,probes}))})
    console.error('Cycle',cycle,dataset,chosen)
  }
  for(const dataset of ['tools','inbox','travel']){
    const record=agents.state.history.find(h=>h.dataset===dataset)
    if(!record)throw Error('Incomplete task coverage')
    const run=lab.ready(record.id)
    const {total,correct,wrong,unknownSent,unknown,knownCorrect,review}=run.report
    if(verify(record.id,dir).correct!==correct)throw Error('Verification failed')
    const field=await examine(dataset,[lab.model(run)],predict)
    results[dataset]={total,correct,wrong,unknownSent,unknown,knownCorrect,review,field:field.checkpoints[0]}
  }
  console.log(JSON.stringify({cycles,results},null,2))
}finally{
  agents?.close()
  rmSync(dir,{force:true,recursive:true})
}
