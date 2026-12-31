// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {briefs} from '../scripts/samples.mjs'
import {observations,readExam} from '../public/sample-check.mjs'
import {agentDeck} from '../scripts/blind.mjs'
import {researchWords} from '../public/lang/research.mjs'
import {readStudy,topics} from '../public/study.mjs'

const json=file=>JSON.parse(readFileSync(new URL('../public/'+file+'.json',import.meta.url)))
const digest=s=>createHash('sha256').update(s).digest('hex')

test('sample text matches the six authored requests and all 18 completion digests',()=>{
  const {format,model,rows,limit,reviewLimit,reviewer}=json('samples')
  assert.equal(format,1)
  assert.equal(rows.length,6)
  assert.equal(model,'Qwen2.5-0.5B-Instruct')
  assert.equal(reviewer,'Qwen3.5-4B')
  assert.equal(limit,768)
  assert.equal(limit,reviewLimit)
  for(const [i,row] of rows.entries()){
    assert.deepEqual(Object.keys(row).sort(),['answers','cycle','lang','name','prompt','selected','task'])
    assert.deepEqual([row.name,row.task,row.lang,row.prompt],briefs[i])
    assert.equal(typeof row.selected,'boolean')
    assert(Number.isSafeInteger(row.cycle)&&row.cycle>0)
    assert.equal(row.answers.length,3)
    for(const a of row.answers){
      assert.deepEqual(Object.keys(a).sort(),['clipped','hash','text','tokens','words'])
      assert.equal(digest(a.text),a.hash)
      assert(a.text.trim().length&&Number.isInteger(a.tokens)&&a.tokens>0&&a.tokens<=limit)
      assert.equal(typeof a.clipped,'boolean')
      assert.doesNotMatch(a.text,/[\u0000\uFFFD]|<\||\/Users\/|\.spyrm\//u)
    }
  }
})

for(const edition of ['field','lists','transfer'])test('verify all per-question records of '+edition+' before drawing the comparison',()=>{
  const data=json(edition+'-benchmark')
  assert.equal(readStudy(data,edition).results.length,edition==='lists'?12:30)
  const corrupt=change=>{
    const v=structuredClone(data)
    change(v)
    assert.throws(()=>readStudy(v,edition))
  }
  corrupt(d=>d.results.shift())
  corrupt(d=>d.training[0].selectedStep=0)
  if(edition!=='lists'){
    corrupt(d=>d.training[1].meta.train='a'.repeat(64))
    corrupt(d=>d.results.find(r=>r.parity).parity[1]=false)
    corrupt(d=>d.recipe.math.epochs++)
    assert.equal(data.common.length,2)
    corrupt(d=>d.common[0].results[0].meta.limit=300)
    corrupt(d=>d.common[0].results[3].meta.keys.reverse())
    corrupt(d=>d.common[1].results[1].completePass++)
    corrupt(d=>d.common[1].results[2].cases[0].capped=!d.common[1].results[2].cases[0].capped)
  }
  corrupt(d=>d.results[1].cases.pop())
  corrupt(d=>d.results[2].cases[0].hash='x')
  corrupt(d=>d.results[3].seed=77)
  corrupt(d=>d.results[4].checkpoint='0'.repeat(64))
  corrupt(d=>d.training.splice(0,1))
  corrupt(d=>d.differences[0].delta+=.1)
  corrupt(d=>d.differences[0].high=-99)
  if(edition==='lists')corrupt(d=>d.results[0].cases[0].pass=!d.results[0].cases[0].pass)
  else {
    corrupt(d=>d.results.find(r=>r.task==='brief').summary.exact++)
    corrupt(d=>d.results.find(r=>r.task==='dialogue').summary.languages.de.loss=0)
    corrupt(d=>d.results.find(r=>r.task==='math').summary.number++)
    corrupt(d=>d.results.find(r=>r.task==='writing').cases[0].nll+=1)
    corrupt(d=>d.results.find(r=>r.task==='external').summary.checks++)
  }
})

test('gallery observations describe the requested detail without giving a style or truth score',()=>{
  const marks=(agent,answer)=>observations(agent,answer).map(v=>v.ok)
  assert.deepEqual(marks('Echo','I left the light on.\n\nWe watched it fade.'),[true,true])
  assert.deepEqual(marks('Echo','A quiet light.'),[false,false])
  assert.deepEqual(marks('Pip','Reed Island, North Key, Pelican Point'),[true,false])
  assert.deepEqual(marks('Pip','North Key, Pelican Point, Reed Island'),[true,true])
  const record='{"year": 1964, "work": "Harbour in Winter"}'
  assert.deepEqual(marks('Mist',record),[true,true])
  assert.deepEqual(marks('Mist','\x60\x60\x60json\n'+record+'\n\x60\x60\x60'),[false,true])
  assert.deepEqual(marks('Mist','{"year":1964, "work":"Harbour in Winter", "work":"other"}'),[true,false])
  assert.deepEqual(marks('Zip','72 − 18 − 9 = 45 lanterns'),[true])
  assert.deepEqual(marks('Zip','45 earlier. Final −45'),[false])
  assert.deepEqual(marks('Drift','Thank you. When will you be back?'),[true,true])
  assert.deepEqual(marks('Kip','La Luna. El Sol. La Tierra.'),[true])
  for(const row of json('samples').rows){
    for(const answer of row.answers){
      const notes=observations(row.name,answer.text)
      assert.ok(notes.length)
      for(const {name} of notes)assert.equal(researchWords[name].split('|').length,9)
    }
  }
})

test('the separate instructor report counts regressions, missing answers and paired article uncertainty',async()=>{
  const {tally}=await import('../scripts/reading-evidence.mjs')
  const absent=declines=>({exact:declines,quote:!declines,abstained:declines,clipped:false})
  const sample=Array.from({length:64},(_,id)=>({
    id,group:'absent',before:absent(id<16),after:absent(id>=4&&id<52)
  }))
  const score=tally(sample,'absent')
  assert.deepEqual(score.before,{exact:16,quote:48,abstained:16,clipped:0})
  assert.deepEqual(score.after,{exact:48,quote:16,abstained:48,clipped:0})
  assert.equal(score.gained,36)
  assert.equal(score.lost,4)
  assert(score.low<.5&&score.high>.5)
  assert.equal(score.low*32%1,0)
  assert.equal(score.high*32%1,0)
  assert.deepEqual(tally(sample,'absent'),score)
  assert.throws(()=>tally(sample.slice(1),'absent'))
  assert.throws(()=>tally([sample[1],...sample.slice(1)],'absent'))
  sample[5].after.quote=true
  assert.throws(()=>tally(sample,'absent'))
  sample[5].after.quote=false
  sample[5].after.exact=false
  assert.throws(()=>tally(sample,'absent'))
})

for(const edition of ['members','passages'])test('check raw results, adapters and paired cases for '+edition,()=>{
  const mixed=edition==='members'
  const data=json(edition+'-benchmark')
  const verified=readStudy(data,edition)
  assert.equal(verified.results.length,mixed?78:24)
  const corrupt=change=>{
    const copy=structuredClone(data)
    change(copy)
    assert.throws(()=>readStudy(copy,edition))
  }
  corrupt(d=>d.results.shift())
  corrupt(d=>d.training[1].checkpoint='0'.repeat(64))
  corrupt(d=>d.results[1].cases.pop())
  corrupt(d=>d.results[0].cases[1].id='replaced')
  corrupt(d=>d.results.at(-1).cases[0].hash='n/a')
  corrupt(d=>d.results[2].summary.ko.exact++)
  corrupt(d=>d.results[3].summary.id.quoted++)
  corrupt(d=>d.training[0].selectedStep=1)
  corrupt(d=>d.differences[0].delta+=.2)
  if(mixed){
    corrupt(d=>d.training[0].member='unknown')
    corrupt(d=>d.results.find(r=>r.engine==='pythia'&&r.seed).parity[1]=false)
    corrupt(d=>d.results[4].summary.writing.loss+=.008)
    corrupt(d=>d.results[2].cases.find(r=>r.task==='writing').tokens++)
  }else{
    corrupt(d=>d.results[0].summary.comparison.exact++)
    corrupt(d=>d.results[3].summary.bridge.quoted++)
  }
})

test('do not count repeated readings, seeds, pairs or agents as independent prompts',()=>{
  const ids=new Set(),reading=new Set()
  let answers=0,fits=0
  for(const study of ['field','transfer','lists','passages','members']){
    const data=json(study+'-benchmark')
    const here=new Set()
    fits+=data.training.length
    for(const row of data.results){
      answers+=row.cases.length
      for(const c of row.cases){
        if(study==='passages'&&['id','ko'].includes(c.group))reading.add(c.id)
        here.add(c.id)
      }
    }
    const duplicated=[...here].filter(id=>ids.has(id))
    if(study==='members')assert.deepEqual(new Set(duplicated),reading)
    else assert.equal(duplicated.length,0)
    for(const id of here)ids.add(id)
  }
  assert.equal(reading.size,64)
  assert.equal(answers,5376)
  assert.equal(fits,64)
  assert.equal(ids.size,592)
})

test('private agent review covers the assigned questions once and never scores identical text',()=>{
  const groups=['writing','dialogue'].flatMap(task=>briefs.map(([agent],j)=>
    Array.from({length:task==='writing'?8:j<2?6:5},(_,i)=>{
      const id=[agent,task,i].join('-')
      return {agent,task,edition:'crew',id,prompt:id,outputs:['a',i?'b':'a']}
    })))
  const data={groups,round:0,exam:digest('exam')}
  const result=agentDeck(data)
  assert.equal(result.identical,12)
  assert.equal(result.rows.length,68)
  assert.equal(new Set(result.rows.map(r=>r.id)).size,68)
  for(const [agent] of briefs){
    for(const task of ['writing','dialogue']){
      const shown=result.rows.filter(r=>r.task===task&&r.agent===agent)
      assert(Math.abs(shown.map(r=>r.left?1:-1).reduce((a,b)=>a+b,0))<=1)
    }
  }
  assert.notEqual(agentDeck({...data,exam:digest('other')}).fingerprint,result.fingerprint)
  assert.throws(()=>agentDeck({...data,round:6}))
  const dup=structuredClone(data)
  dup.groups[0][0].id=dup.groups[0][1].id
  assert.throws(()=>agentDeck(dup))
})

test('blind writing decks pair exactly 24 prompts, hide identical answers and bind the round to progress',async()=>{
  const {writingDeck}=await import('../scripts/blind.mjs')
  const {crew}=await import('../public/study.mjs')
  function row(i,seed,agent){
    return {id:'aya-'+i,task:'writing',edition:'notes',seed,agent,lang:'id',source:'Aya',
      prompt:'Brief '+i,outputs:['Same',i?'Draft '+seed:'Same']}
  }
  const prompts={writing:'f'.repeat(64),groups:[42,91].map(seed=>Array.from({length:24},(_,i)=>row(i,seed)))}
  const study=writingDeck(prompts)
  assert.equal(study.rows.length,46)
  assert.equal(study.identical,2)
  assert.equal(study.practice,false)
  assert.throws(()=>writingDeck({...prompts,groups:prompts.groups.slice(1)}))
  const practice={writing:'c'.repeat(64),round:0,groups:crew.map((name,j)=>
    Array.from({length:4},(_,i)=>row(i+4*j,42,name)))}
  const first=writingDeck(practice)
  assert(first.practice&&first.rows.length===23)
  assert.notEqual(first.fingerprint,writingDeck({...practice,round:1}).fingerprint)
  assert.throws(()=>writingDeck({...practice,round:6}))
  for(const [key,value] of [['seed',91],['lang','xx'],['id','aya-1'],['agent','Mist']]){
    const bad=structuredClone(practice)
    bad.groups[0][0][key]=value
    assert.throws(()=>writingDeck(bad))
  }
  const bad=structuredClone(prompts)
  bad.groups[1][3].prompt='Different'
  assert.throws(()=>writingDeck(bad))
})

test('release rejects altered briefs, private recording fields and edits even outside a comparison',async()=>{
  const {verifyRecordings}=await import('../scripts/samples.mjs')
  const {readSamples}=await import('../public/sample-check.mjs')
  const data=json('samples')
  assert.equal(readSamples(data),data)
  assert.equal(verifyRecordings(data),data.exam?.answers??0)
  for(const change of [
    d=>d.user='private',d=>d.rows[1].path='private',d=>d.rows[2].answers[1].trace=[],
    d=>d.rows[0].prompt+='?',d=>d.rows[5].lang='en',d=>d.rows[5].task='writing',
    d=>d.rows[1].answers[0].clipped=true,d=>d.rows[3].answers[1].words=-1,
    d=>d.rows[0].answers[1].tokens=769,d=>d.rows[1].answers[0].text='\u0000',
    d=>d.rows[5].answers[2].text='/Users/test/.spyrm/',d=>d.outputLanguage='es',
    d=>d.model='different',d=>d.rows[4].cycle=d.rows[1].cycle,d=>d.rows[1]=null
  ]){
    const edited=structuredClone(data)
    change(edited)
    assert.throws(()=>readSamples(edited),/samples/)
    assert.throws(()=>verifyRecordings(edited))
  }
  const altered=structuredClone(data)
  altered.rows[5].answers[1].text+='.'
  assert.throws(()=>verifyRecordings(altered),/recording/)
  const badExam={...data,exam:{}}
  assert.equal(readSamples(badExam),badExam)
  assert.throws(()=>verifyRecordings(badExam),/exam/)
})

test('an edited answer fails the browser check before it reaches the gallery or reading room',async()=>{
  const {checkRecordedText}=await import('../public/sample-check.mjs')
  const {runs,school,studio}=json('reading')
  const samples=json('samples').rows.flatMap(r=>r.answers)
  const pairs=runs.flatMap(r=>[...r.spyrm.answers,...r.pythia.answers])
  const answers=[...samples,...pairs,...(school?.rows??[]),...(studio?.rows??[])]
  assert.equal(await checkRecordedText(answers),true)
  assert.equal(await checkRecordedText(answers,null),false)
  const edited=x=>({...x,text:x.text+'!'})
  await assert.rejects(checkRecordedText([edited(answers[0])]),/recording/)
  await assert.rejects(checkRecordedText([...answers,edited(answers.at(-1))]),/recording/)
  assert.equal(await checkRecordedText([answers[0],answers[0]]),true)
})

test('the seven recorded models answer 592 held-out questions each and share their checkpoints with the gallery',()=>{
  const gallery=json('samples')
  const exam=readExam(gallery)
  assert.equal(exam.inputs,592)
  assert.equal(exam.answers,4144)
  assert.equal(exam.runs.reduce((n,r)=>n+Object.values(r.scores).reduce((s,g)=>s+g.count,0),0),4144)
  assert.equal(new Set(exam.runs.map(r=>r.weights)).size,7)
  const corrupt=fn=>{
    const bad=structuredClone(gallery)
    fn(bad.exam,bad.rows)
    assert.throws(()=>readExam(bad),/exam/)
  }
  corrupt(e=>e.answers--)
  corrupt(e=>e.runs.pop())
  corrupt(e=>e.runs[1].weights=e.runs[2].weights)
  corrupt(e=>e.fingerprint='private')
  corrupt(e=>e.runs[4].cycle++)
  corrupt((e,r)=>r[0].selected=!r[0].selected)
  corrupt(e=>e.runs[1].scores.writing.nll=NaN)
  corrupt(e=>e.runs[1].scores.writing.hash='private')
  corrupt(e=>e.runs[3].scores.math.passed++)
  corrupt(e=>e.runs[4].scores.lists.count--)
  corrupt(e=>e.runs[5].scores.reading.capped=-1)
  corrupt(e=>e.runs[6].scores.external.same=49)
  corrupt((e,r)=>r[0]=null)
  corrupt(e=>e.runs[1].scores.math.strict=e.runs[1].scores.math.passed+1)
  corrupt(e=>e.runs[2].scores.brief.strict=e.runs[2].scores.brief.passed+1)
  corrupt(e=>delete e.runs[5].scores.dialogue)
})

test('the stricter arithmetic score explains the required last-line marker in all nine languages',()=>{
  const phrases=researchWords.examEnding.split('|')
  assert.equal(phrases.length,9)
  for(const copy of phrases)assert.equal(copy.split('####').length,2)
})

test('both extra studies publish the comparisons and keep reused training separate',()=>{
  const math=json('steps-benchmark'),languages=json('languages-benchmark'),prior=json('transfer-benchmark')
  const m=readStudy(math,'steps'),l=readStudy(languages,'languages')
  assert.deepEqual(new Set(m.results.map(r=>r.task)),new Set(['shortMath','workedMath','equationMath']))
  assert.deepEqual(new Set(l.results.map(r=>r.task)),new Set(['targetLanguage','humanTargets']))
  assert.equal(math.results.length,14)
  assert.equal(languages.runs.length,6)
  const all=[...math.results,...languages.runs]
  assert.equal(all.reduce((n,r)=>n+r.cases.length,0),2440)
  const ids=new Set(all.flatMap(r=>r.cases.map(c=>c.id)))
  assert.equal(ids.size,236)
  for(const study of ['field','transfer','lists','passages','members']){
    for(const r of json(study+'-benchmark').results)for(const c of r.cases)assert(!ids.has(c.id))
  }
  for(const fit of math.training.filter(r=>r.meta.task==='math')){
    const old=prior.training.find(r=>r.meta.task==='math'&&r.meta.engine===fit.meta.engine&&r.meta.seed===fit.meta.seed)
    assert.deepEqual(fit,old)
  }
  for(const run of [...m.results,...l.results]){
    assert(run.cases.length===run.summary.count)
    if(run.task==='targetLanguage')assert.equal(Object.keys(run.summary.languages).length,9)
    if(run.task==='humanTargets')assert(run.summary.loss>0)
  }
  for(const key of ['steps','languages']){
    const source=key==='steps'?math:languages
    for(const change of [
      d=>d.training.pop(),
      d=>d.training[0].meta.recipe.rate*=2,
      d=>d.training[0].adapter='a'.repeat(64),
      d=>(d.runs||d.results)[0].cases.reverse(),
      d=>(d.runs||d.results)[2].cases[2].hash=null,
      d=>(d.runs||d.results)[1].seed=5,
      d=>{if(d.paired)d.paired.nll.delta+=.05;else d.differences[0].delta+=.05},
      d=>{if(d.paired)d.runs[2].summary.unknown++;else d.results[4].summary.exact++},
      d=>{if(d.paired)d.runs[1].languages.id.nll+=1;else d.results[6].limit=256},
      d=>{if(d.paired)d.runs[4].parity=[true,false,true];else d.results[1].cases[0].hash='f'.repeat(64)},
      d=>{if(d.paired)d.runs[0].cases[0].detected='eng';else d.within[2].delta+=.25}
    ]){
      const input=structuredClone(source)
      change(input)
      assert.throws(()=>readStudy(input,key))
    }
  }
})

test('benchmark choices name the exercise and identify the kind of measurement',()=>{
  for(const [study,tasks] of Object.entries({steps:['shortMath','workedMath','equationMath'],languages:['targetLanguage','humanTargets']})){
    assert.deepEqual(topics(study),tasks)
    for(const k of [...tasks,study+'Study',study+'Note']){
      assert.equal(researchWords[k].split('|').filter(t=>t.trim()).length,9)
    }
  }
})

test('free writing reports aggregate actual answer checks without calling them quality scores',()=>{
  assert.deepEqual(topics('notebooks'),['targetLanguage','humanTargets'])
  const d=json('notebooks-benchmark')
  // The human reference in row two is longer than any training target.
  assert.equal(d.runs[0].cases[1].tokens,804)
  assert.equal(d.runs[0].summary.targetTokens,9347)
  const study=readStudy(d,'notebooks')
  assert.equal(d.answers,144)
  assert.equal(study.results.length,12)
  assert.equal(study.differences.length,2)
  assert.equal(d.references.cues,43)
  assert.equal(d.runs[0].cases.length,24)
  for(const row of study.results){
    assert.equal(row.summary.languages.en.count,6)
    assert.equal(row.summary.languages.es.count,4)
    assert.equal(row.summary.languages.id.count,2)
    assert(row.summary.cues>=0&&row.summary.cues<=48)
    assert.equal(row.summary.both,row.cases.filter(r=>r.first&&r.second).length)
  }
  for(const key of ['notebooksStudy','notebooksNote','hits','bothHits']){
    assert.equal(researchWords[key].split('|').filter(Boolean).length,9)
  }
  for(const change of [
    x=>x.runs.pop(),x=>x.training[0].meta.recipe.limit=256,
    x=>x.runs.forEach(({cases})=>{cases[1].tokens--;cases[5].tokens++}),
    x=>x.tokens.context++,x=>x.references.cues++,x=>x.languages.es--,
    x=>x.training[1].adapter='b'.repeat(64),x=>x.runs[2].summary.cues++,
    x=>x.runs[2].cases[0].both=!x.runs[2].cases[0].both,
    x=>x.runs[2].cases[2].lang='id',x=>x.runs[0].cases[1].hash='text',
    x=>x.runs[4].parity=[false,true,true],x=>x.paired.nll.delta+=.1,
  ]){
    const edited=structuredClone(d)
    change(edited)
    assert.throws(()=>readStudy(edited,'notebooks'))
  }
})

test('paired outcomes use each native baseline and include every selected repeat',async()=>{
  const {pairedChecks,studies}=await import('../public/study.mjs')
  for(const key of studies){
    const study=readStudy(json(key+'-benchmark'),key)
    for(const subject of topics(key)){
      const rows=study.results.filter(r=>r.task===subject)
      for(const runs of [rows,...(key==='members'?[rows.filter(r=>!r.seed||r.member==='Drift')]:[])]){
        const {key:metric,counts}=pairedChecks(key,runs,0)
        const single=[42,91].map(seed=>pairedChecks(key,runs,seed).counts)
        assert.equal(counts.length,2)
        for(const [i,engine] of ['spyrm','pythia'].entries()){
          const {gained,lost,retained,missed}=counts[i]
          const first=runs.find(r=>r.engine===engine&&!r.seed)
          const trained=runs.filter(r=>r.engine===engine&&r.seed)
          const passed=r=>r.cases.filter(c=>c[metric]).length
          const n=first.cases.length*trained.length
          assert.equal(gained+lost+retained+missed,n)
          assert.equal(retained+lost,passed(first)*trained.length)
          assert.equal(retained+gained,trained.map(passed).reduce((a,b)=>a+b,0))
          for(const part of Object.keys(counts[i]))assert.equal(counts[i][part],single[0][i][part]+single[1][i][part])
        }
        if(key==='notebooks'){
          assert.equal(metric,'both')
          assert.deepEqual(counts,[{gained:3,lost:1,retained:23,missed:21},{gained:2,lost:1,retained:23,missed:22}])
        }
      }
    }
  }
  for(const id of ['statistic','shiftTitle','shiftNote','retainedPair','missedPair','attemptsPair'])
    assert.equal(researchWords[id].split('|').filter(Boolean).length,9)
})
test('paired outcomes refuse unrelated cases, baselines and unknown results',async()=>{
  const {pairedChecks}=await import('../public/study.mjs')
  const {results}=readStudy(json('field-benchmark'),'field')
  const rows=results.filter(r=>r.task==='math')
  for(const change of [
    x=>x.find(r=>r.seed).cases.reverse(),
    x=>x.find(r=>r.seed).cases[0].number=null,
    x=>x.find(r=>!r.seed).cases[0].number=1,
    x=>x.splice(x.findIndex(r=>!r.seed),1),
    x=>x.pop(), x=>x.push(x[0]),x=>x[0].engine='none',
    x=>x[0].task='external'
  ]){
    const d=structuredClone(rows)
    change(d)
    assert.throws(()=>pairedChecks('field',d,0))
  }
  assert.throws(()=>pairedChecks('field',rows,1))
})

test('browser check accepts a verified use of the word undefined and still checks the rest of the page',async()=>{
  const {verifyPageText}=await import('../scripts/browser-check.mjs')
  const quote=json('reading').studio.rows.find(r=>/\bundefined\b/.test(r.text)).text
  verifyPageText('Header\n'+quote+'\nResults','Class',[quote])
  assert.throws(()=>verifyPageText(quote,'Other page'))
  for(const v of ['undefined','NaN','[object Object]',quote]){
    assert.throws(()=>verifyPageText(quote+'\n'+v,'Class',[quote]))
  }
  assert.throws(()=>verifyPageText('undefined','Class',['undefined']))
  assert.throws(()=>verifyPageText(quote.substring(4),'Class',[quote]))
})
