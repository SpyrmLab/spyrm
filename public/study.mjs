// SPDX-License-Identifier: MIT
// Only display the complete paired experiments. The downloadable file
// always keeps the native per-question records.
export const standard=['brief','writing','math','external','dialogue']
export const groups=['extracted','formatted']
export const crew=['Echo','Pip','Mist','Zip','Drift','Kip']
export const passages=['idQA','koQA','bridgeQA','compareQA']
const arithmetic={short:'shortMath',words:'workedMath',equations:'equationMath'}
export const languageCodes=['en','es','fr','de','pt','ja','ko','zh','id']
const editions={field:standard,transfer:standard,lists:groups,passages,members:['longForm','idQA','koQA'],
  steps:Object.values(arithmetic),languages:['targetLanguage','humanTargets'],notebooks:['targetLanguage','humanTargets']}
export const studies=Object.keys(editions)
export const topics=which=>editions[which]||[]

function requireValue(ok){
  if(!ok)throw Error('Invalid experiment record.')
}
const valid=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max
const real=n=>Number.isFinite(n)&&n>=0
const digest=h=>typeof h==='string'&&/^[0-9a-f]{64}$/u.test(h)
const sum=(rows,k)=>rows.reduce((n,r)=>n+Number(r[k]),0)
const agrees=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7
function writing(cases,s){
  requireValue(s&&s.count===cases.length&&cases.every(c=>valid(c.words,65536)&&valid(c.tokens,1024)&&c.tokens>0&&
    real(c.repeat)&&c.repeat<=1&&real(c.nll)&&typeof c.prose==='boolean'))
  requireValue(s.prose===sum(cases,'prose')&&s.words===sum(cases,'words')&&s.tokens===sum(cases,'tokens')&&
    agrees(s.loss,sum(cases,'nll')/s.tokens)&&agrees(s.repeat,sum(cases,'repeat')/s.count))
}
function tally(r){
  const {cases,summary:s,task}=r
  if(task==='writing'||task==='dialogue'){
    writing(cases,s)
    if(task==='dialogue')for(const lang of ['en','es','fr','de']){
      const group=cases.filter(c=>c.id.startsWith('oasst-'+lang+'-'))
      requireValue(group.length===4)
      writing(group,s.languages?.[lang])
    }
    return
  }
  const bool=key=>requireValue(cases.every(c=>typeof c[key]==='boolean')&&sum(cases,key)===s[key])
  bool('exact')
  if(task==='external'){
    requireValue(cases.every(c=>valid(c.total,64)&&c.total>=2&&valid(c.checks,c.total)&&c.exact===(c.checks===c.total))&&
      s.checks===sum(cases,'checks')&&s.constraints===sum(cases,'total'))
  }else if(task==='brief'){
    bool('format')
    const pairs=new Map()
    for(const c of cases){
      const k=c.id.slice(0,c.id.lastIndexOf('-'))
      if(!pairs.has(k))pairs.set(k,[])
      pairs.get(k).push(c.exact)
    }
    requireValue(pairs.size===s.works&&[...pairs.values()].every(v=>v.length===2)&&
      [...pairs.values()].filter(v=>v.every(Boolean)).length===s.pairs)
  }else if(task==='math'){
    bool('number')
    bool('marked')
  }
}
function unfold(run,task){
  requireValue(run.cases?.length===32)
  const cases=run.cases.filter(c=>c.group===task)
  const metric=run.summary?.[task]
  requireValue(cases.length===16&&cases.every(c=>typeof c.pass==='boolean')&&metric?.total===16&&
    cases.filter(c=>c.pass).length===metric.passed)
  return {task,engine:run.engine,seed:run.seed,summary:{count:metric.total,exact:metric.passed},cases:cases.map(c=>({...c,exact:c.pass}))}
}

// Refuse a paired score when the two engines saw different data or a
// different budget. The recipe and saved step belong to the actual fit.
function verifyFits(data,which){
  const full=which==='field'||which==='transfer'
  const pins=new Map()
  for(const row of data.training){
    const {engine,seed}=row.meta||row
    const task=full?row.meta.task:which
    const spec=full?data.recipe[task]:data.recipe
    const {epochs,batch,limit,rate,window}=spec
    const examples=which==='members'?100:which!=='field'?128:
      ({writing:80,brief:128,math:160,dialogue:64})[task]
    const perEpoch=examples/batch
    requireValue(['spyrm','pythia'].includes(engine)&&[42,91].includes(seed)&&batch===2&&
      valid(epochs,3)&&epochs>0&&valid(limit,1024)&&limit>0&&valid(window,1024)&&window>0&&
      real(rate)&&rate>0&&rate<=.001&&valid(row.selectedStep,perEpoch*epochs)&&
      row.selectedStep>0&&row.selectedStep%perEpoch===0)
    if(full){
      const m=row.meta
      requireValue(m.base===data.model&&m.steps===epochs*perEpoch&&
        ['rate','window','epochs','limit','batch'].every(k=>m.recipe[k]===spec[k])&&
        digest(m.train)&&digest(m.validation)&&digest(m.lessons)&&m.train!==m.validation)
      const source=[m.train,m.validation,m.lessons].join('/')
      if(!pins.has(task))pins.set(task,source)
      requireValue(source===pins.get(task))
    }
  }
  if(full){
    requireValue(pins.size===4&&digest(data.lessons)&&digest(data.dialogue)&&
      (which==='field'||digest(data.library)&&digest(data.transfer)))
    for(const run of data.results){
      const source=run.task==='external'?'writing':run.task
      requireValue(run.limit===data.recipe[source].limit)
      if(run.engine==='pythia'&&run.seed&&['writing','dialogue'].includes(run.task))
        requireValue(run.parity?.length===3&&run.parity.every(ok=>ok===true))
    }
  }
}
export function readStudy(data,which){
  const list=which==='lists'
  requireValue(Object.hasOwn(editions,which)&&data?.format===1&&!!data.transfer===(which==='transfer'))
  const language=which==='languages'||which==='notebooks'
  requireValue((language?data.expectedRevision:data.pythia)==='04020392c7a817b6311912d6ad229c1c6ff83e9e'&&
    (language?data.base:data.model)==='fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe')
  if(language||which==='steps')return readCourse(data,language,which==='notebooks')
  verifyFits(data,which)
  if(which==='members'||which==='passages')return readProfiles(data,which)
  requireValue(Array.isArray(data.results)&&data.results.length===(list?6:30))
  requireValue(data.seeds?.length===2&&data.seeds[0]===42&&data.seeds[1]===91&&data.training?.length===(list?4:16))
  const references=new Map()
  for(const r of data.training){
    const {task,seed,engine}=r.meta||r,hash=r.adapter||r.checkpoint
    const key=[task,seed,engine].join('/')
    requireValue(!references.has(key)&&digest(hash)&&real(r.initial)&&real(r.validation)&&real(r.trainSeconds))
    references.set(key,hash)
  }
  for(const r of data.results){
    const source=list?'lists':r.task==='external'?'writing':r.task
    requireValue(digest(r.checkpoint)&&r.checkpoint===(r.seed?references.get([source,r.seed,r.engine].join('/')):data.model))
  }
  const results=list?data.results.flatMap(run=>groups.map(task=>unfold(run,task))):data.results
  const counts=list?[16,16]:which==='transfer'?[64,16,128,24,16]:[48,24,64,24,16]
  for(const [i,task] of topics(which).entries()){
    const rows=results.filter(r=>r.task===task)
    let keys
    for(const engine of ['spyrm','pythia'])for(const seed of [0,42,91]){
      const r=rows.find(r=>r.engine===engine&&r.seed===seed)
      const s=r?.summary,n=counts[i]
      requireValue(s?.count===n&&r.cases?.length===n)
      if(!keys)keys=r.cases.map(c=>c.id)
      requireValue(new Set(keys).size===n&&r.cases.every((c,k)=>typeof c.id==='string'&&c.id===keys[k]&&digest(c.hash)))
      tally(r)
      if(task==='writing'||task==='dialogue')requireValue(real(s.loss)&&valid(s.prose,n))
      else requireValue(valid(s.exact,n))
      if(task==='dialogue')for(const lang of ['en','es','fr','de'])requireValue(real(s.languages?.[lang]?.loss))
      if(task==='math')requireValue(valid(s.number,n))
      if(task==='brief')requireValue(s.works===n/2&&valid(s.pairs,n/2))
      if(task==='external')requireValue(Number.isSafeInteger(s.constraints)&&s.constraints>=n&&valid(s.checks,s.constraints))
    }
  }
  requireValue(Array.isArray(data.differences)&&data.differences.every(d=>[d.delta,d.low,d.high].every(Number.isFinite)&&d.low<=d.high))
  const expected=topics(which).flatMap(task=>task==='math'?[[task,'exact'],[task,'number']]:
    [[task,task==='writing'||task==='dialogue'?'nll':'exact']])
  requireValue(data.differences.length===expected.length)
  for(const [task,metric] of expected){
    const d=data.differences.find(r=>r.task===task&&r.metric===metric)
    const rows=results.filter(r=>r.task===task&&r.seed)
    const score=r=>r.summary[metric==='nll'?'loss':metric]/(metric==='nll'?1:r.summary.count)
    const delta=rows.reduce((n,r)=>n+score(r)*(r.engine==='spyrm'?1:-1),0)/2
    requireValue(d&&d.n===(task==='brief'?rows[0].summary.works:rows[0].summary.count)&&Math.abs(d.delta-delta)<2e-7)
  }
  const common=!list&&data.common?readCommon(data,which):null
  return {results,differences:data.differences,common}
}

// This is a separate decode of the same weights with one fixed sampler.
// Compare both adapters with the untuned base at the same token budget.
function readCommon(data,which){
  requireValue(Array.isArray(data.common)&&data.common.length===2)
  let decoder,script,device
  for(const [i,run] of data.common.entries()){
    requireValue(run.format===1&&run.method==='common-mlx-prose'&&run.model===data.model&&
      run.extended===(which==='transfer')&&run.results.length===10)
    const seen=new Set()
    for(const r of run.results){
      const m=r.meta,key=[m.task,m.engine,m.seed].join('/')
      const trained=m.engine==='spyrm'||m.engine==='pythia'
      const source=data.results.find(x=>x.task===m.task&&x.engine===(trained?m.engine:'spyrm')&&x.seed===m.seed)
      decoder??=m.decoder;script??=m.script;device??=m.device
      requireValue(!seen.has(key)&&['writing','dialogue'].includes(m.task)&&
        (trained?[42,91].includes(m.seed):m.engine==='base'&&m.seed===0)&&
        m.limit===[256,768][i]&&digest(m.lessons)&&digest(decoder)&&m.decoder===decoder&&
        digest(script)&&m.script===script&&['gpu','cpu'].includes(device)&&m.device===device&&
        m.checkpoint===source.checkpoint&&m.keys.length===source.cases.length&&
        m.keys.every((k,j)=>k===source.cases[j].id))
      seen.add(key)
      const items=r.cases
      requireValue(r.count===source.cases.length&&items.length===r.count&&items.every(c=>
        digest(c.output)&&valid(c.tokens,m.limit)&&c.tokens>0&&valid(c.words,65536)&&
        real(c.repeat)&&c.repeat<=1&&typeof c.prose==='boolean'&&c.capped===(c.tokens===m.limit)))
      requireValue(r.passed===sum(items,'prose')&&r.capped===sum(items,'capped')&&
        r.completePass===items.filter(c=>c.prose&&!c.capped).length&&
        agrees(r.repetition,sum(items,'repeat')/r.count))
    }
  }
  return data.common
}

// Mixed and reading studies reuse the exact same TyDi questions. Keep
// the six members as paired repetitions, never as six distinct test sets.
const ids={idQA:'id',koQA:'ko',bridgeQA:'bridge',compareQA:'comparison',longForm:'writing'}
function readProfiles(data,which){
  const mixed=which==='members'
  const parts=topics(which),n=mixed?24:4
  requireValue(data.task===(mixed?'members':'reading')&&data.seeds?.join(',')==='42,91'&&
    data.training?.length===n&&data.results?.length===n+2&&digest(data.train))
  if(mixed)requireValue(data.members?.join(',')===crew.join(',')&&data.limits?.writing===768&&
    data.limits?.reading===64&&digest(data.test))
  else requireValue(data.recipe?.limit===64&&data.test?.length===2&&data.test.every(digest))
  const records=new Map(),seen=new Set(),results=[]
  const key=r=>[r.engine,r.seed,mixed?r.member:''].join('/')
  for(const r of data.training){
    requireValue(!records.has(key(r))&&digest(r.checkpoint)&&real(r.initial)&&real(r.validation)&&real(r.trainSeconds))
    records.set(key(r),r.checkpoint)
  }
  let keys,tokens
  for(const r of data.results){
    const k=key(r)
    requireValue(!seen.has(k)&&['spyrm','pythia'].includes(r.engine)&&[0,42,91].includes(r.seed)&&
      (!mixed||(r.seed?crew.includes(r.member):r.member==='base'))&&digest(r.checkpoint)&&
      r.checkpoint===(r.seed?records.get(k):data.model))
    if(mixed&&r.seed&&r.engine==='pythia')requireValue(r.parity?.length===3&&r.parity.every(ok=>ok===true))
    seen.add(k)
    if(!keys)keys=r.cases.map(c=>c.id)
    requireValue(r.cases.length===(mixed?72:128)&&new Set(keys).size===r.cases.length&&
      r.cases.every((c,i)=>typeof c.id==='string'&&c.id===keys[i]&&digest(c.hash)))
    for(const task of parts){
      const group=ids[task],long=task==='longForm'
      const cases=r.cases.filter(c=>(mixed?(c.task==='writing'?'writing':c.lang):c.group)===group)
      const s=r.summary[group]
      requireValue(s?.count===(long?8:32)&&s.count===cases.length)
      if(long){
        const sizes=cases.map(c=>c.tokens).join(',')
        if(!tokens)tokens=sizes
        requireValue(tokens===sizes&&agrees(s.words,sum(cases,'words')/s.count))
        writing(cases,{...s,words:sum(cases,'words'),tokens:sum(cases,'tokens')})
      }else{
        requireValue(cases.every(c=>typeof c.exact==='boolean'&&typeof c.quoted==='boolean'&&(!c.exact||c.quoted)))
        requireValue(sum(cases,'exact')===s.exact&&sum(cases,'quoted')===s.quoted)
      }
      results.push({task,member:r.member,seed:r.seed,engine:r.engine,cases,summary:s})
    }
  }
  const differences=[]
  const expected=parts.flatMap(t=>t==='longForm'?[[t,'nll'],[t,'prose']]:[[t,'exact']])
  requireValue(data.differences?.length===expected.length)
  for(const [task,metric] of expected){
    const rows=results.filter(r=>r.task===task&&r.seed)
    const score=({summary:s})=>metric==='nll'?s.loss:s[metric]/s.count
    const gap=rows.reduce((total,r)=>total+(r.engine==='spyrm'?1:-1)*score(r),0)/(n/2)
    const d=data.differences.find(v=>v.task===ids[task]&&v.metric===metric)
    requireValue(d?.n===rows[0].summary.count&&agrees(d.delta,gap)&&Number.isFinite(d.low)&&Number.isFinite(d.high)&&d.low<=d.high)
    differences.push({...d,task})
  }
  return {results,differences}
}

// The extended studies use different recipes and native output schemas.
// Keep their raw downloads intact and normalize only after verifying the pairs.
const coursePlan={
  short:['math',128,64,2,.0001,432,256],
  words:['math-words',512,512,1,.00007,432,384],
  equations:['math-equations',512,512,1,.00007,432,384],
  languages:['aya-dialogue',108,108,1,.00004,352,256],
  notebooks:['writing-notes',36,36,1,.00002,768,896]
}
const engines=['spyrm','pythia']
const diagnostics=['matched','unknown','loop','copy']
function checkFit(fit,plan,base){
  const {meta:m,selectedStep:step}=fit,s=m.recipe
  const [task,steps,interval,epochs,rate,window,limit]=plan
  requireValue(m.task===task&&m.steps===steps&&m.base===base&&[42,91].includes(m.seed)&&engines.includes(m.engine)&&
    s.batch===2&&s.epochs===epochs&&s.rate===rate&&s.window===window&&s.limit===limit&&
    step>0&&valid(step,steps)&&step%interval===0&&[m.train,m.validation,m.lessons,fit.adapter].every(digest)&&
    m.train!==m.validation&&[fit.trainSeconds,fit.initial,fit.validation].every(real))
}
function checkInterval(d,delta){
  requireValue(!!d&&[d.low,d.high,d.delta].every(Number.isFinite)&&d.low<=d.high&&Math.abs(d.delta-delta)<2e-7)
}
function languageSummary(cases,s,n){
  const tokens=sum(cases,'tokens')
  requireValue(cases.length===n&&s.count===n&&s.targetTokens===tokens&&agrees(s.nll,sum(cases,'nll')/tokens))
  for(const k of diagnostics)requireValue(s[k]===sum(cases,k))
  return {...s,loss:s.nll}
}
const writingCounts={en:6,es:4,fr:2,de:2,pt:2,ja:2,ko:2,zh:2,id:2}
// Reference lengths include EOS. The training window applies only to
// training and validation. Held-out texts are scored in full, even at 804.
const writingTargets=[269,804,748,370,250,437,534,160,551,269,307,571,
  194,169,408,297,245,149,315,451,323,420,340,766]
function checkLanguage(row,first,notebooks){
  const {cases,engine,seed,parity}=row
  if(engine==='pythia'&&seed)requireValue(parity?.length===3&&parity.every(v=>v===true))
  else requireValue(parity===null)
  for(const [i,c] of cases.entries()){
    const pattern=notebooks?/^(aya|dolly|oasst-(?:en|es)|oasst2)-\d+$/:/^aya-\d+$/
    requireValue(pattern.test(c.id)&&languageCodes.includes(c.lang)&&c.lang===first[i].lang&&
      valid(c.letters,65536)&&(c.detected===null||/^[a-z]{2}$/.test(c.detected))&&c.matched===(c.detected===c.lang)&&
      c.unknown===(c.detected===null)&&diagnostics.every(k=>typeof c[k]==='boolean')&&
      (notebooks?c.tokens===writingTargets[i]:c.tokens>0&&valid(c.tokens,352))&&c.tokens===first[i].tokens&&real(c.nll))
  }
  const summary=languageSummary(cases,row.summary,first.length)
  if(notebooks){
    for(const r of cases)requireValue(typeof r.first==='boolean'&&typeof r.second==='boolean'&&r.both===(r.first&&r.second))
    requireValue(summary.cues===sum(cases,'first')+sum(cases,'second')&&summary.both===sum(cases,'both')&&
      summary.letters===sum(cases,'letters'))
  }
  summary.languages={}
  for(const code of languageCodes){
    const group=cases.filter(c=>c.lang===code)
    if(!notebooks)summary.languages[code]=languageSummary(group,row.languages[code],12)
    else{
      requireValue(group.length===writingCounts[code])
      const targetTokens=sum(group,'tokens')
      summary.languages[code]={count:group.length,targetTokens,loss:sum(group,'nll')/targetTokens,matched:sum(group,'matched')}
    }
  }
  return summary
}
function readCourse(data,language,notebooks){
  const {training}=data,base=language?data.base:data.model
  const labels=notebooks?['notebooks']:language?['languages']:Object.keys(arithmetic)
  const runs=language?data.runs:data.results,n=notebooks?24:language?108:128
  requireValue(training.length===labels.length*4&&runs.length===training.length+2)
  if(notebooks){
    requireValue(data.course==='987bf1412c27acad8414d075d3434f700bf923f14ddd20866ef80c02232fa725'&&
      data.alignment==='982fb4af7e0459dd45689674cad5341587ea2abb6356f2224c7a8c37ac6562eb'&&
      data.prompts===24&&data.answers===144&&data.tokens.context===5196&&data.tokens.target===25055&&
      data.references.cues===43&&Object.keys(data.languages).length===languageCodes.length&&
      languageCodes.every(code=>data.languages[code]===writingCounts[code]))
  }else if(language){
    requireValue(data.course==='9676a8d7be21d1823ad31220dc282ae752222827e41943f684ad6df85d3b57ec'&&
      data.alignment==='ab0566a12c731b634b9b811d959e906565f176ee880441fdeb1ee93ac96f4ba5'&&
      data.promptCount===108&&data.answers===648&&data.tokens.context===17041&&data.tokens.target===20770&&
      data.detector==='lingua-language-detector 2.1.1 low accuracy 0.10')
  }else{
    requireValue(data.test==='dc029c651496fd652c9d8c3c0c1cca438bc5dfbd51064c90758d60b5d6aef12a'&&
      data.questions===128&&data.seeds.join(',')==='42,91'&&data.differences.length===6&&data.within.length===6)
  }
  const first=runs[0].cases
  requireValue(first.length===n&&new Set(first.map(c=>c.id)).size===n)
  const baselines=engines.map(engine=>runs.find(r=>r.engine===engine&&r.seed===0))
  const same=baselines[0].cases.filter((c,i)=>c.hash===baselines[1].cases[i].hash).length
  if(language&&!notebooks)requireValue(data.baseSame===same)
  if(!language)requireValue(same===n&&baselines.every(r=>r.label==='frozen')&&
    baselines[0].cases.every((c,i)=>['number','marked','exact'].every(k=>c[k]===baselines[1].cases[i][k])))
  const results=[],differences=[],rates={}
  for(const label of labels){
    const rows=runs.filter(r=>!r.seed||language||r.label===label)
    const plan=coursePlan[label],pins=new Set()
    requireValue(rows.length===6)
    const scored=[]
    for(const engine of engines)for(const seed of [0,42,91]){
      const row=rows.find(r=>r.engine===engine&&r.seed===seed)
      const fit=seed&&training.find(f=>f.meta.task===plan[0]&&f.meta.seed===seed&&f.meta.engine===engine)
      if(seed){
        checkFit(fit,plan,base)
        const m=fit.meta
        if(language)requireValue(m.lessons===data.course)
        pins.add([m.train,m.validation,m.lessons].join('/'))
      }
      requireValue(row.checkpoint===(seed?fit.adapter:base)&&row.cases.length===n&&
        row.cases.every((c,i)=>c.id===first[i].id&&digest(c.hash)))
      if(language)scored.push({...row,summary:checkLanguage(row,first,notebooks)})
      else{
        requireValue(row.limit===384&&row.task==='math'&&row.summary.count===n&&row.cases.every(c=>/^gsmtest-\d+$/.test(c.id)))
        tally(row)
        scored.push(row)
      }
    }
    requireValue(pins.size===1)
    const topics=language?editions.languages:[arithmetic[label]]
    for(const task of topics)for(const row of scored)results.push({...row,task})
    for(const metric of language?['nll',...diagnostics]:['number','exact']){
      const average=engine=>scored.filter(r=>r.seed&&r.engine===engine)
        .reduce((v,{summary:s})=>v+(metric==='nll'?s.nll:s[metric]/n)/2,0)
      const d=language?data.paired[metric]:data.differences.find(x=>x.label===label&&x.metric===metric)
      if(!language)requireValue(d.n===n&&d.task==='math')
      checkInterval(d,average('spyrm')-average('pythia'))
      if(!language||metric==='matched'||metric==='nll')
        differences.push({...d,n,metric,task:language?metric==='nll'?'humanTargets':'targetLanguage':arithmetic[label]})
      if(metric==='number')rates[label]=Object.fromEntries(engines.map(e=>[e,average(e)]))
    }
  }
  if(!language)for(const engine of engines)for(const [a,b] of [['words','short'],['equations','short'],['equations','words']]){
    const d=data.within.find(r=>r.engine===engine&&r.candidate===a&&r.reference===b)
    requireValue(d.metric==='number'&&d.n===n)
    checkInterval(d,rates[a][engine]-rates[b][engine])
  }
  return {results,differences}
}

// Match each held-out judgement to the untrained prediction of the same
// engine. Repeated seeds and agent mixtures are separate attempts.
export function pairedChecks(study,rows,seed){
  const task=rows[0]?.task
  requireValue(topics(study).includes(task)&&[0,42,91].includes(seed))
  const key=study==='notebooks'?'both':study==='languages'?'matched':
    task==='math'||study==='steps'?'number':['longForm','writing','dialogue'].includes(task)?'prose':'exact'
  const label={both:'bothHits',matched:'targetLanguage',number:'numeric',prose:'prose',exact:'exact'}[key]
  requireValue(rows.every(r=>r.task===task&&engines.includes(r.engine)&&[0,42,91].includes(r.seed)))
  let expected
  const counts=engines.map(engine=>{
    const own=rows.filter(r=>r.engine===engine)
    const frozen=own.filter(r=>!r.seed)
    const fits=own.filter(r=>r.seed&&(!seed||r.seed===seed))
    const ids=fits.map(r=>(r.member||'-')+'/'+r.seed).sort()
    requireValue(frozen.length===1&&fits.length>0&&new Set(ids).size===fits.length)
    expected??=ids.join(',')
    requireValue(expected===ids.join(','))
    const base=frozen[0].cases,passes={gained:0,lost:0,retained:0,missed:0}
    requireValue(base.length>0&&new Set(base.map(c=>c.id)).size===base.length)
    for(const {cases} of fits){
      requireValue(cases.length===base.length)
      for(let i=0;i<cases.length;i++){
        const a=base[i][key],b=cases[i][key]
        requireValue(base[i].id===cases[i].id&&typeof a==='boolean'&&typeof b==='boolean')
        passes[a?b?'retained':'lost':b?'gained':'missed']++
      }
    }
    return passes
  })
  return {key,label,counts}
}
