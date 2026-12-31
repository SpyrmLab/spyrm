// SPDX-License-Identifier: MIT
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {plan} from '../scripts/compare.mjs'

const editions=['field','transfer','lists','members','passages']
const opts={SPYRM_EVALUATIONS:'/tmp/with space',SPYRM_WORLD_BASE:'/mnt/qwen',
  SPYRM_LESSONS:'/mnt/lessons/practice.json',SPYRM_PYTHIA:'/local build/pythia'}

test('reproducible studies have independent data paths and symmetric engine settings',()=>{
  for(const key of editions){
    const {steps,folder,out}=plan([key],opts)
    const flags=steps.flat()
    assert.equal(folder,'/tmp/with space/'+key)
    assert.equal(out,folder+'/report.json')
    assert.ok(steps[0].includes('scripts/setup-world.py')&&steps[0].includes('--verify')&&steps[0].includes('--benchmark'))
    assert.ok(!flags.includes('--install')&&!flags.includes('--engines')&&!flags.includes('--seeds'))
    assert.equal(flags.includes('--extended'),key==='transfer')
    assert.equal(flags.includes('--tasks'),key==='lists')
    const native=steps.filter(step=>step.includes('--pythia'))
    assert.equal(native.length,3)
    assert.ok(native[0].includes('align')&&native[1].includes('fit'))
    assert.ok(native[2].includes('predict')||native[2].includes('scripts/field_predict.py'))
    for(const step of native){
      assert.equal(step[step.indexOf('--pythia')+1],opts.SPYRM_PYTHIA)
      assert.equal(step[step.indexOf('--work')+1],folder+'/work')
      assert.equal(step[step.indexOf('--base')+1],opts.SPYRM_WORLD_BASE)
      assert.ok(step.includes('/mnt/lessons/lessons.json')||step.includes('/mnt/lessons'))
    }
    assert.equal(steps.at(-1).at(-1),out)
    const limits=steps.filter(a=>a.includes('--limit')).map(a=>a[a.indexOf('--limit')+1])
    assert.deepEqual(limits,['field','transfer'].includes(key)?['256','768']:[])
  }
})

test('alignment alone cannot train, generate or score and accepts only known studies',()=>{
  for(const key of editions){
    const {steps,out}=plan([key,'--align-only'],opts)
    assert.equal(steps.length,2)
    assert.equal(out,undefined)
    assert.ok(steps[1].includes('align'))
  }
  for(const args of [[],['constructor'],['../members'],['lists','--engines'],['members','--align-only','other']])
    assert.throws(()=>plan(args,opts))
})

test('the extended mathematics run reuses the original Transfer fits and predicts once per checkpoint',()=>{
  const {folder,out,steps}=plan(['steps'],opts)
  assert.equal(out,folder+'/report.json')
  const runs=steps.slice(1)
  for(const args of runs){
    assert.ok(args.includes('scripts/steps_study.py'))
    assert.equal(args[args.indexOf('--transfer')+1],'/tmp/with space/transfer/work')
    assert.equal(args[args.indexOf('--raw')+1],'/mnt/lessons/field-inputs')
  }
  assert.equal(runs.filter(args=>args.includes('fit')).length,8)
  const predictions=runs.filter(args=>args.includes('predict'))
  assert.equal(predictions.length,14)
  assert.equal(predictions.filter(args=>args.includes('short')).length,4)
  assert.equal(predictions.filter(args=>args.includes('frozen')).length,2)
  assert.equal(new Set(predictions.map(args=>JSON.stringify(args))).size,14)
  assert.equal(steps.at(-1).at(-1),out)
  assert.deepEqual(plan(['steps','--align-only'],opts).steps,steps.slice(0,2))
})

test('the paired language run uses a local course without fetching anything',()=>{
  const env={...opts,SPYRM_AYA_COURSE:'/shared/nine languages.json'}
  const {steps,out,folder}=plan(['languages'],env)
  assert.equal(out,folder+'/work/languages.json')
  assert.equal(steps.length,5)
  for(const args of steps.slice(1)){
    assert.ok(args.includes('scripts/language_study.py')&&args.includes(env.SPYRM_AYA_COURSE))
    assert.equal(args[args.indexOf('--pythia')+1],opts.SPYRM_PYTHIA)
  }
  assert.deepEqual(steps.filter(args=>args.includes('run')).map(args=>args.at(-1)),['spyrm','pythia'])
  assert.deepEqual(plan(['languages','--align-only'],env).steps,steps.slice(0,2))
})

test('writing comparison aligns the pinned writing packs before running both native engines',()=>{
  const {steps,out,folder}=plan(['notebooks'],opts)
  assert.equal(out,folder+'/work/writing-report.json')
  assert.ok(steps[0].includes('--writing')&&steps[0].includes('--benchmark'))
  assert.equal(steps.length,5)
  for(const args of steps.slice(1)){
    assert(args.includes('scripts/writing_study.py'))
    assert.equal(args[args.indexOf('--runtime')+1],'/mnt/lessons')
    assert.equal(args[args.indexOf('--pythia')+1],opts.SPYRM_PYTHIA)
  }
  assert.deepEqual(steps.filter(args=>args.includes('run')).map(args=>args.at(-1)),['spyrm','pythia'])
  assert.deepEqual(plan(['notebooks','--align-only'],opts).steps,steps.slice(0,2))
})
