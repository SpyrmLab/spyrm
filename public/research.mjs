// SPDX-License-Identifier: MIT
import {standard,groups,passages,crew,topics,readStudy,languageCodes,pairedChecks} from './study.mjs'
import {observations,readExam,examTasks,readSamples,checkRecordedText} from './sample-check.mjs'
import {shell} from './locale-shell.mjs'
import {researchWords} from './lang/research.mjs'
import {lessonWords} from './lang/lessons.mjs'
import {versionPanel} from './retest-view.mjs'
import {readEvidence} from './retest.mjs'
import {draftWords} from './lang/draft.mjs'
const {t,$,lang}=shell({...draftWords,...lessonWords,...researchWords})
const actors=crew
const roles=['direction','prepare','rank','rate','fit','verify']
const tracks=[...standard,...groups,'longForm',...passages,...topics('steps'),...topics('languages')]
const sources={shortMath:'GSM8K',workedMath:'GSM8K',equationMath:'GSM8K',targetLanguage:'Aya',humanTargets:'Aya',idQA:'TyDi QA · ID',koQA:'TyDi QA · KO',bridgeQA:'HotpotQA · EN',compareQA:'HotpotQA · EN',longForm:'Databricks Dolly · 768',reading:'TyDi QA',brief:'MoMA',writing:'Databricks Dolly',math:'GSM8K',external:'IFEval',dialogue:'OpenAssistant',lists:'Databricks Dolly',extracted:'Databricks Dolly',formatted:'Databricks Dolly'}
const join=(...parts)=>parts.filter(Boolean).join(' · ')
const put=(id,v)=>{if($(id).textContent!==String(v))$(id).textContent=v}
const add=(parent,tag,cls,text)=>{
  const el=document.createElement(tag)
  if(cls)el.className=cls
  if(text!=null)el.textContent=text
  parent.append(el)
  return el
}
// One language change can redraw a full day of results. Reuse each
// formatter across the rows instead of constructing it per measurement.
const formats=new Map()
function format(key,value){
  const locale=document.documentElement.lang
  const id=locale+'/'+key
  if(!formats.has(id))formats.set(id,key==='date'?
    new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}):
    key==='seconds'?new Intl.NumberFormat(locale,{style:'unit',unit:'second',maximumFractionDigits:1}):
    new Intl.NumberFormat(locale,{maximumFractionDigits:key,minimumFractionDigits:key}))
  return formats.get(id).format(value)
}
const num=(n,d=0)=>format(d,n)
const time=ms=>ms?format('date',ms):''
const name=key=>key==='waiting'?t('standby'):t(key)
const line=r=>r.before+' → '+r.after+' / '+r.total
const nll=pair=>num(pair.before,4)+' → '+num(pair.after,4)
const params=new URLSearchParams(location.search)
const start=params.get('study')
if([...$('study').options].some(o=>o.value===start))$('study').value=start
const active=topics($('study').value)
let latest,chosen='',historyAgent='',timer,pollId=0,ledgerKey,report,reportError=false
let subject=active.includes(params.get('task'))?params.get('task'):active[0]
let seed=[42,91].includes(+params.get('seed'))?+params.get('seed'):0
const versions=versionPanel({$,t,put,num,add,join,remember:rememberStudy,
  initial:['field','languages','notebooks'].includes($('study').value)&&params.get('version')==='1.5.0'})
// The chart changes on every input. Limit history writes and keep the
// last choice during a burst so WebKit never drops the shareable link.
let lastWrite=-Infinity,writeTimer
function view(hash,params){
  clearTimeout(writeTimer)
  const before=location.href
  const path=location.pathname+'?'+new URLSearchParams(params)+'#'+hash
  if(path===location.pathname+location.search+location.hash)return
  const save=()=>{
    if(location.href!==before)return
    lastWrite=performance.now()
    try{history.replaceState(null,'',path)}catch{/* File previews can block history access. */}
  }
  const remaining=160-(performance.now()-lastWrite)
  if(remaining>0)writeTimer=setTimeout(save,remaining)
  else save()
}
window.addEventListener('pagehide',()=>clearTimeout(writeTimer))
function rememberStudy(){
  const study=$('study').value
  view('benchmark',{study,task:subject,...(versions.active()?{version:'1.5.0'}:{}),...(seed?{seed}:{}),...(study==='members'&&mix?{member:mix}:{})})
}
const people=actors.map(actor=>{
  const el=add($('participants'),'div')
  const who=add(el,'strong')
  const button=add(who,'button')
  button.type='button'
  button.disabled=true
  button.setAttribute('aria-controls','cycle trial-output')
  add(button,'i')
  button.append(actor)
  button.onclick=()=>{
    historyAgent=historyAgent===actor?'':actor
    chosen=''
    update()
  }
  return {el,button,role:add(el,'span'),step:add(el,'small')}
})
function describe(key){
  if(!key)return '—'
  if(key.endsWith('_standard')||key.endsWith('_strict'))return t(key.split('_').at(-1))
  const labels={rank_eight:'LoRA r8',rank_sixteen:'LoRA r16',six:'6 '+t('epochs'),eight:'8 '+t('epochs')}
  return labels[key]||t(key==='short'?'shortRun':key==='spacing'?'whitespace':key)
}
const taskName=key=>actors.includes(key)?join(key,t('member')):t(key)
const condition=topic=>['writing','dialogue'].includes(topic)?'prose':topic==='math'?'numeric':topic==='lists'?'structure':'exact'
function skills(parent,h){
  const table=add(parent,'table','skill-review')
  table.setAttribute('aria-label',t('skillBreakdown'))
  const heading=table.createTHead().insertRow()
  for(const key of ['lessonSkill','passedCases','NLL']){
    const label=add(heading,'th','',key==='NLL'?'NLL ↓':t(key))
    label.scope='col'
    if(key!=='lessonSkill')add(label,'small','',t('before')+' → '+t('after'))
    else add(label,'small','',t('pairs'))
  }
  const body=table.createTBody()
  for(const [topic,pair] of Object.entries(h.parts)){
    const row=body.insertRow()
    row.dataset.skill=topic
    const label=add(row,'th','',t(topic))
    label.scope='row'
    const count=h.counts?.[topic]
    add(label,'small','',join(count&&t('pairs')+' × '+count,t(condition(topic))))
    const cell=add(row,'td')
    add(cell,'span','',pair.before+' → ')
    add(cell,'b',pair.after<pair.before?'fewer':pair.after>pair.before?'more':'',pair.after+' / '+pair.total)
    if(pair.gained&&pair.lost)add(cell,'small','',join(t('gains')+' '+pair.gained,t('losses')+' '+pair.lost))
    const likelihood=add(row,'td')
    add(likelihood,'span','',num(pair.nll.before,4)+' → ')
    add(likelihood,'b','',num(pair.nll.after,4))
  }
}
function showTiming(content,h,individual){
  const steps=individual?[[h.task,'planning'],[h.task,'training'],[h.task,'evaluating']]:
    actors.map((a,i)=>[a,roles[i]])
  if(!individual)steps.splice(4,0,['Drift','epochs'])
  const times=h.times
  if(!Array.isArray(times)||steps.length!==times.length||!times.every(n=>Number.isSafeInteger(n)&&n>=0))return
  const total=times.reduce((n,v)=>n+v,0)
  if(!total||total>86400000)return
  const panel=add(content,'details','choices timings')
  const title=add(panel,'summary','',join(t('lessonTiming'),format('seconds',total/1000)))
  const bar=add(title,'span','clock-strip')
  bar.setAttribute('aria-hidden','true')
  const list=add(panel,'ol','clock-rows')
  let elapsed=0
  steps.forEach(([actor,label],i)=>{
    const tone='tone-'+actors.indexOf(actor),fill=(100*times[i]/total)+'%'
    add(bar,'i',tone).style.width=fill
    const li=add(list,'li',tone)
    add(li,'strong','',actor)
    add(li,'span','',t(label))
    const axis=add(li,'span','clock-axis')
    axis.setAttribute('aria-hidden','true')
    const portion=add(axis,'i')
    portion.style.marginInlineStart=100*elapsed/total+'%'
    portion.style.width=fill
    add(li,'time','mono',format('seconds',times[i]/1000)).dateTime='PT'+times[i]/1000+'S'
    elapsed+=times[i]
  })
  add(panel,'p','muted',t('measuredTime'))
}
function trial(h){
  const content=$('trial-output')
  content.replaceChildren()
  if(!h){
    add(content,'p','muted',t('noResults'))
    return
  }
  const head=add(content,'div','spread')
  add(head,'strong','',join(taskName(h.task),h.task==='reading'&&h.byLanguage?.en?'TyDi QA + HotpotQA':sources[h.task]))
  add(head,'span','decision'+(h.accepted?'':' held'),t(h.selected?'selected':h.accepted?'autoAccepted':'autoHeld'))
  const individual=actors.includes(h.task)
  const loss=individual||['writing','dialogue'].includes(h.task)
  const score=h.numeric||h,values=add(content,'div','performance')
  const display=v=>loss&&h.nll?num(h.nll[v],4):score[v]+' / '+score.total
  add(values,'span','',loss?'NLL · '+t('before'):t('before'))
  add(values,'strong','',display('before'))
  add(values,'span','','→')
  add(values,'span','',t('after'))
  add(values,'strong','new',display('after'))
  if(individual&&Object.keys(h.parts||{}).length)skills(content,h)
  const info=add(content,'div','advance')
  if(individual){
    if(h.reading){
      add(info,'span','',join(t('wideMix'),h.articleCount&&'HotpotQA × '+h.articleCount,h.notebookCount&&t('writingBriefs')+' × '+h.notebookCount,h.workshopCount&&t('workshop')+' × '+h.workshopCount))
      add(info,'span','',join(h.reading.total===4?'TyDi QA + HotpotQA':'TyDi QA',t('fromPassage'),line(h.reading)))
    }
  }else if(loss)add(info,'span','',join(t('prose'),line(h)))
  else if(h.numeric){
    add(info,'span','',t('numeric'))
    add(info,'span','',join(t('number'),line(h)))
  }else if(h.task==='lists'){
    for(const key of ['extracted','formatted'])if(h[key])add(info,'span','',join(t(key),line(h[key])))
  }else add(info,'span','',t('exact'))
  for(const [code,values] of Object.entries(h.byLanguage||{}))if(values)add(info,'span','',join(code.toUpperCase(),line(values)))
  if(h.stress)add(info,'span','',join(t('probeCases'),line(h.stress)))
  if(h.capped)add(info,'span','',join(t('capped'),h.capped.limit&&h.capped.limit+' '+t('tokens'),line(h.capped)))
  if(h.parentCycle)add(info,'span','',join(t('fromCycle')+' '+h.parentCycle,t('freshExamples')+' '+h.newExamples))
  if(h.transfer)add(info,'span','',join(t('newNames'),line(h.transfer)))
  for(const [code,value] of Object.entries(h.languages||{}))add(info,'span','',join(code.toUpperCase(),'NLL',nll(value)))
  if(!individual&&Number.isInteger(score.gained)&&Number.isInteger(score.lost)){
    add(info,'span','',t('gains')+' '+score.gained)
    add(info,'span','',t('losses')+' '+score.lost)
  }
  const meta=add(content,'div','advance')
  add(meta,'span','',individual||sources[h.task]?'Qwen2.5 0.5B':'SmolLM2 135M')
  if(individual)add(meta,'span','',t('pairs')+' '+h.trainCount)
  if(h.rank)add(meta,'span','','LoRA r'+h.rank)
  if(h.bank&&h.trainCount)add(meta,'span','',t('trainingPool')+' '+h.trainCount+' / '+h.bank)
  if(h.lr)add(meta,'span','',t('rate')+' '+h.lr)
  if(h.epochs)add(meta,'span','',t('epochs')+' '+h.epochs)
  if(!h.accepted&&h.reason)add(content,'p','muted',t(h.reason==='validation'?'validationFail':h.reason))
  add(content,'p','muted',t('relative')+(loss?' '+t('lessonCopy'):''))
  showTiming(content,h,individual)
  if(h.choices&&Object.values(h.choices).some(Boolean)){
    const panel=add(content,'details','choices')
    add(panel,'summary','',t('decisions'))
    const list=add(panel,'dl')
    actors.forEach((actor,i)=>{
      if(individual&&actor!==h.task)return
      add(list,'dt','',actor)
      add(list,'dd','',join(t(individual?'rate':roles[i]),describe(h.choices[actor])))
    })
  }
}
function update(){
  document.title='Spyrm · '+t('research')
  const s=latest?.frame
  const old=!s||latest.stale||Date.now()-latest.updated>45000
  const live=!old&&s.actor
  $('working').hidden=!s
  $('health').classList.toggle('old',old)
  $('health').classList.toggle('on',!!live)
  put('health',!latest?t('loading'):old?t('stale'):join(s.actor,name(s.phase)))
  const current=s&&s.task?taskName(s.task):''
  const detail=old?[t('recorded'),time(latest?.updated)]:[s.next&&t('autoNext')+' '+time(s.next)]
  // Age at the last observation, never a timer running on a stale feed.
  const age=live&&s.started&&latest.updated-s.started
  const elapsed=age>0&&age<=86400000?format('seconds',age/1000):null
  put('observed',s?join(s.cycle&&t('cycle')+' '+s.cycle,current,elapsed,...detail):latest?t('noFeed'):'')
  if(!s)return
  const available=new Set(s.history.map(h=>h.task))
  if(!available.has(historyAgent))historyAgent=''
  people.forEach(({el,button,role,step},i)=>{
    const actor=actors[i],recent=s.activities[actor]
    const previous=s.history.find(h=>h.task===actor)
    button.disabled=!available.has(actor)
    button.setAttribute('aria-pressed',String(historyAgent===actor))
    if(button.disabled){
      button.removeAttribute('aria-label')
      button.removeAttribute('title')
    }else{
      button.title=join(actor,t('personalHistory'))
      button.setAttribute('aria-label',button.title)
    }
    el.classList.toggle('engaged',live===actor)
    role.textContent=t(s.task===actor?'member':actors.includes(s.task)?'standby':roles[i])
    const action=recent?.decision||s.history.find(h=>h.cycle===s.cycle)?.choices?.[actor]
    step.textContent=live===actor?name(s.phase):action?describe(action):
      recent?new Date(recent.time).toLocaleTimeString(document.documentElement.lang):
      previous?t('cycle')+' '+previous.cycle:'—'
  })
  const r=s.progress
  $('progress').hidden=!(r&&live)
  if(r&&live){
    const probe=s.phase==='evaluating'?s.activities[live]?.decode:null
    put('current',join(current,r.rank&&'LoRA r'+r.rank,r.expanded&&t('wideMix'),r.notebookCount&&t('writingBriefs')+' × '+r.notebookCount,r.workshopCount&&t('workshop')+' × '+r.workshopCount))
    put('current-values',probe?
      join(t(probe.side),t('pairs')+' '+probe.row+' / '+probe.total,probe.tokens+' '+t('tokens')):
      join(r.trainCount&&(r.bank?t('trainingPool')+' '+r.trainCount+' / '+r.bank:t('pairs')+' '+r.trainCount),r.totalSteps&&t('steps')+' '+(r.step||0)+' / '+r.totalSteps))
    const meter=$('step')
    meter.hidden=!probe&&!r.totalSteps
    meter.setAttribute('aria-label',probe?t('evaluating')+' · '+t(probe.side):t('steps'))
    meter.max=probe?probe.total*2:r.totalSteps||1
    meter.value=probe?(probe.side==='after'?probe.total:0)+probe.row-1:r.step||0
  }
  const list=$('cycle')
  const rows=historyAgent?s.history.filter(h=>h.task===historyAgent):s.history
  const key=JSON.stringify([lang.value,historyAgent,rows.map(h=>[h.cycle,h.task,h.time])])
  if(key!==ledgerKey){
    list.replaceChildren(...rows.map(h=>new Option(join(t('cycle')+' '+h.cycle,actors.includes(h.task)?h.task:t(h.task),time(h.time)),String(h.cycle))))
    ledgerKey=key
  }
  if(chosen&&!rows.some(h=>String(h.cycle)===chosen))chosen=''
  const h=chosen?rows.find(h=>String(h.cycle)===chosen):rows[0]
  if(h&&list.value!==String(h.cycle))list.value=String(h.cycle)
  $('which').hidden=!h
  $('see-latest').hidden=!(historyAgent||chosen)
  put('ledger-title',historyAgent?join(historyAgent,t('personalHistory')):t('outcomes'))
  put('selected',h?join(t('cycle')+' '+h.cycle,time(h.time)):'')
  const mark=lang.value+':'+JSON.stringify(h)
  if($('trial-output').dataset.view!==mark){
    // Only the last rendered key is needed to keep text selection intact while polling.
    $('trial-output').dataset.view=mark
    trial(h)
  }
}
$('cycle').onchange=()=>{chosen=$('cycle').value;update()}
$('see-latest').onclick=()=>{
  historyAgent=chosen=''
  update()
  $('cycle').focus({preventScroll:true})
}

async function poll(){
  clearTimeout(timer)
  if(document.hidden)return
  const id=++pollId
  try{
    const res=await fetch('/api/research',{signal:AbortSignal.timeout(7000),cache:'no-store'})
    if(!res.ok)throw Error()
    const packet=await res.json()
    if(id!==pollId)return
    latest=packet
  }catch{
    if(id!==pollId)return
    latest={...latest,stale:true}
  }
  update()
  timer=setTimeout(poll,latest?.frame?.actor&&!latest.stale?2200:9000)
}
const editions=new Map()
let studyRequest=null,reloading=false
const retryStudy=$('retry-study')
const tasks=tracks.map(key=>{
  const b=add($('choose'),'button')
  b.dataset.task=key
  b.onclick=()=>{subject=key;comparison();rememberStudy()}
  return b
})
let mix=actors.includes(params.get('member'))?params.get('member'):''
for(const actor of actors)add($('mixes'),'button','',actor).dataset.mix=actor
for(const button of $('mixes').children)button.onclick=()=>{
  mix=button.dataset.mix
  comparison();rememberStudy()
}
const seedOptions=Array.from(document.querySelectorAll('[data-seed]'))
for(const b of seedOptions)b.onclick=()=>{seed=+b.dataset.seed;comparison();rememberStudy()}
// Expand on demand. The denominator counts pairs with the same prompt,
// even when a different seed trained on the same examples.
const paired=$('paired')
function paintPairs(){
  if(!paired.open||!report)return
  const which=$('study').value
  const rows=report.results.filter(r=>r.task===subject&&
    (which!=='members'||!mix||!r.seed||r.member===mix))
  const {label,counts}=pairedChecks(which,rows,seed)
  put('paired-kind',t(label))
  const table=$('paired-body')
  table.replaceChildren()
  for(const [key,name] of [['gained','gains'],['lost','losses'],['retained','retainedPair'],['missed','missedPair'],['all','attemptsPair']]){
    const row=add(table,'tr')
    row.dataset.result=key
    add(row,'th','',t(name)).scope='row'
    for(const item of counts){
      const n=key==='all'?Object.values(item).reduce((sum,v)=>sum+v,0):item[key]
      const cell=add(row,'td','',num(n))
      if(n&&['gained','lost'].includes(key))cell.className='changed'
    }
  }
}
paired.addEventListener('toggle',paintPairs)
const average=(arr,k)=>arr.reduce((n,item)=>n+item[k],0)/arr.length
const total=(arr,k)=>arr.reduce((n,item)=>n+item[k],0)
function comparison(){
  versions.show($('study').value,report,subject,seed)
  paintPairs()
  put('edition-name',$('study').selectedOptions[0]?.text||'')
  $('proof').href='/'+$('study').value+'-benchmark.json'
  $('proof').download='spyrm-'+$('study').value+'-benchmark.json'
  $('comparison').hidden=$('proof').hidden=!report
  $('bench-status').hidden=!!report
  retryStudy.hidden=!!report||!reportError&&!reloading
  retryStudy.setAttribute('aria-disabled',String(reloading))
  if(!report){
    put('bench-status',t(reportError?'dataError':'loading'))
    return
  }
  tasks.forEach((el,i)=>{
    el.hidden=!topics($('study').value).includes(tracks[i])
    el.textContent=t(tracks[i])
    el.setAttribute('aria-pressed',String(tracks[i]===subject))
  })
  for(const el of seedOptions)el.setAttribute('aria-pressed',String(+el.dataset.seed===seed))
  const mixed=$('study').value==='members'
  $('mixes').hidden=!mixed
  for(const b of $('mixes').children)b.setAttribute('aria-pressed',String(mix===b.dataset.mix))
  const rows=report.results.filter(run=>run.task===subject&&(!mixed||!mix||!run.seed||run.member===mix))
  const group=engine=>rows.filter(r=>r.engine===engine&&(seed?r.seed===seed:r.seed!==0)).map(r=>r.summary)
  const bases=['spyrm','pythia'].map(engine=>rows.find(r=>!r.seed&&r.engine===engine))
  const same=bases[0].cases.every((item,i)=>item.hash===bases[1].cases[i]?.hash)
  const groups=[[bases[0].summary],group('spyrm'),group('pythia')]
  if(!same)groups.splice(1,0,[bases[1].summary])
  const notebooks=$('study').value==='notebooks'
  const language=notebooks||$('study').value==='languages',steps=$('study').value==='steps'
  const math=steps||subject==='math'
  const lower=subject==='writing'||subject==='dialogue'||subject==='longForm'||subject==='humanTargets'
  const key=lower?'loss':language?'matched':math?'number':'exact'
  const value=g=>lower?average(g,key):total(g,key)/total(g,'count')
  const scale=lower?Math.max(.001,...groups.map(value)):1
  const labels=same?[t('baseline'),'Spyrm','Pythia']:[t('baseline')+' · Spyrm',t('baseline')+' · Pythia','Spyrm','Pythia']
  $('secondary').classList.toggle('distinct',!same)
  put('test-name',join(notebooks?'Dolly · OpenAssistant · Aya · 896':sources[subject],mixed&&(mix||t('allMixes')),steps&&t(subject)))
  put('measure',join(groups[0][0].count+' '+t('tests'),t(lower?'lower':language?'targetLanguage':'higher')))
  $('chart').replaceChildren()
  groups.forEach((g,i)=>{
    const row=add($('chart'),'div','bar-row'),v=value(g)
    row.dataset.index=same?i:Math.max(0,i-1)
    add(row,'strong','',labels[i])
    const bar=add(row,'div','bar')
    add(bar,'i').style.width=(v/scale*100)+'%'
    const outcome=add(row,'span','',lower?num(v,4):num(100*v,1)+'%')
    // Count each selected run, even when multiple seeds repeat one prompt.
    if(!lower)add(outcome,'small','attempt-count',num(total(g,key))+' / '+num(total(g,'count')))
  })
  const table=$('secondary')
  table.replaceChildren()
  function entry(label,f){
    const row=add(table,'div','measure')
    row.setAttribute('role','row')
    add(row,'span','',label||t('statistic')).setAttribute('role',label?'rowheader':'columnheader')
    groups.forEach((g,i)=>add(row,'span','',f(g,i)).setAttribute('role',label?'cell':'columnheader'))
  }
  const count=(k,n='count')=>g=>total(g,k)+' / '+total(g,n)
  entry('',(_,i)=>labels[i])
  if(subject==='dialogue')for(const code of ['en','es','fr','de'])
    entry(code.toUpperCase()+' · NLL',g=>num(average(g.map(x=>x.languages[code]),'loss'),4))
  if(language){
    if(!lower){
      entry(t('targetLanguage'),count('matched'))
      entry(t('undetected'),count('unknown'))
      entry(t('loopFlag'),count('loop'))
      if(notebooks){
        entry(t('hits'),g=>total(g,'cues')+' / '+(2*total(g,'count')))
        entry(t('bothHits'),count('both'))
      }
    }
    for(const code of languageCodes)entry(code.toUpperCase()+(lower?' · NLL':''),g=>{
      const perLanguage=g.map(x=>x.languages[code])
      return lower?num(average(perLanguage,'loss'),4):count('matched')(perLanguage)
    })
  }else if(lower)entry(t('prose'),count('prose'))
  else entry(t(math?'numeric':'exact'),count(key))
  if(passages.includes(subject))entry(t('quotedSpan'),count('quoted'))
  if(math)entry(t('number'),count('exact'))
  if(subject==='external')entry(t('controls'),count('checks','constraints'))
  if(subject==='brief')entry('2 / 2 · MoMA',count('pairs','works'))
  const decoder=$('decode')
  const showCommon=report.common&&['writing','dialogue'].includes(subject)
  decoder.hidden=!showCommon
  const details=$('decoder-table')
  details.replaceChildren()
  if(showCommon)put('decoder-device','MLX · '+report.common[0].results[0].meta.device.toUpperCase())
  if(showCommon)for(const run of report.common){
    const matches=run.results.filter(r=>r.meta.task===subject)
    const row=add(details,'tr')
    add(row,'th','',String(matches[0].meta.limit)).scope='row'
    for(const engine of ['base','spyrm','pythia']){
      const g=matches.filter(({meta:m})=>m.engine===engine&&(!seed||engine==='base'||m.seed===seed))
      add(row,'td','',count('completePass')(g))
    }
  }
  const interval=!seed&&(!mixed||!mix)&&report.differences?.find(d=>d.task===subject&&d.metric===(lower?'nll':key))
  $('gap').hidden=!interval
  if(interval){
    const format=v=>num(v*(lower?1:100),lower?4:1)
    put('gap-size',format(interval.delta)+' '+(lower?'NLL':t('points')))
    put('interval',t('interval')+'  ['+format(interval.low)+' – '+format(interval.high)+']')
  }
  const note=passages.includes(subject)?(subject==='koQA'||subject==='idQA'?'spanNote':'articlesNote'):subject+'Note'
  put('scope',t(lower?'lossNote':language?'recognitionNote':steps?'mathNote':note))
  put('sample-note',t(notebooks?'notebooksNote':language?'languagesNote':steps?'stepsNote':mixed?'mixNote':subject==='dialogue'?'sampleNote':'smallSample'))
}

async function scores(retry=false){
  if(retry&&!reportError)return
  reloading=retry
  // A quick switch can supersede a large report even when the next one is cached.
  studyRequest?.abort()
  studyRequest=null
  const which=$('study').value
  if(!topics(which).includes(subject))subject=topics(which)[0]
  report=editions.get(which)
  reportError=false
  comparison()
  if(report)return
  const request=studyRequest=new AbortController()
  const timer=setTimeout(()=>request.abort(),15000)
  try{
    const res=await fetch('/'+which+'-benchmark.json',{cache:retry?'reload':'default',signal:request.signal})
    if(!res.ok)throw Error()
    const data=['field','languages','notebooks'].includes(which)?await readEvidence(which,await res.text()):await res.json()
    if(request!==studyRequest)return
    report=readStudy(data,which)
    editions.set(which,report)
  }catch{if(request===studyRequest)reportError=true}
  finally{clearTimeout(timer)}
  if(request!==studyRequest)return
  studyRequest=null
  const restore=report&&document.activeElement===retryStudy
  reloading=false
  comparison()
  if(restore)tasks[tracks.indexOf(subject)].focus()
}
retryStudy.onclick=()=>{
  retryStudy.focus({preventScroll:true})
  scores(true)
}
$('study').onchange=()=>{scores();rememberStudy()}
// The local experiment can differ from today's live session. It has
// its own source and never requests a lab prompt, run ID or private file.
let recorded,exam,person=Math.max(0,actors.indexOf(params.get('agent')))
const sampleButtons=actors.map((actor,index)=>{
  const b=add($('by-agent'),'button','',actor)
  b.setAttribute('aria-controls','answers agent-exam')
  b.onclick=()=>{
    if(person===index)return
    person=index
    view('samples',{agent:actor})
    $('coach-sample').open=false
    showSample()
  }
  return b
})
// Both full recordings remain in the document. Collapse long pairs
// together to make the checks and the next example easy to reach.
const expanded=new Set(),readAll=$('read-all'),pair=$('answers')
function sampleLength(){
  const show=expanded.has(person)
  pair.classList.toggle('excerpts',!show)
  readAll.setAttribute('aria-expanded',String(show))
  readAll.querySelector('span').textContent=t(show?'readLess':'readAll')
  let more=show
  for(const paragraph of pair.querySelectorAll('p[dir]')){
    const extra=!show&&paragraph.scrollHeight>paragraph.clientHeight+1
    paragraph.classList.toggle('longer',extra)
    more||=extra
  }
  readAll.hidden=!more
}
readAll.onclick=()=>{
  if(expanded.has(person))expanded.delete(person)
  else expanded.add(person)
  sampleLength()
}
if(typeof ResizeObserver!=='undefined'){
  const observer=new ResizeObserver(sampleLength)
  for(const paragraph of pair.querySelectorAll('p[dir]'))observer.observe(paragraph)
}else window.addEventListener('resize',sampleLength)
let measure='passed'
const switches=[...$('exam-switch').querySelectorAll('button')]
for(const control of switches)control.onclick=()=>{
  measure=control.dataset.measure
  drawExam()
}
$('agent-exam').ontoggle=drawExam
function drawExam(){
  if(!exam)return
  const candidate=exam.runs[person+1]
  const {name,cycle}=candidate
  const fold=$('agent-exam')
  fold.hidden=false
  put('exam-summary',join(name,num(exam.inputs)+' '+t('tests')))
  if(!fold.open)return
  const changes=measure==='changed'
  const title=t(switches.find(b=>b.dataset.measure===measure).dataset.text)
  for(const b of switches)b.setAttribute('aria-pressed',String(b.dataset.measure===measure))
  put('exam-cycle',join(name,t('cycle')+' '+cycle))
  put('exam-note',changes?t('examPairs'):measure==='capped'?t('examCap'):t('mathNote')+' '+t('examEnding'))
  const table=document.createElement('table')
  table.className='skill-review'
  table.setAttribute('aria-label',join(name,title))
  table.setAttribute('aria-describedby','exam-note')
  const header=table.createTHead().insertRow()
  const labels=changes?[t('gains'),t('losses')]:[t('baseline'),name]
  for(const label of [title,...labels])add(header,'th','',label).scope='col'
  const body=table.createTBody()
  const order=[candidate.focus,...Object.keys(examTasks).filter(k=>k!==candidate.focus)]
  for(const key of order){
    const result=candidate.scores[key],base=exam.runs[0].scores[key]
    const row=body.insertRow()
    const label=add(row,'th','',t(key))
    label.scope='row'
    const rule=key==='brief'?'orderedFields':key==='external'?'examAll':condition(key)
    const dataset=key==='reading'?'TyDi QA + HotpotQA':sources[key]
    add(label,'small','',join(dataset,t(rule)))
    const pair=changes?[result.gained,result.lost]:[base[measure],result[measure]]
    for(const [i,value] of pair.entries()){
      const cell=row.insertCell()
      const better=changes?i===0:measure==='capped'?value<pair[0]:value>pair[0]
      const different=changes?value>0:value!==pair[0]
      const count=add(cell,'b',different?(better?'more':'fewer'):'',num(value))
      if(!changes)count.append(' / '+num(result.count))
      const bar=add(cell,'progress')
      bar.max=result.count
      bar.value=value
      bar.setAttribute('aria-hidden','true')
      if(measure==='passed'&&['brief','math'].includes(key)){
        const label=key==='brief'?t('identicalText'):t('strict')
        const exact=add(cell,'small','strict-count')
        add(exact,'span','',label)
        exact.append(' '+num((i?result:base).strict))
      }
    }
  }
  $('exam-table').replaceChildren(table)
}
function showSample(relabel=false){
  if(!recorded)return
  const r=recorded.rows[person],out=r.answers
  sampleButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===person)))
  put('sample-task',t(r.task))
  put('sample-id',join(t('cycle')+' '+r.cycle,recorded.model))
  put('sample-agent',r.name+' · LoRA')
  put('sample-request',r.prompt)
  $('sample-request').lang=r.lang
  const hint=$('sample-hint')
  hint.hidden=!['Zip','Kip'].includes(r.name)
  hint.querySelector('a').hidden=r.name!=='Kip'
  hint.querySelector('span').textContent=r.name==='Kip'?t('moonFact'):r.name==='Zip'?'6 × 12 − 18 − 9 = 45':''
  const containers=[...$('answers').children,$('coach-sample')]
  for(const [i,{tokens,clipped,text}] of out.entries()){
    const el=containers[i],p=el.querySelector('p[dir]')
    el.querySelector('.mono').textContent=join(num(tokens)+' '+t('tokens'),clipped&&t('truncated'))
    p.textContent=text
    const details=el.querySelector('.observations')
    details.replaceChildren()
    for(const {name,value,ok} of observations(r.name,text)){
      const mark=add(details,'li',ok?'met':'miss')
      const sign=add(mark,'b','',ok?'✓':'×')
      sign.setAttribute('aria-hidden','true')
      const label=t(name)+(value?' · '+value:'')
      add(mark,'span','',label)
      mark.setAttribute('aria-label',join(label,t(ok?'matchedDetail':'missedDetail')))
    }
    p.lang=/^(?:¡|¿|Estimada |Estimado )/u.test(text)?'es':r.lang
  }
  put('sample-state',join(t(r.selected?'acceptedSample':'trialOnly'),out[0].text===out[1].text&&t('sameAnswer')))
  drawExam()
  $('samples').hidden=false
  // Translated controls do not change the recorded passages. Let the
  // ResizeObserver handle changes in wrapping after layout.
  if(relabel&&typeof ResizeObserver!=='undefined')
    readAll.querySelector('span').textContent=t(expanded.has(person)?'readLess':'readAll')
  else sampleLength()
}
const retrySamples=$('retry-samples')
let samplePending=false,sampleFailure=false
function recordingStatus(){
  $('sample-notice').hidden=!sampleFailure
  $('save-samples').hidden=$('sample-content').hidden=sampleFailure
  if(sampleFailure){
    $('samples').hidden=false
    retrySamples.setAttribute('aria-disabled',String(samplePending))
    put('sample-error',t(samplePending?'loading':'dataError'))
  }
}
async function loadSamples(){
  if(recorded||samplePending)return
  samplePending=true
  recordingStatus()
  try{
    const r=await fetch('/samples.json',{cache:sampleFailure?'reload':'default',signal:AbortSignal.timeout(12000)})
    if(!r.ok)throw Error('Samples unavailable.')
    const data=readSamples(await r.json())
    await checkRecordedText(data.rows.flatMap(r=>r.answers))
    const restore=document.activeElement===retrySamples
    recorded=data
    sampleFailure=false
    recordingStatus()
    if(data.exam){
      try{exam=readExam(data)}catch{/* An incomplete exam cannot invalidate the six recordings. */}
    }
    showSample()
    if(restore)sampleButtons[person].focus()
  }catch{
    recorded=exam=undefined
    sampleFailure=true
  }finally{
    samplePending=false
    recordingStatus()
  }
}
retrySamples.onclick=()=>{
  retrySamples.focus({preventScroll:true})
  loadSamples()
}
function reconnect(){
  if(document.hidden)return
  if(reportError)scores(true)
  if(sampleFailure)loadSamples()
  if(latest?.stale)poll()
}
window.addEventListener('online',reconnect)
window.addEventListener('spyrm-language',()=>{update();comparison();recordingStatus();showSample(true)})
window.addEventListener('pagehide',()=>{clearTimeout(timer);pollId++})
window.addEventListener('pageshow',e=>{if(e.persisted)poll()})
document.addEventListener('visibilitychange',()=>{pollId++;poll()})
update()
const feed=poll()
comparison()
const tests=scores(),samples=loadSamples()
// Fragments can target content which is still hidden while the feed and
// recordings arrive. Re-align once, unless the reader moved independently.
const section=location.hash.slice(1)
if(['benchmark','samples'].includes(section)){
  const pending=new AbortController()
  const cancel=()=>pending.abort()
  for(const event of ['wheel','touchstart','pointerdown','keydown'])
    addEventListener(event,cancel,{passive:true,signal:pending.signal})
  Promise.allSettled([feed,samples,document.fonts.ready,section==='benchmark'?tests:null]).then(()=>{
    if(!pending.signal.aborted&&location.hash==='#'+section&&!$(section).hidden)
      $(section).scrollIntoView({block:'start',behavior:'instant'})
    cancel()
  })
}
