// SPDX-License-Identifier: MIT
// Only compare diagnostics available from the native output of both decoders.
// A new penalty is a second reading of the same checkpoint.
const pins={
  notebooks:{source:'987bf1412c27acad8414d075d3434f700bf923f14ddd20866ef80c02232fa725',
    train:'061b6df117db518cc13d207a1ae16b2e80ff376082d75ca0637a35cc6faaa72c',
    validation:'3d983164240782bc2c88be571518985278280c76e32ca2b86167092b8e13b030',
    chat:'dac93c5661f9f3586cd1117c95cd534fd93955a3d88cd89380c38bb97dc4ad21',
    study:'writing',task:'writing-notes',n:24,steps:36,rate:.00002,window:768,limit:896,
    protocol:'0c53ef581b89711f4f7b483f6becf4fbcd143e344cba8d238aa98aa635907516',
    tokens:'982fb4af7e0459dd45689674cad5341587ea2abb6356f2224c7a8c37ac6562eb'},
  languages:{source:'9676a8d7be21d1823ad31220dc282ae752222827e41943f684ad6df85d3b57ec',
    train:'180ba2d81bdc53958e44a16e6204e9f2b76c75862d70bb4a587981b391e2d807',
    validation:'ae47ae4ee1319b8866cd9a5b19a743ec42592a8dd887b43b5da225d5b35c2d41',
    chat:'2a4856af28c1a8e7b49eb09710eae81616e23b8d2cf6578ce11f361bb71fa781',
    study:'languages',task:'aya-dialogue',n:108,steps:108,rate:.00004,window:352,limit:256,
    protocol:'ca040ef98520a5757e083c25cf76b07f38310a867c22bfc31ca16deb89557933',
    tokens:'ab0566a12c731b634b9b811d959e906565f176ee880441fdeb1ee93ac96f4ba5'}
}
const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
const need=ok=>{if(!ok)throw Error('Incomplete language replay.')}
const seeds=[0,42,91]
export function inspectArm(key,cases,reference){
  const {n,limit}=pins[key]
  need(cases.length===reference.length&&cases.length===n)
  for(const [i,row] of cases.entries()){
    need(row.id===reference[i].id&&row.lang===reference[i].lang&&hash(row.hash))
    need(['passed','matched','unknown','loop'].every(k=>typeof row[k]==='boolean'))
    need(!(row.unknown&&row.matched)&&Number.isInteger(row.generated)&&row.generated>=0&&row.generated<=limit)
    if(key==='languages')need(row.passed===row.matched)
  }
}
function interval(measured,a,b){
  let wins=0,losses=0
  for(const seed of [1,2])for(const [i,r] of a[seed].cases.entries()){
    const other=b[seed].cases[i].passed
    if(r.passed&&!other)wins++
    if(!r.passed&&other)losses++
  }
  const n=a[0].cases.length*2
  need(measured.n===n&&measured.clusters===n/2&&measured.wins===wins&&measured.losses===losses)
  need(measured.delta===(wins-losses)/n&&measured.low<=measured.high&&
    [measured.low,measured.high].every(x=>Number.isFinite(x)&&Math.abs(x)<=1))
}
export function readCourseRetest(key,data,original,referenceHash){
  need(Object.hasOwn(pins,key))
  const shape=pins[key],{training,results,inputs,base,gaps}=data
  need(data.format===1&&data.study===shape.study&&data.protocol===shape.protocol&&hash(data.plan))
  need(data.version==='1.5.0'&&data.commit==='ff593a045a01fc65825b304f70214a842672d15d'&&hash(data.binary))
  need(data.reference===referenceHash&&hash(referenceHash)&&data.temperature===0&&training.length===2&&results.length===6)
  const recipe=r=>['rate','limit','window'].every(k=>r[k]===shape[k])&&r.batch===2&&r.epochs===1
  need(recipe(data.settings)&&inputs['tokens.json']===shape.tokens&&Object.values(inputs).every(hash))
  need(data.source===shape.source&&['train','validation','chat'].every(k=>inputs[k+'.jsonl']===shape[k]))
  const prior=engine=>seeds.map(seed=>{
    const r=original.results.find(v=>v.engine===engine&&v.task==='targetLanguage'&&v.seed===seed)
    need(r.cases.length===shape.n)
    return {seed,cases:r.cases.map(c=>({...c,passed:key==='notebooks'?c.both:c.matched}))}
  })
  const spyrm=prior('spyrm'),old=prior('pythia')
  need(base===original.results.find(r=>!r.seed).checkpoint)
  const weights=[base]
  for(const seed of seeds.slice(1)){
    const fit=training.find(f=>f.meta.seed===seed)
    need(fit&&hash(fit.adapter)&&!weights.includes(fit.adapter))
    const m=fit.meta
    need(m.engine==='pythia'&&m.base===base&&m.task===shape.task&&recipe(m.recipe)&&
      m.steps===shape.steps&&fit.selectedStep===shape.steps&&m.lessons===data.source&&hash(m.lessons)&&
      m.train===inputs['train.jsonl']&&m.validation===inputs['validation.jsonl']&&
      [fit.initial,fit.validation].every(n=>Number.isFinite(n)&&n>0))
    weights.push(fit.adapter)
  }
  const current=repeat=>seeds.map((seed,i)=>{
    const run=results.find(r=>r.seed===seed&&r.repeat===repeat)
    need(run&&run.checkpoint===weights[i]&&hash(run.raw))
    inspectArm(key,run.cases,spyrm[0].cases)
    return run
  })
  const groups=[spyrm,old,current('1'),current('1.1')]
  interval(gaps['1'],spyrm,groups[2])
  interval(gaps['1.1'],spyrm,groups[3])
  const count=rows=>{
    const records=rows.flatMap(r=>r.cases)
    const hits=metric=>records.filter(c=>c[metric]).length
    return {n:records.length,ok:hits('passed'),match:hits('matched'),loop:hits('loop'),unknown:hits('unknown')}
  }
  return (topic,seed)=>{
    need(['targetLanguage','humanTargets'].includes(topic)&&seeds.includes(seed))
    const rows=groups.map(([before,...fits],i)=>({
      engine:['Spyrm','1.3.1','1.5.0','1.5.0'][i],repeat:i===3?'1.1':'1.0',
      base:count([before]),...count(seed?fits.filter(r=>r.seed===seed):fits)
    }))
    return {rows,gap:seed?null:gaps['1']}
  }
}
