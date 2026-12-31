// SPDX-License-Identifier: MIT
// Synchronous data-parallel training. Workers see sparse vectors and weight
// snapshots. Only the coordinator has the vocabulary and held-out examples.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {readFile,writeFile,stat} from 'node:fs/promises'
import {encodeSplit,calibrate,assess,better} from '../engine/training.mjs'
import {core} from '../engine/features.mjs'
import {validate} from '../engine/examples.mjs'
import {portableModel} from '../public/market-core.mjs'
import {ensure} from '../public/compute-job.mjs'

const file=fileURLToPath(import.meta.url)
const array=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=10000)
const checkIndex=(v,n)=>Number.isInteger(v)&&v>=0&&v<n
export function gradient({weights,classes,rows}){
  ensure(Number.isInteger(classes)&&classes>=2&&classes<=24&&
    weights?.length<=120000&&weights.length%classes===0&&array(weights,weights.length))
  ensure(Array.isArray(rows)&&rows.length>0&&rows.length<=5000)
  const delta=new Float64Array(weights.length)
  const model={weights,labels:Array(classes)}
  for(const [target,v] of rows){
    ensure(checkIndex(target,classes)&&Array.isArray(v)&&v.length<=2048&&v.every(p=>
      Array.isArray(p)&&p.length===2&&checkIndex(p[0],weights.length/classes)&&Number.isFinite(p[1])&&p[1]>=0&&p[1]<=1))
    const probs=core.scores(v,model)
    for(const [i,x] of v)for(let j=0;j<classes;j++)delta[i*classes+j]+=x*(Number(j===target)-probs[j])
  }
  return Array.from(delta)
}
const max=12*1024*1024
async function* messages(input){
  let line=''
  for await(const chunk of input){
    // The wire carries only ASCII numeric fields.
    line+=chunk.toString('ascii')
    let i
    while((i=line.indexOf('\n'))>=0){
      ensure(i<max)
      yield JSON.parse(line.slice(0,i))
      line=line.slice(i+1)
    }
    ensure(line.length<max)
  }
  ensure(!line)
}
async function worker(){
  if(process.env.SSH_ORIGINAL_COMMAND!==undefined)
    ensure(process.env.SSH_ORIGINAL_COMMAND==='spyrm-gradients'&&process.env.SPYRM_GRADIENTS==='1')
  let round=0
  for await(const input of messages(process.stdin)){
    ensure(++round===input.round&&round<=64)
    const delta=gradient(input)
    process.stdout.write(JSON.stringify({round,delta})+'\n')
  }
}
export function remoteArgs(host){
  ensure(/^[a-zA-Z][a-zA-Z0-9-]{0,62}$/.test(host),'Use SSH aliases only.')
  return ['-T','-oBatchMode=yes','-oStrictHostKeyChecking=yes','-oClearAllForwardings=yes',
    '-oForwardAgent=no','-oForwardX11=no','-oControlMaster=no','-oControlPath=none','-oConnectTimeout=10',
    '-oServerAliveInterval=10','-oServerAliveCountMax=2','--',host,'spyrm-gradients']
}
function connect(host){
  const child=host==='local'?spawn(process.execPath,[file,'worker']):spawn('ssh',remoteArgs(host))
  const done=once(child,'close').then(([code])=>code,()=>-1)
  child.stdin.on('error',()=>{})
  child.stderr.resume()
  const lines=messages(child.stdout)
  return {
    async step(input){
      const body=JSON.stringify(input)
      ensure(body.length<max,'Reduce training data or use more workers.')
      const timer=setTimeout(()=>child.kill(),30000)
      try{
        child.stdin.write(body+'\n')
        const {value}=await lines.next()
        ensure(value?.round===input.round&&array(value.delta,input.weights.length),'Worker failed or returned invalid gradients.')
        return value.delta
      }finally{clearTimeout(timer)}
    },
    async end(){child.stdin.end();const timer=setTimeout(()=>child.kill(),5000)
      try{ensure(await done===0,'Worker did not close cleanly.')}finally{clearTimeout(timer)}},
    stop(){if(child.exitCode===null)child.kill()}
  }
}
export async function distributed(data,hosts=['local','local'],report=()=>{},rounds=24){
  validate(data)
  ensure(Number.isInteger(rounds)&&rounds>=1&&rounds<=64)
  ensure(hosts.length>=1&&hosts.length<=Math.min(8,data.train.length),'Choose 1–8 workers.')
  for(const h of hosts)if(h!=='local')remoteArgs(h)
  const {m,samples,validation}=encodeSplit(data.train,data.val,'Mixed')
  ensure(m.weights.length<=120000,'Use a smaller vocabulary for distributed training.')
  const parts=hosts.map(()=>[])
  samples.forEach(({target,v},i)=>parts[i%hosts.length].push([target,v]))
  const peers=[]
  let best,chosen
  try{
    for(const h of hosts)peers.push(connect(h))
    for(let round=1;round<=rounds;round++){
      const all=await Promise.all(peers.map((peer,i)=>peer.step({round,classes:m.labels.length,weights:m.weights,rows:parts[i]})))
      const rate=1.6/Math.sqrt(round)
      for(const delta of all)for(let i=0;i<delta.length;i++)m.weights[i]+=rate*delta[i]
      ensure(array(m.weights,m.weights.length))
      const score=calibrate(validation,m)
      if(better(score,best)){
        best=score
        chosen={...m,epoch:round,weights:m.weights.slice(),cut:score.cut,memory:[]}
      }
      report({round,workers:peers.length,validationLoss:score.loss,correct:score.correct,total:score.total})
    }
    await Promise.all(peers.map(p=>p.end()))
  }finally{for(const p of peers)p.stop()}
  const {correct,total,wrong,unknownSent}=assess(data,chosen)
  return {model:portableModel(chosen),epoch:chosen.epoch,correct,total,wrong,unknownSent}
}
async function main([path,out,...hosts]){
  if(path==='worker'&&!out)return worker()
  ensure(path&&out,'Use node compute/shards.mjs DATA.json NEW_MODEL.json [local local ...]')
  const meta=await stat(path)
  ensure(meta.isFile()&&meta.size<=8*1024**2)
  const data=JSON.parse(await readFile(path,'utf8'))
  const {model,...summary}=await distributed(data,hosts.length?hosts:undefined,row=>console.error(JSON.stringify(row)))
  await writeFile(out,JSON.stringify(model),{flag:'wx',mode:0o600})
  console.log(JSON.stringify(summary))
}
if(process.argv[1]===file)main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1})
