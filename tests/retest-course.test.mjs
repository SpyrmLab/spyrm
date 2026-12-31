// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {readStudy} from '../public/study.mjs'
import {readCourseRetest,inspectArm} from '../public/retest-course.mjs'

const raw=key=>readFileSync(new URL('../public/'+key+'.json',import.meta.url))
const course=key=>readStudy(JSON.parse(raw(key+'-benchmark')),key)
const key='languages'

test('The language replay checks each prompt, language and decoding budget',()=>{
  const first=course(key).results[0]
  const cases=first.cases.map(({id,lang,matched,loop,unknown,hash})=>
    ({id,lang,matched,loop,unknown,hash,generated:117,passed:matched}))
  inspectArm(key,cases,first.cases)
  for(const change of [xs=>xs.reverse(),xs=>xs.pop(),xs=>xs[1]=xs[0],xs=>xs[0].generated=257,
    xs=>xs[0].generated='42',xs=>xs[0].lang='zz',xs=>xs[0].passed=!xs[0].passed,
    xs=>xs[0].hash=null,xs=>xs[0].loop=1,xs=>{xs[0].matched=xs[0].passed=xs[0].unknown=true}]){
    const copy=structuredClone(cases)
    change(copy)
    assert.throws(()=>inspectArm(key,copy,first.cases))
  }
})


for(const study of ['languages','notebooks'])test('Native '+study+' scores require aligned prompts and seeds',()=>{
  const original=course(study)
  const sha=createHash('sha256').update(raw(study+'-benchmark')).digest('hex')
  const proof=JSON.parse(raw(study+'-retest'))
  const read=data=>readCourseRetest(study,data,original,sha)
  const trial=read(proof)
  const n=study==='notebooks'?24:108
  for(const topic of ['targetLanguage','humanTargets']){
    for(const seed of [0,42,91]){
      const {rows,gap}=trial(topic,seed)
      assert.equal(rows.length,4)
      assert.equal(!seed,!!gap)
      for(const [i,item] of rows.entries()){
        const first=i<2,engine=i===0?'spyrm':'pythia',rep=i===3?'1.1':'1'
        const inputs=first?original.results.filter(r=>r.engine===engine&&r.task===topic):proof.results.filter(r=>r.repeat===rep)
        const metric=first?(study==='languages'?'matched':'both'):'passed'
        for(const before of [true,false]){
          const entries=inputs.filter(r=>before?!r.seed:seed?r.seed===seed:r.seed!==0).flatMap(r=>r.cases)
          const result=before?item.base:item
          assert.equal(result.n,before||seed?n:2*n)
          for(const [k,v] of Object.entries({ok:metric,loop:'loop',unknown:'unknown',match:'matched'}))
            assert.equal(result[k],entries.filter(r=>r[v]).length)
        }
      }
    }
  }
  for(const change of [
    x=>x.results.pop(),x=>x.study='wrong',x=>x.results[0].cases.reverse(),
    x=>x.results[0].cases[0].generated=900,x=>x.results[0].repeat='1.01',
    x=>x.results[3].checkpoint=x.base,x=>x.training[0].selectedStep--,
    x=>x.gaps['1'].wins++,x=>x.gaps['1.1'].low=1.2,x=>x.inputs['chat.jsonl']='a'.repeat(64),
    x=>x.settings.window++,x=>x.reference=x.plan,x=>x.temperature=0.1
  ]){
    const copy=structuredClone(proof)
    change(copy)
    assert.throws(()=>read(copy))
  }
})
