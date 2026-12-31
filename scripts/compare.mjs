// SPDX-License-Identifier: MIT
// One private output directory per edition. Use the same scripts as the
// supplied evidence. The visitor site is never a target of this command.
import {spawnSync} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {python} from '../local.mjs'
import {readStudy,studies as editions} from '../public/study.mjs'

const source=resolve(import.meta.dirname,'..')
export function plan(args,env=process.env){
  const [key,flag,...rest]=args
  if(!editions.includes(key)||rest.length||flag!==undefined&&flag!=='--align-only')
    throw Error('Use npm run compare -- '+editions.join('|')+' [--align-only]')
  const runtime=dirname(resolve(env.SPYRM_LESSONS||join(source,'runtime/practice.json')))
  const base=['--base',resolve(env.SPYRM_WORLD_BASE||join(runtime,'qwen2.5'))]
  const lessons=['--lessons',join(runtime,'lessons.json')]
  const folder=join(resolve(env.SPYRM_EVALUATIONS||join(runtime,'comparisons')),key)
  const work=join(folder,'work'),out=join(folder,'report.json')
  const steps=[]
  const py=(file,...args)=>steps.push([python,'-B','scripts/'+file+'.py',...args])
  const js=(file,...args)=>steps.push([process.execPath,'scripts/'+file+'.mjs',...args])
  const common=key==='field'||key==='transfer'
  const paired=key==='members'||key==='passages'
  const extra=key==='transfer'?['--extended']:[]
  const target=key==='lists'?['--tasks','lists']:[]
  const inputs=[...base,'--work',work,...(paired?['--runtime',runtime]:lessons),...extra]
  const match=[...inputs,'--pythia',env.SPYRM_PYTHIA||'pythia',...target]
  const train=paired?(key==='members'?'member':'passage')+'_benchmark':'field_benchmark'
  const writing=key==='notebooks'
  py('setup-world','--verify','--members','--benchmark','--runtime',runtime,...base,...(writing?['--writing']:[]))
  if(key==='steps'||key==='languages'||writing){
    const mathematics=key==='steps',script=mathematics?'steps_study':writing?'writing_study':'language_study'
    const sources=mathematics?
      ['--runtime',runtime,'--raw',join(runtime,'field-inputs'),'--transfer',join(dirname(folder),'transfer/work')]:
      writing?['--runtime',runtime]:['--course',resolve(env.SPYRM_AYA_COURSE||join(folder,'course.json'))]
    const run=(action,...flags)=>py(script,action,...base,...sources,'--work',work,'--pythia',env.SPYRM_PYTHIA||'pythia',...flags)
    run('align')
    if(flag)return {key,folder,steps}
    for(const engine of ['spyrm','pythia']){
      if(!mathematics){
        run('run','--engine',engine)
        continue
      }
      for(const label of ['frozen','short','words','equations'])for(const seed of label==='frozen'?[0]:[42,91]){
        const args=['--engine',engine,'--label',label,'--seed',String(seed)]
        if(['words','equations'].includes(label))run('fit',...args)
        run('predict',...args)
      }
    }
    if(mathematics)run('report','--out',out)
    else run('report')
    return {key,folder,steps,out:mathematics?out:join(work,writing?'writing-report.json':'languages.json')}
  }
  py(train,'align',...match)
  if(flag)return {key,folder,steps}
  py(train,'fit',...match)
  if(paired){
    py(train,'predict',...match)
    py(train,'report',...inputs,'--out',out)
  }else{
    py('field_predict',...match)
    if(common){
      const raw=join(folder,'native.json')
      py('field_scores',...inputs,'--out',raw)
      const paths=[]
      for(const limit of ['256','768']){
        const path=join(folder,'common-'+limit+'.json')
        paths.push(path)
        py('prose_check',...inputs,'--device',process.platform==='darwin'?'gpu':'cpu','--limit',limit,'--out',path)
      }
      js('prose-evidence',key,raw,...paths,out)
    }else js('list-scores',join(runtime,'list-tests.json'),work,out)
  }
  return {key,folder,steps,out}
}

export function compare(args){
  const {key,steps,folder,out}=plan(args)
  if(out&&existsSync(out))throw Error('Report exists. Choose a new SPYRM_EVALUATIONS directory.')
  process.umask(0o077)
  mkdirSync(folder,{recursive:true,mode:0o700})
  for(const [program,...args] of steps){
    console.log(key,args[0]==='-B'?args[1]:args[0])
    const {error,status,signal}=spawnSync(program,args,{cwd:source,stdio:'inherit',env:{
      VECLIB_MAXIMUM_THREADS:'3',RAYON_NUM_THREADS:'3',...process.env,HF_HUB_OFFLINE:'1',
      TOKENIZERS_PARALLELISM:'false',PYTHONDONTWRITEBYTECODE:'1'}})
    if(error)throw error
    if(status!==0)throw Error('Comparison stopped ('+(signal||status)+'). Inspect '+folder)
  }
  if(out){
    readStudy(JSON.parse(readFileSync(out,'utf8')),key)
    console.log('Checked',out)
  }else console.log('Alignment complete',folder)
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  try{compare(process.argv.slice(2))}catch(error){console.error(error.message);process.exitCode=1}
}
