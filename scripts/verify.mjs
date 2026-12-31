// SPDX-License-Identifier: MIT
// Reproduce a saved CPU benchmark without opening a writable Lab.
import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {isDeepStrictEqual} from 'node:util'
import {load,validate} from '../engine/data.mjs'
import {predict} from '../engine/features.mjs'
import {assess} from '../engine/training.mjs'

const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)
class VerificationError extends Error {}
function check(ok,message){
  if(!ok)throw new VerificationError(message)
}

export function verify(id,home=process.env.SPYRM_HOME||join(import.meta.dirname,'..','.spyrm')){
  try{
    check(uuid(id),'Expected a run ID.')
    const root=realpathSync(home)
    function read(folder,file){
      const path=join(root,folder,file+'.json')
      check(realpathSync(path)===path&&lstatSync(path).isFile(),'Unexpected file in the run directory.')
      return JSON.parse(readFileSync(path,'utf8'))
    }
    const run=read('runs',id)
    const {revision,mode,dataset,fingerprint,report}=run
    check(run.id===id&&run.status==='ready','Select a completed run.')
    check(['Words','Pieces','Mixed'].includes(mode),'Verification is available for CPU models.')
    check(Number.isSafeInteger(revision)&&revision>=0&&revision===run.edits.length,'Invalid revision.')
    let data
    if(uuid(dataset)){
      const item=read('examples',dataset)
      check(item.info.id===dataset,'Imported dataset ID mismatch.')
      data=validate(item.data)
    }else data=load(dataset)
    const digest=createHash('sha256').update(JSON.stringify(data)).digest('hex')
    check(digest===fingerprint,'Dataset fingerprint mismatch.')
    check(['train','val','test'].every(key=>run.counts[key]===data[key].length),'Dataset counts mismatch.')
    const model=read(id,revision)
    const labels=[...new Set(data.train.map(row=>row[1]))].sort()
    check(model.format==='spyrm-router-v1'&&model.mode===mode&&model.cut===run.cut&&
      isDeepStrictEqual(labels,model.labels)&&isDeepStrictEqual(labels,run.labels)&&
      model.weights.length===model.scale.length*labels.length&&model.weights.every(Number.isFinite)&&
      model.scale.every(Number.isFinite),'Checkpoint metadata mismatch.')

    // Use the inference path that serves new messages. Recount accepted,
    // held and out-of-scope cases independently of the training evaluator.
    const total=data.test.length
    check(report.details.length===total,'Test size mismatch.')
    let correct=0,review=0,knownCorrect=0,unknown=0,unknownSent=0,wrong=0
    for(const [i,[text,label]] of data.test.entries()){
      const {best,score,route}=predict(text,model)
      check(isDeepStrictEqual(report.details[i],{text,label,best,score,route}),'Test prediction mismatch at row '+(i+1)+'.')
      if(route===label)correct++
      if(route==='oos')review++
      if(label==='oos'){
        unknown++
        if(route!=='oos')unknownSent++
      }else if(route===label)knownCorrect++
      else if(route!=='oos')wrong++
    }
    const counts={total,correct,review,known:total-unknown,knownCorrect,wrong,unknown,unknownSent,
      accuracy:correct/total,coverage:(total-review)/total}
    check(Object.entries(counts).every(([k,v])=>report[k]===v),'Test totals mismatch.')
    // Also reproduce the saved reference classifier, loss and label breakdown.
    check(isDeepStrictEqual(assess(data,model),report),'Saved evaluation report mismatch.')
    return {ok:true,id,revision,mode,fingerprint,...counts}
  }catch(error){
    // Filesystem and JSON errors may include private paths or excerpts.
    if(error instanceof VerificationError)throw error
    throw new VerificationError('Missing or invalid run, dataset or checkpoint.')
  }
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  try{
    check(process.argv.length===3||process.argv.length===4,'Usage: node scripts/verify.mjs RUN_ID [HOME]')
    console.log(JSON.stringify(verify(process.argv[2],process.argv[3])))
  }catch(error){
    console.error(error.message)
    process.exitCode=1
  }
}
