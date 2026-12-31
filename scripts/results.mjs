// SPDX-License-Identifier: MIT
// Read only the recorded public evidence. No downloads, model or lab needed.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {studies,readStudy} from '../public/study.mjs'
import {readExam} from '../public/sample-check.mjs'
import {verifyRecordings} from './samples.mjs'

const title={field:'Field',transfer:'Transfer',lists:'Lists',passages:'Passages',members:'First training mixtures',
  steps:'Worked solutions',languages:'Nine languages',notebooks:'Longer writing'}
const label={brief:'Catalog briefs',external:'Multiple instructions',writing:'Writing',dialogue:'Dialogue',
  math:'Word problems',extracted:'List contents',formatted:'List format',idQA:'Indonesian',koQA:'Korean',
  bridgeQA:'Two articles',compareQA:'Compare facts',longForm:'Long-form writing',
  shortMath:'Short practice',workedMath:'Explanations',equationMath:'Equations',targetLanguage:'Output',humanTargets:'Reference'}
function name(task,metric){
  if(metric==='number')return label[task]+' · final number'
  if(metric==='nll')return label[task]+' · loss ↓'
  if(metric==='matched')return 'Detected language matches'
  if(metric==='prose')return label[task]+' · prose checks'
  if(['math','shortMath','workedMath','equationMath'].includes(task))return label[task]+' · strict'
  return label[task]
}
const engines=['spyrm','pythia']
const sum=(rows,key)=>rows.reduce((s,r)=>s+r.summary[key],0)
export function table(key,data){
  const {results,differences}=readStudy(data,key)
  return differences.map(({task,metric,n,delta,low,high})=>{
    const loss=metric==='nll',ratio=loss?1:100
    const totals=trained=>Object.fromEntries(engines.map(engine=>{
      const rows=results.filter(r=>r.task===task&&r.engine===engine&&Boolean(r.seed)===trained)
      assert.equal(rows.length,trained?(key==='members'?12:2):1)
      const score=loss?(sum(rows,'loss')/rows.length).toFixed(5):sum(rows,metric)+'/'+sum(rows,'count')
      return [engine,score]
    }))
    const description=name(task,metric)
    assert(label[task]&&description&&Number.isInteger(n))
    return {task,metric,description,units:n,direction:loss?'lower':'higher',
      frozen:totals(false),...totals(true),delta:delta*ratio,low:low*ratio,high:high*ratio}
  })
}
const read=file=>JSON.parse(readFileSync(new URL('../public/'+file+'.json',import.meta.url)))
export function overview(){
  const groups=Object.fromEntries(studies.map(k=>[k,table(k,read(k+'-benchmark'))]))
  const samples=read('samples')
  assert.equal(verifyRecordings(samples),4144)
  const exam=readExam(samples)
  const models=exam.runs.map(({name,cycle,selected,scores})=>({
    name,cycle:cycle??null,status:!cycle?'Frozen':selected?'Selected':'Trial',
    scores:Object.fromEntries(Object.entries(scores).map(([k,s])=>[k,s.passed+'/'+s.count]))
  }))
  return {groups,models}
}
const signed=(value,precision)=>{
  const rounded=Number(value.toFixed(precision))
  return (rounded>0?'+':'')+rounded.toFixed(precision)
}
export function markdown({groups,models}){
  const rows=[
    '# Spyrm and Pythia on the same questions','',
    'Both engines started from Qwen2.5-0.5B-Instruct. This comparison uses the original Pythia 1.3.1 CPU program, the native Spyrm CPU path and seeds 42 and 91. No instructor, answer repair or private lab inputs were used. See the [method and data sources](field-benchmark.md).','',
    'Run `npm run --silent results` to rebuild these tables offline. The command validates saved evidence and reads scores without running inference. Use `npm run compare -- field` after setup to repeat the Field experiment.','',
    '## Checkpoints from the lab','',
    'Each row answers the same 592 questions without help. **Selected** means the agent kept the adapter after a local review. **Trial** shows its latest attempt when no adapter passed. These scores do not choose checkpoints. The rows below are separate from the engine comparison.','',
    '| Model | Cycle | Status | Catalog | Instructions | Last number | Extracted lists | Reading | Writing | Dialogue |',
    '| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
  ]
  for(const m of models)rows.push('| '+[m.name,m.cycle??'–',m.status,...['brief','external','math','lists','reading','writing','dialogue'].map(k=>m.scores[k])].join(' | ')+' |')
  rows.push('','Catalog accepts equivalent structured fields. Each instruction prompt must pass every implemented check. A correct final number does not establish correct reasoning. **Writing and dialogue** measure length, repetition and stray control text. [Read actual answers blind](reading-room.md) to judge the writing.','',
    '## Native CPU comparison','',
    'The frozen column gives one result per engine, shown once when equal. For different baselines the order is Spyrm then Pythia. Trained columns pool both seeds, plus all six mixtures in the study of the first training mixtures. Repeats share the same questions. **Units** counts the groups used in the paired resampling such as an artwork or a question.','',
    'Differences use Spyrm minus Pythia with paired 95% intervals. Positive percentage points favor Spyrm on counts. For **loss ↓**, values are mean reference loss per token across runs, and negative differences favor Spyrm. An interval crossing zero leaves the direction uncertain. Language matching is a detector result. None of these measures alone ranks overall writing quality. Do not sum rows across tasks.')
  for(const [key,metrics] of Object.entries(groups)){
    rows.push('','### ['+title[key]+'](../public/'+key+'-benchmark.json)','',
      '| Check | Units | Frozen | Spyrm | Pythia | Difference [95% interval] |',
      '| --- | ---: | ---: | ---: | ---: | ---: |')
    for(const row of metrics){
      const loss=row.direction==='lower',a=row.frozen
      const base=a.spyrm===a.pythia?a.spyrm:a.spyrm+' · '+a.pythia
      const [gap,low,high]=[row.delta,row.low,row.high].map(n=>signed(n,loss?5:2))
      const difference=gap+' ['+low+', '+high+']'+(loss?'':' pp')
      rows.push('| '+[row.description,row.units,base,row.spyrm,row.pythia,difference].join(' | ')+' |')
    }
  }
  rows.push('','The worked-solutions study reuses four trained Transfer checkpoints as a control. It has its own test questions. The strict math check also requires exactly one final answer in the specified format. The study of the first training mixtures reuses the Indonesian and Korean questions from Passages. See [the full procedure](field-benchmark.md) for overlap and uncertainty.','')
  return rows.join('\n')
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2)
  if(args.length===1&&['--help','-h'].includes(args[0]))console.log('Usage: npm run --silent results [-- --json]')
  else if(args.length>1||args.length===1&&args[0]!=='--json'){
    console.error('Usage: npm run --silent results [-- --json]')
    process.exitCode=2
  }else{
    const results=overview()
    process.stdout.write(args[0]?JSON.stringify(results,null,2)+'\n':markdown(results))
  }
}
