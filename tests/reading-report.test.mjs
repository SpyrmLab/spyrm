// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {comparison} from '../public/library/study.mjs'
import {catalog} from '../public/library/catalog.mjs'

const report = name => JSON.parse(readFileSync(new URL('../docs/'+name+'.json',import.meta.url)))
const study=JSON.parse(readFileSync(new URL('../public/model-study.json',import.meta.url)))
const scoreById={"qwen15":[31,9],"qwen17":[31,8],"qwen05":[28,25],"qwen06":[21,17],"smol135":[1,11],"smol360":[0,5]}
const passages = report('retrieval')
const lesson = report('reader-lesson')
const sum = rows => rows.reduce((total,n)=>total+n,0)

test('the passage and generation studies use the same corpus and separate success measures',()=>{
  assert.equal(lesson.data.validation,passages.sha256)
  assert.ok(passages.source.includes('/'+lesson.data.revision+'/'))
  assert.equal(passages.split,'evaluation')
  const groups=Object.values(passages.results)
  assert.equal(groups.length,9)
  for(const g of groups){
    assert.ok(g.first<=g.top4 && g.top4<=g.located && g.located+g.blank<=g.questions)
  }
  assert.deepEqual(['questions','first','top4'].map(k=>sum(groups.map(g=>g[k]))),[3454,2388,2824])
  assert.equal(lesson.training.length,4)
  assert.ok(lesson.training.some(run=>run.recipe===lesson.chosen))
  for(const run of lesson.training){
    assert.notEqual(run.inputs.train,run.inputs.validation)
    for(const digest of [...Object.values(run.inputs),run.weights])assert.match(digest,/^[\da-f]{64}$/)
  }
})

test('both reader and base scores can be recovered from paired counts, including abstentions',()=>{
  assert.deepEqual(lesson.pairedOrder,['neither','baseOnly','trainedOnly','both'])
  const base=catalog.find(model=>model.id==='qwen05')
  for(const set of [{full:lesson.confirmation,removed:lesson.removed},...Object.values(lesson.calibration),lesson.holdout]){
    for(const [condition,{chat,trained,paired}] of Object.entries(set)){
      assert.deepEqual(Object.keys(paired),['en','id','ko'])
      for(const model of [chat,trained]){
        assert.equal(model.digest,base.sha)
        assert.equal(model.backend,'WebGPU')
        for(const [key,g] of Object.entries(model.byLanguage)){
          assert.equal(g.questions,32)
          assert.equal(g.questions,paired[key].questions)
          assert.ok(g.exact<=g.span && g.span<=g.displayed && g.displayed<=paired[key].withExcerpts)
          assert.ok(g.span<=g.located)
          if(condition==='removed')assert.equal(g.located,0)
        }
      }
      for(const [lang,scores] of Object.entries(paired)){
        for(const key of ['exact','span','displayed']){
          const counts=scores[key]
          assert.equal(counts.length,4)
          assert.ok(counts.every(n=>Number.isInteger(n)&&n>=0))
          assert.equal(sum(counts),scores.questions)
          assert.equal(counts[1]+counts[3],chat.byLanguage[lang][key])
          assert.equal(counts[2]+counts[3],trained.byLanguage[lang][key])
        }
      }
    }
  }
})

test('the CPU reading comparison keeps the same cohort even when search returns no evidence',()=>{
  const cpu=report('reader-cpu')
  assert.equal(cpu.adapter,lesson.training.find(r=>r.recipe===lesson.chosen).weights)
  assert.equal(cpu.dataset,passages.sha256)
  assert.equal(cpu.pythiaVersion,'pythia 1.6.0')
  const rows=cpu.records
  assert.equal(rows.length,72)
  for(const lang of ['en','id','ko'])assert.equal(rows.filter(r=>r.lang===lang).length,24)
  assert.equal(rows.filter(r=>!r.sources).length,7)
  assert.equal(rows.filter(r=>r.located).length,53)
  const hashes=new Set()
  for(const r of rows){
    assert.match(r.promptHash,/^[a-f0-9]{64}$/)
    if(r.sources)hashes.add(r.promptHash)
    assert.ok(r.sources<=2)
    assert.deepEqual(Object.keys(r.results),['pythia','spyrm','reader'])
    for(const score of Object.values(r.results)){
      if(score.displayed)assert.ok(r.sources)
      if(score.exact)assert.ok(score.span)
      if(score.span)assert.ok(score.displayed&&r.located)
    }
  }
  assert.equal(hashes.size,65)
  for(const [name,exact,span,shown] of [['pythia',28,30,56],['spyrm',29,30,58],['reader',33,35,46]]){
    assert.deepEqual(['exact','span','displayed'].map(key=>rows.filter(r=>r.results[name][key]).length),[exact,span,shown])
  }
})

test('the separate instructor comparison uses the same excerpts and denominators',()=>{
  const {records}=report('reader-cpu')
  const larger=report('reader-instructor')
  assert.equal(larger.records.length,records.length)
  assert.equal(larger.dataset,passages.sha256)
  for(const [i,row] of larger.records.entries()){
    const {results:one,...input}=row
    const {results:rest,...cpuInput}=records[i]
    assert.deepEqual(input,cpuInput)
    assert.deepEqual(Object.keys(one),['instructor'])
    if(!row.sources)assert.equal(one.instructor.displayed,false)
    if(one.instructor.span)assert.ok(row.located&&one.instructor.displayed)
    if(one.instructor.exact)assert.ok(one.instructor.span)
  }
  assert.deepEqual(['displayed','span','exact'].map(k=>larger.records.filter(r=>r.results.instructor[k]).length),[51,44,36])
})

test('the six downloads use one cohort and count withheld replies separately from missing passages',()=>{
  const cpu=report('reader-cpu')
  assert.equal(study.dataset,cpu.dataset)
  assert.equal(study.prompts,createHash('sha256').update(JSON.stringify(cpu.records.map(r=>r.promptHash))).digest('hex'))
  assert.equal(study.backend,'Chrome WebGPU')
  const control=study.rows[0].items.map(r=>r.control==='empty')
  for(const [k,{id,sha,items}] of study.rows.entries()){
    assert.equal(id,catalog[k].id)
    assert.equal(sha,catalog[k].sha)
    assert.deepEqual(items.map(r=>r.control==='empty'),control)
    for(const [i,r] of items.entries()){
      assert.equal(r.lang,cpu.records[i].lang)
      assert.equal(r.ms!==null,!!cpu.records[i].sources)
      assert.equal(r.answer==='empty',!cpu.records[i].sources)
      if(r.located)assert.ok(cpu.records[i].located)
      if(!id.startsWith('smol'))assert.equal(r.located,cpu.records[i].located)
    }
    const metrics=rows=>[rows.filter(r=>r.answer==='exact').length,rows.filter(r=>r.control==='shown').length]
    assert.deepEqual(metrics(items),scoreById[id])
    const {exact,n,removed,replies,speed}=comparison(study).find(r=>r.id===id)
    assert.deepEqual([exact,replies],metrics(items))
    assert.equal(n,72);assert.equal(removed,41)
    const times=items.filter(r=>r.ms!==null).slice(1).map(r=>r.ms).sort((a,b)=>a-b)
    assert.equal(times.length,64)
    assert.equal(speed,(times[31]+times[32])/2)
  }
})

test('model filters recombine to the original counts and sort by the selected measure',()=>{
  for(const each of comparison(study)){
    const parts=['en','id','ko'].map(lang=>comparison(study,lang).find(r=>r.id===each.id))
    for(const prop of ['n','removed','replies','exact'])assert.equal(sum(parts.map(r=>r[prop])),each[prop])
    for(const part of parts)assert.equal(part.n,24)
  }
  for(const lang of ['all','en','id','ko']){
    for(const [key,field] of Object.entries({size:'size',missing:'replies',speed:'speed',exact:'exact'})){
      const series=comparison(study,lang,key).map(r=>r[field])
      assert.deepEqual(series,[...series].sort((a,b)=>field==='exact'?b-a:a-b))
    }
  }
})

test('incomplete or mixed catalog results cannot populate the picker',()=>{
  for(const mutate of [
    d=>d.rows.pop(),d=>d.rows[1]=d.rows[2],d=>d.rows[0].sha=d.rows[1].sha,
    d=>d.rows[0].items.pop(),d=>d.rows[0].items[0].lang='fr',
    d=>d.rows[0].items[0].ms=-1,d=>d.rows[0].items[0].control='lost',
    d=>Object.assign(d.rows[0].items[0],{located:false,answer:'exact'})
  ]){
    const candidate=structuredClone(study)
    mutate(candidate)
    assert.throws(()=>comparison(candidate),/study/)
  }
  assert.throws(()=>comparison(study,'es'),/study/)
  assert.throws(()=>comparison(study,'en','unsupported'),/study/)
})

