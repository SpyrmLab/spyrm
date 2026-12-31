// SPDX-License-Identifier: MIT
import {draftConflict} from './rule-feedback.mjs'
import {checkNotation,displayEquation} from './notation.mjs'
import {shell} from './locale-shell.mjs'
import {canRestart,letterGoal,letterUses} from './repetition.mjs'
import {chooseCheck,offerChoices,selectedChecks} from './check-selection.mjs'
import {reviewPromises} from './promises.mjs'
import {draftTokens,paintDraft,checkTotals,sourceRecord} from './draft-view.mjs'
import {markChanges,markLiteral,pairsFor} from './draft-diff.mjs'
import {copyEditor} from './edit-view.mjs'
import {pairWords} from './lang/pair.mjs'
import {draftWords} from './lang/draft.mjs'
import {draftTarget,waitForDraft} from './draft-turn.mjs'
import {icon} from './icons.mjs'
import {separate,secondRequest,compareIndependent,compareSteps} from './independent.mjs'

const {t,$}=shell({...draftWords,pairTitle:pairWords.pairTitle})
const modes=$('mode'),prompt=$('prompt'),limit=$('limit'),panel=$('result')
const buttons=Array.from(document.querySelectorAll('[data-task]'))
const tasks=buttons.map(b=>b.dataset.task)
const presentation=['heading','postscript','blanks','highlights','quoted']
const names=[...presentation,'termMode','passage','answer-language','style','prompt','min','max','must','avoid','bullets','paragraphs','start','end','place','at','keys','from','numbers','term','uses','letterCase','noComma','limit','repair','guided','json']
// Status is read aloud. Avoid announcing unchanged text on a poll or input.
const ftext=(id,s)=>{
  const node=$(id),text=String(s??'')
  if(node.textContent!==text)node.textContent=text
}
const status=(id,message)=>{
  if($(id).hidden!==!message)$(id).hidden=!message
  ftext(id,message)
}
const page=key=>({'answer-language':'auto',style:'auto',mode:'echo',limit:key==='reading'?'128':['brief','lists'].includes(key)?'512':'1024',result:null,show:'first',open:false,state:'',partial:'',error:''})
const sheets=Object.fromEntries(tasks.map(task=>[task,page(task)]))
let task=location.hash.slice(1)
if(!tasks.includes(task))task=tasks[0]
let requested=new URLSearchParams(location.search).get('agent')
let info,online,controller,timer,revision=0,copyTimer,planning=false,waiting=false
const sheet=()=>sheets[task]
const studio='Echo · Qwen3.5 4B',small='Qwen2.5 0.5B'
function modelName(mode,cycle){
  if(mode?.startsWith('agent:'))return mode.slice(6)+' · 0.5B #'+cycle
  if(mode==='personal')return t('personal')+' · '+new Date(cycle).toLocaleString(document.documentElement.lang,{dateStyle:'short',timeStyle:'short'})
  return mode==='echo'?studio:t(mode==='base'?'baseline':mode)+(cycle?' #'+cycle:'')+' · '+small
}
function setIssue(key){
  sheet().error=key
  status('issue',key?t(key):'')
}
let shownProblem='',marked=[]
function openField(id){
  const target=$(id)
  for(const name of ['options','precision','formatRules'])if($(name).contains(target))$(name).open=true
  target.focus()
}
function explain(problem){
  const message=problem?t(problem.key):''
  const fields=problem?.fields||[]
  const state=JSON.stringify([document.documentElement.lang,message,fields])
  if(state===shownProblem)return
  shownProblem=state
  for(const name of marked){
    $(name).removeAttribute('aria-invalid')
    $(name).removeAttribute('aria-describedby')
  }
  marked=fields
  $('rule-note').hidden=!problem
  ftext('rule-message',message)
  $('rule-fields').replaceChildren(...fields.map(name=>{
    $(name).setAttribute('aria-invalid','true')
    $(name).setAttribute('aria-describedby','rule-message')
    const button=document.createElement('button')
    button.type='button'
    button.dataset.field=name
    button.textContent=t(name==='from'?'sourceFields':name)
    button.onclick=()=>openField(name)
    return button
  }))
}
function controls(){
  $('training-pair').hidden=!(online&&info?.pairs)
  const s=sheet()
  if(!controller){
    const available=[]
    if(info?.teacher)available.push('echo')
    const models=info?.tasks[task]
    if(info?.model&&models?.pack){
      if(models?.personal)available.push('personal')
      if(models?.selected)available.push('selected')
      if(models?.trial&&models.trial!==models.selected)available.push('trial')
      for(const mode of Object.keys(info.agents||{}))if(models[mode])available.push(mode)
      available.push('base')
    }
    const active=available.includes(s.mode)?s.mode:available[0]
    const options=available.map(k=>[k,modelName(k,models?.[k])])
    if(options.length!==modes.length||options.some(([k,name],i)=>modes.options[i]?.value!==k||modes.options[i]?.text!==name))
      modes.replaceChildren(...options.map(([k,name])=>new Option(name,k)))
    if(active)modes.value=s.mode=active
    ftext('model-name',modes.selectedOptions[0]?.text||t(online===false?'failed':info?'missing':'loading'))
  }
  const member=info?.agents?.[s.mode]
  const reason=online===false?'failed':!info?'loading':!modes.value?'missing':info.busy?'busy':s.mode==='trial'||member&&!member.selected?'preview':''
  const detail=member&&online&&!info.busy?[t('member'),t(member.focus),reason?t(reason):t('selected')].join(' · '):reason?t(reason):''
  status('notice-draft',waiting?t('pendingDraft'):controller?'':detail)
  $('notice-draft').classList.toggle('pending',waiting)
  const reading=task==='reading'
  $('passage-wrap').hidden=!reading
  $('passage').required=reading
  $('prompt-title').querySelector('label').textContent=t(reading?'reading':'prompt')
  prompt.placeholder=t(reading?'questionInput':'placeholder')
  prompt.maxLength=reading?500:3000
  prompt.rows=reading?2:6
  $('compose').classList.toggle('reading',reading)
  document.querySelector('.language-choice').hidden=reading
  $('options').hidden=reading
  ftext('passage-length',$('passage').value.length+' / 2200')
  $('auto-edit').hidden=!info?.teacher||reading
  $('controls').disabled=limit.disabled=!!controller
  modes.disabled=!!controller||!modes.length
  $('style-wrap').hidden=task!=='writing'
  $('clear').disabled=!prompt.value&&(!reading||!$('passage').value)
  $('example').disabled=!info
  const incomplete=!!controller||!prompt.value.trim()||reading&&!$('passage').value.trim()||!online||!modes.value
  const canWait=!!(online&&info?.busy&&draftTarget(info,task,modes.value)!=null)
  $('wait-draft').hidden=!!controller||!canWait
  $('wait-draft').disabled=incomplete||!canWait
  $('create').disabled=incomplete||!!info?.busy
  $('create').hidden=!!controller||canWait
  $('stop').hidden=!controller
  $('stop').disabled=!!controller?.signal.aborted
  for(const b of buttons){
    b.disabled=!!controller
    b.setAttribute('aria-pressed',b.dataset.task===task)
  }
  ftext('amount',limit.value)
  ftext('length',prompt.value.length+' / '+prompt.maxLength)
  for(const id of ['bullets','paragraphs','start','end','place','at','term','uses','letterCase','noComma','termMode',...presentation])$(id).disabled=$('json').checked
  for(const id of ['paragraphs','bullets'])$(id).closest('label').hidden=$('json').checked
  $('boundaries').hidden=$('placement').hidden=$('formatRules').hidden=$('precision').hidden=$('json').checked
  $('term').required=!!$('uses').value
  $('uses').required=!!$('term').value.trim()
  $('at').required=!!$('place').value.trim()
  $('place').required=!!$('at').value
  $('at').max=$('paragraphs').value||'32'
  $('key-row').hidden=$('source-row').hidden=$('numbers-row').hidden=!$('json').checked
  const total=['min','max','must','avoid'].filter(k=>$(k).value.trim()).length+
    ($('json').checked?1+Number(!!$('keys').value.trim())+Number(!!$('from').value.trim())+Number(!!$('numbers').value.trim()):Number($('noComma').checked)+['bullets','paragraphs','start','end','place','letterCase','term'].filter(k=>$(k).value.trim()).length)
  const marks=$('json').checked?0:presentation.filter(k=>$(k).type==='checkbox'?$(k).checked:$(k).value).length
  const partial=reading||$('json').checked?0:Number(!$('term').value.trim()&&!!$('uses').value)+Number(!$('place').value.trim()&&!!$('at').value)
  const size=marks+total+partial
  explain(reading||controller?null:draftConflict(rules()))
  ftext('rule-count',size?'· '+size:'')
  $('suggest').hidden=reading||!info?.teacher||!!size||s.offers!=null||!prompt.value.trim()
  $('suggest').disabled=!!controller||!online||!!info?.busy
  $('source-check').hidden=!reading||!info?.readerCheck
  $('source-check').disabled=$('create').disabled
  if(reading&&s.assessment&&(s.assessment.question!==prompt.value||s.assessment.passage!==$('passage').value))s.assessment=null
  const progress=planning==='source'
  const assessment=progress?'checkingSource':s.assessment?.flagged?'flaggedSource':s.assessment?'noSourceWarning':null
  status('source-assessment',reading&&assessment?'0.5B · '+t(assessment):'')
  $('source-assessment').classList.toggle('flag',assessment==='flaggedSource')
  const prose=task==='writing'
  const supported=modes.value==='echo'&&(prose||task==='math')
  const guided=$('guided')
  const paragraphs=Number($('paragraphs').value)
  const incompatible=$('repair').checked||(prose?
    $('json').checked||$('bullets').value||$('heading').value||$('postscript').value||
    paragraphs===1||paragraphs>6||Number($('at').value)>6:size)
  $('guided-option').hidden=!supported
  guided.disabled=!supported||!!incompatible
  if(guided.disabled)guided.checked=false
  ftext('guided-label',t(prose?'sectionMode':'formulaMode'))
  ftext('guided-hint',t(incompatible?'guidedConflict':prose?'sectionGuide':'formulaGuide'))
  $('clear-rules').hidden=!size
  panel.setAttribute('aria-busy',String(!!controller&&!planning&&!waiting))
  continuation()
}
function continuation(){
  const s=sheet(),r=s.result,d=r?.[s.show],b=r?.brief
  const possible=!!b&&d?.guidance!=='noFormula'&&!!d?.clipped&&!d.sourceBound&&d.text.length<=32000
  const repeated=!!d&&canRestart(task,b?.rules,d.text)
  const retry=repeated&&s.show!=='coach'
  const canReview=!!(info?.teacher&&b&&d?.text&&!r.coach&&d.text.length<=32000&&
    (retry||r.mode!=='echo'&&s.show==='first'))
  $('repetition').hidden=!repeated
  const changed=(possible||canReview)&&(prompt.value!==b.prompt||task==='reading'&&$('passage').value!==b.passage||JSON.stringify(rules())!==JSON.stringify(b.rules)||
    $('style').value!==b.style||$('answer-language').value!==b.outputLanguage||modes.value!==b.mode||r.cycle&&info?.tasks?.[task]?.[r.mode]!==r.cycle)
  $('compare').hidden=!!controller||!globalThis.HTMLDialogElement||!pairsFor(r).length
  $('review-draft').hidden=!canReview
  $('review-draft').querySelector('span').textContent=t(retry?'newDraft':separate(task)?'askFresh':'askReview')
  ftext('coach',t(r?.coach?.restart?'restarted':separate(task)?'freshAnswer':'secondRead'))
  $('review-draft').disabled=!canReview||!!changed||!!controller||!!info?.busy||!online
  $('continue').hidden=!possible
  $('continue').disabled=!possible||!!changed||!!controller||!!info?.busy||!online
  $('changed').hidden=!changed
}
function remember(){
  const s=sheet()
  for(const name of names)s[name]=$(name).type==='checkbox'?$(name).checked:$(name).value
  s.open=$('options').open
  s.precise=$('precision').open
  s.format=$('formatRules').open
}
function restore(){
  const s=sheet()
  for(const name of names){
    if($(name).type==='checkbox')$(name).checked=!!s[name]
    else $(name).value=s[name]||''
  }
  $('options').open=s.open
  $('precision').open=!!s.precise
  $('formatRules').open=!!s.format
  ftext('copy-label',t('copy'))
  setIssue(s.error)
  renderPlan()
  controls()
  render()
}
function select(next){
  if(!tasks.includes(next)||controller||next===task)return
  remember()
  task=next
  history.replaceState(null,'','#'+task)
  restore()
}
function caution(present){
  const advice=!!present&&['writing','dialogue','brief'].includes(task)
  if($('draft-caution').hidden===advice){
    $('draft-caution').hidden=!advice
    if(advice)$('draft').setAttribute('aria-describedby','draft-caution')
    else $('draft').removeAttribute('aria-describedby')
  }
}
const offerCopy=copyEditor({$,t,ftext,downloadText})
function render(){
  const s=sheet(),record=s.result,draft=record?.[s.show]
  const current=record?draft?.text:s.partial
  const stats=draft?.stats
  const noFormula=draft?.guidance==='noFormula'
  const declined=noFormula||task==='reading'&&draft?.text.trim()==='∅'
  const displayed=declined?t(noFormula?'noFormula':'declined'):current||''
  continuation()
  $('empty').hidden=!!current
  caution(current)
  panel.classList.toggle('reading',task==='reading')
  $('draft').hidden=!$('empty').hidden
  $('draft').classList.toggle('mono',task==='brief'&&$('json').checked)
  $('draft').classList.toggle('declined',!!declined)
  const warnings=record&&!controller?reviewPromises(record,displayed):[]
  $('promises').hidden=!warnings.length
  ftext('promise-count',String(warnings.length))
  $('highlight').setAttribute('aria-pressed',String(!s.unmarked))
  const tokens=record&&!controller&&task!=='reading'&&!record.brief?.rules?.json?draftTokens(displayed,task==='math'):[]
  const reading=tokens.length>0&&(s.pretty??task!=='brief')
  $('reader').hidden=!tokens.length
  $('reader').setAttribute('aria-pressed',String(reading))
  $('raw-copy').hidden=!reading
  const paint=marks=>paintDraft($('draft'),displayed,marks,reading?tokens:[])
  paint(s.unmarked?[]:warnings)
  offerCopy(controller?null:record,s.show)
  $('receipt').hidden=!record
  $('exports').hidden=declined||!current||!!controller
  $('revision').hidden=!record?.edit
  $('coach').hidden=!record?.coach
  $('switches').hidden=!record?.edit&&!record?.coach
  $('coach').setAttribute('aria-pressed',String(s.show==='coach'))
  $('first').setAttribute('aria-pressed',String(s.show==='first'))
  $('revision').setAttribute('aria-pressed',String(s.show==='edit'))
  ftext('state',s.state?t(s.state):'')
  const mapped=$('source-record')
  const exported=task==='brief'&&stats&&!controller?sourceRecord(record.brief?.rules,draft.text,stats.checks):null
  if(!exported||exported!==$('mapped-values').textContent)mapped.open=false
  mapped.hidden=!exported
  ftext('mapped-values',exported)
  if(!record||!stats)return
  ftext('revision',t(record.edit?.optional?'optionalCut':'revision'))
  $('cuts').querySelector('summary span').textContent=t(record.edit?.optional?'omitted':'cutTitle')
  const cuts=draft.removed||[]
  const source=s.show==='first'||cuts.length||draft.period?modelName(record.mode,record.cycle):studio
  $('cuts').hidden=!cuts.length
  if(!cuts.length)$('cuts').open=false
  ftext('cut-n',cuts.length?'· '+cuts.length:'')
  $('cut-list').replaceChildren(...cuts.map(cut=>{
    const li=document.createElement('li')
    li.dir='auto'
    li.value=cut.sentence
    li.textContent=cut.text
    return li
  }))
  ftext('origin',[source,...(draft.language?[draft.language.toUpperCase()]:[]),...(declined?[]:[stats.words+' '+t('words')]),((s.show==='coach'?record.coachElapsed:record.elapsed)/1000).toFixed(1)+' s'].join(' · '))
  const pair=s.show!=='edit'&&compareIndependent(task,record.first,record.coach)
  const bar=$('independent')
  bar.hidden=!pair
  if(pair){
    bar.querySelector('strong').textContent=t(pair.key)+(pair.first===undefined?'':' · '+pair.first+' ↔ '+pair.second)
    bar.querySelector('p').textContent=t('independentNote')
    bar.classList.toggle('warn',pair.key.endsWith('Different'))
  }
  const working=task==='math'&&compareSteps(record.first,record.coach,pair)
  $('compare-steps').hidden=!working
  if(working){
    ftext('step-caption',t(working.signs?'compareSigns':'compareLines'))
    for(const button of $('compare-steps').querySelectorAll('button')){
      const view=button.dataset.view,lines=working[view]
      const label=view==='coach'?studio:modelName(record.mode,record.cycle)
      const heading=document.createElement('span'),math=document.createElement('code')
      heading.textContent=label
      math.dir='ltr'
      math.textContent=lines.map(row=>row.detail).join('\n')
      button.replaceChildren(heading,math)
      button.title=t('findStep')
      button.setAttribute('aria-pressed',String(s.show===view))
      button.onclick=()=>{
        $(view).click()
        const target=$('checks').querySelector('[data-from="'+lines[0].start+'"]')
        target?.click()
        $('draft').focus({preventScroll:true})
      }
    }
  }
  const goal=['brief','writing','dialogue'].includes(task)&&!record.brief?.rules?.json&&letterGoal(record.brief?.prompt)
  const count=goal?letterUses(displayed,goal):0
  status('letter-count',goal?t('countLetter')+' “'+goal.letter+'” · '+count+' · '+t('atLeastLetter')+' '+goal.minimum:'')
  $('letter-count').classList.toggle('warn',!!goal&&count<goal.minimum)
  const checks=declined?[]:stats.checks
  const n=checks.length
  const mathOnly=task==='math'&&checks.every(c=>c.id==='equation')
  const msg=checkTotals(checks,t)||(n?(n-stats.failed)+' / '+n+' '+t(mathOnly?'exactEqualities':'checks'):'')
  status('summary',msg)
  $('summary').classList.toggle('equations',mathOnly)
  $('summary').classList.toggle('warn',stats.failed>0||!!draft.clipped)
  const steps=stats.estimates||[]
  status('unchecked',stats.unchecked?t('skippedSteps')+' · '+stats.unchecked:'')
  const checklist=checks.concat(steps).map(item=>{
    const canFind=item.id==='equation'&&Number.isInteger(item.start)&&item.end<=displayed.length
    const estimate=steps.includes(item)
    const row=document.createElement(canFind?'button':'div')
    row.className='check '+(estimate?'estimate':item.ok)
    row.innerHTML=estimate?'<b aria-hidden="true">≈</b>':icon(item.ok?'check':'x')
    const label=document.createElement('span')
    label.textContent=t(estimate?'nearValue':item.id)+(canFind?' · '+item.row:'')
    if(!estimate){
      const state=document.createElement('small')
      state.className='check-state'
      state.textContent=t(item.ok?'metCheck':'missedCheck')+' · '
      label.prepend(state)
    }
    label.className='readable'
    const desc=document.createElement('span')
    desc.dir='auto'
    desc.textContent=item.id==='equation'?displayEquation(item.detail):item.detail
    if(canFind){
      row.type='button'
      row.classList.add('calculation')
      row.dataset.from=item.start
      row.title=t('findStep')
      row.setAttribute('aria-controls','draft')
      row.setAttribute('aria-pressed','false')
      if(!estimate&&item.mismatch){
        const result=document.createElement('strong')
        result.textContent=item.mismatch
        desc.append(' ',result)
      }
      row.onclick=()=>{
        const selected=row.getAttribute('aria-pressed')==='false'
        for(const b of $('checks').querySelectorAll('button'))b.setAttribute('aria-pressed','false')
        row.setAttribute('aria-pressed',String(selected))
        const el=$('draft')
        paint(selected?[item]:[])
        const mark=el.querySelector('mark')
        if(!mark)return
        mark.className=estimate?'estimate':item.ok?'valid':'error'
        const rect=el.getBoundingClientRect(),box=mark.getBoundingClientRect()
        el.scrollTop+=box.top-rect.top-(rect.height-box.height)/2
        mark.scrollIntoView({block:'nearest',inline:'nearest'})
      }
    }
    // Keep the row number and first operand separate in accessible names,
    // selection and copied text even when visual spacing comes from flex.
    row.append(label,' ',desc)
    if(!item.ok&&item.id==='copiedField'&&item.copy){
      const values=document.createElement('dl')
      values.className='field-difference'
      const [source,answer]=markLiteral(item.copy.source,item.copy.received)
      for(const [name,parts] of [['sourceValue',source],['draft',answer]]){
        const term=document.createElement('dt'),shown=document.createElement('dd')
        term.textContent=t(name)
        shown.dir='auto'
        // Quotation marks keep missing punctuation and outer spaces visible.
        if(name==='draft'&&item.copy.received===null)shown.textContent=t('noLiteral')
        else{
          const change=document.createElement('mark')
          change.textContent=parts[1]
          shown.append(parts[0],change,parts[2])
        }
        values.append(term,shown)
      }
      row.append(values)
    }
    return row
  })
  $('checks').replaceChildren(...checklist)
  const quote=stats.quote
  const sourceText=record.brief?.passage
  $('evidence').hidden=!(quote&&sourceText&&task==='reading')
  const rejected=$('rejected')
  rejected.hidden=!(declined&&sourceText&&draft.support==='withheld'&&draft.proposal)
  if(rejected.hidden)rejected.open=false
  for(const [name,span] of [['excerpt',quote],['proposal',rejected.hidden?null:draft.proposal]]){
    const el=$(name)
    el.replaceChildren()
    if(!span||!sourceText)continue
    const mark=document.createElement('mark')
    mark.textContent=sourceText.slice(span.start,span.end)
    el.append(sourceText.slice(0,span.start),mark,sourceText.slice(span.end))
  }
  ftext('note',[draft.guidance==='sections'?t('sectionMode')+' · '+draft.sections+'.':draft.guidance==='formula'?t('formulaGuide'):'',task==='reading'?t(draft.support||(declined?'notInSource':quote?draft.sourceBound?'sourceBound':'quoteNote':'quoteMiss')):'',draft.languageMismatch?t('wrongLanguage'):'',draft.restart?t('newDraftNote'):s.show==='coach'&&!pair?t('verifyCoach'):'',draft.excerpt?t('excerpt'):'',draft.structured?t('shaped'):draft.checksOnly?t('checksOnly'):'',draft.method==='closing'?t('changedEnd'):'',draft.period?t('periodEdit'):'',draft.line?t('editedLine')+' '+draft.line+'.':'',s.show==='coach'?'':record.issue?t('skipped'):record.edit?.optional?t('cutHint'):record.edit&&!record.accepted?t('editDeclined'):'',draft.clipped?t('truncated'):'',draft.trimmed?t('shorterContext'):'',task==='math'?t('caution'):s.show!=='coach'&&['letter','notes'].includes(record.style)?t('verifyFacts'):''].filter(Boolean).join(' '))
}
async function sync(){
  clearTimeout(timer)
  if(controller||document.hidden)return
  const token=++revision
  try{
    const res=await fetch('/api/compose',{signal:AbortSignal.timeout(7000)})
    if(!res.ok)throw Error()
    const value=await res.json()
    if(token!==revision)return
    info=value;online=true
    if(requested){
      const mode='agent:'+requested
      if(Object.hasOwn(info.agents||{},mode))for(const s of Object.values(sheets))s.mode=mode
      requested=null
    }
  }catch{
    if(token!==revision)return
    online=false
  }
  controls()
  timer=setTimeout(sync,info?.busy?2800:15000)
}
function rules(){
  const list=name=>$(name).value.split(/[,，]/).map(s=>s.trim()).filter(Boolean)
  const json=$('json').checked
  return {min:Number($('min').value),max:Number($('max').value),must:list('must'),avoid:list('avoid'),
    numbers:json?list('numbers'):[],noComma:!json&&$('noComma').checked,letterCase:json?'':$('letterCase').value,
    term:json?'':$('term').value,uses:json?0:Number($('uses').value),
    termMode:json||!$('uses').value?'':$('termMode').value,
    heading:json?'':$('heading').value,postscript:json?'':$('postscript').value,
    blanks:json?0:Number($('blanks').value),highlights:json?0:Number($('highlights').value),quoted:!json&&$('quoted').checked,
    json,keys:json?list('keys'):[],from:json?list('from'):[],bullets:json?0:Number($('bullets').value),
    paragraphs:json?0:Number($('paragraphs').value),start:json?'':$('start').value,end:json?'':$('end').value,
    place:json?'':$('place').value,at:json?0:Number($('at').value)}
}
function onChunk(data,s,body){
  if(!['start','partial','checking','review','done','error'].includes(data.kind))throw Error('bad')
  if(data.kind==='error')throw Error(data.error?.startsWith('Each example')?'invalid':'bad')
  if(data.kind==='start')s.activeCycle=data.cycle
  if(data.kind==='partial'){
    if(data.section)ftext('state',t('generating')+' · '+data.section+'/'+data.total)
    const el=$('draft')
    const follow=el.scrollTop+el.clientHeight>=el.scrollHeight-64
    if(el.hidden){el.hidden=false;$('empty').hidden=true;caution(true)}
    el.textContent=s.partial=data.text
    if(follow)el.scrollTop=el.scrollHeight
  }else if(data.kind==='checking'){
    s.state='checkingSource'
    ftext('state',t(s.state))
  }else if(data.kind==='review'){
    s.state='revising'
    s.original=body.task==='math'?checkNotation(data.draft):data.draft
    ftext('state',t(s.state))
  }else if(data.kind==='done'){
    if(body.task==='math'){
      data={...data,first:checkNotation(data.first),edit:checkNotation(data.edit)}
    }
    s.result={...data,limit:body.limit,brief:{style:body.style,passage:body.passage,outputLanguage:body.outputLanguage,prompt:body.prompt,rules:body.rules,mode:body.mode}}
    s.show=data.accepted?'edit':'first'
    s.state='ready'
    s.partial=''
  }
}

async function submit(e,extend=false,review=false){
  e.preventDefault()
  const deferred=!extend&&!review&&e.submitter===$('wait-draft')
  if(controller||$(deferred?'wait-draft':'create').disabled)return
  let path='/api/compose'
  let body={task,passage:task==='reading'?$('passage').value:undefined,style:$('style').value,outputLanguage:$('answer-language').value,mode:modes.value,prompt:prompt.value,limit:Number(limit.value),rules:rules(),
    guided:!extend&&!review&&!$('guided').disabled&&$('guided').checked,
    repair:task!=='reading'&&!!info?.teacher&&$('repair').checked}
  const problem=draftConflict(body.rules)
  if(problem){
    explain(problem)
    if(problem.fields.length)openField(problem.fields[0])
    else $('options').open=true
    return
  }
  const s=sheet(),prior=s.result,prev=s.show
  let started=performance.now()
  if(review){
    if($('review-draft').disabled||!prior?.first?.text)return
    const last=prior[prev].text
    const check=secondRequest(body,last)
    body=check.body
    if(canRestart(task,body.rules,last))body.restart=true
    path=check.path
  }else if(extend){
    if($('continue').disabled||!prior?.[prev]?.clipped)return
    body.prefix=prior[prev].text
    body.expectedCycle=prev==='first'?prior.cycle:null
    body.mode=prev==='first'?prior.mode:'echo'
    body.repair=false
  }
  clearTimeout(copyTimer)
  ftext('copy-label',t('copy'))
  revision++
  clearTimeout(timer)
  setIssue('')
  controller=new AbortController()
  const {signal}=controller
  if(deferred){
    waiting=true
    controls()
    $('stop').focus({preventScroll:true})
    $('notice-draft').scrollIntoView({block:'nearest'})
    const target=draftTarget(info,task,body.mode)
    try{
      info=await waitForDraft({task,mode:body.mode,repair:body.repair,target},signal,async()=>{
        const r=await fetch('/api/compose',{cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(7000)])})
        if(!r.ok)throw Error('failed')
        return r.json()
      })
      signal.throwIfAborted()
      if(document.hidden)throw Error('lostTurn')
      body.waitFor=target
    }catch(e){
      const halted=signal.aborted
      waiting=false
      controller=null
      setIssue(halted?'':['changedModel','expiredWait','lostTurn'].includes(e.message)?e.message:'failed')
      controls()
      if(!document.hidden)$(info?.busy?'wait-draft':'create').focus({preventScroll:true})
      sync()
      return
    }
    waiting=false
    started=performance.now()
  }
  Object.assign(s,{result:null,state:task==='reading'?'readingSource':review&&!separate(task)?'revising':'generating',partial:body.prefix||'',original:null})
  controls();render()
  if(extend)$('draft').scrollTop=$('draft').scrollHeight
  if(matchMedia('(max-width:850px)').matches)panel.scrollIntoView({block:'nearest'})
  try{
    const res=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal})
    if(deferred&&res.status===409)throw Error((await res.json()).reason==='model'?'changedModel':'lostTurn')
    if(!res.ok)throw Error(res.status===400?'invalid':'bad')
    const stream=res.body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer=''
    while(true){
      const {done,value}=await stream.read()
      if(done)break
      buffer+=value
      const parts=buffer.split('\n')
      buffer=parts.pop()
      for(const line of parts)if(line)onChunk(JSON.parse(line),s,body)
    }
    if(!s.result)throw Error('bad')
    if(review){
      s.result={...prior,coach:s.result.first,coachElapsed:s.result.elapsed}
      s.show='coach'
    }else if(extend){
      const extra=s.result.first
      if(prior[prev]?.restart)extra.restart=true
      const clock=prev==='coach'?'coachElapsed':'elapsed'
      s.result={...prior,[prev]:extra,limit:body.limit,[clock]:prior[clock]+s.result.elapsed,
        ...(prev==='first'?{edit:null,coach:null,accepted:false,issue:null}:prev==='edit'?{accepted:false}:{})}
      s.show=prev
    }
  }catch(err){
    if(!signal.aborted){
      setIssue(['invalid','changedModel','lostTurn'].includes(err.message)?err.message:'bad')
      controller.abort()
      s.state=''
    }else s.state='stopped'
    if(!s.result){
      if(s.original){
        s.result={task,style:body.style,first:s.original,mode:body.mode,cycle:s.activeCycle,brief:{style:body.style,passage:body.passage,outputLanguage:body.outputLanguage,prompt:body.prompt,rules:body.rules,mode:body.mode},limit:body.limit,issue:'stopped',elapsed:performance.now()-started}
        s.show='first'
      }else if(prior&&(extend||review||!s.partial)){s.result=prior;s.show=prev;s.partial=''}
    }
  }finally{
    controller=null
    s.original=null
    controls();render()
    if(s.result)$('draft').scrollTop=extend?$('draft').scrollHeight:0
    sync()
  }
}

for(const b of buttons)b.onclick=()=>select(b.dataset.task)
modes.onchange=()=>{sheet().mode=modes.value;controls()}
function resetChecks(){
  for(const k of ['min','max','must','avoid','bullets','paragraphs','start','end','place','at','keys','from','numbers','term','uses','letterCase','termMode','blanks','highlights','heading','postscript'])$(k).value=''
  $('guided').checked=false
  $('quoted').checked=false
  $('formatRules').open=false
  $('noComma').checked=false
  $('precision').open=false
  $('json').checked=false
  sheet().offers=null
  renderPlan()
}
function refreshChoices(){
  const items=sheet().offers||[]
  let count=0
  for(const choice of $('proposals').querySelectorAll('input')){
    choice.checked=items[Number(choice.dataset.proposal)].checked
    if(choice.checked)count++
  }
  $('apply-rules').disabled=!count
  ftext('apply-rules',t('applyRules')+(items.length?' · '+count+'/'+items.length:''))
}
function renderPlan(){
  const items=sheet().offers
  $('offers').hidden=task==='reading'||items==null&&!planning
  ftext('plan-state',t(planning?'finding':items?.length?'proposed':'noProposal'))
  $('apply-rules').hidden=!items?.length||planning
  $('dismiss-rules').hidden=planning
  const groups=new Map()
  for(const [i,{kind,change,quote}] of (items||[]).entries()){
    const relation=change.termMode==='min'?' ≥ ':change.termMode==='max'?' ≤ ':' × '
    const terms=kind==='heading'?[change.heading==='angle'?'<< … >>':'# …']:kind==='frequency'?[change.term+relation+change.uses]:['must','avoid'].includes(kind)?[change[kind].at(-1)]:
      ['upper','lower','noComma','json','quoted'].includes(kind)?[]:[Object.values(change).flat().join(', ')]
    const label=[t(kind==='frequency'?'term':kind),...terms].join(' · ')
    if(!groups.has(quote))groups.set(quote,[])
    groups.get(quote).push({i,label})
  }
  $('proposals').replaceChildren(...Array.from(groups,([quote,labels],group)=>{
    const source=document.createElement('dd')
    source.dir='auto'
    source.id='proposed-source-'+group
    source.textContent=quote
    const terms=labels.map(({i,label})=>{
      const term=document.createElement('dt')
      const row=document.createElement('label')
      const box=document.createElement('input')
      box.type='checkbox'
      box.dataset.proposal=String(i)
      box.setAttribute('aria-describedby',source.id)
      const detail=document.createElement('span')
      detail.textContent=label
      box.oninput=()=>{
        chooseCheck(items,items[i],box.checked)
        refreshChoices()
      }
      row.append(box,detail)
      term.append(row)
      return term
    })
    return [...terms,source]
  }).flat())
  refreshChoices()
}
function discard(){
  if(sheet().offers!=null){
    sheet().offers=null
    renderPlan()
  }
}
$('source-check').onclick=async()=>{
  if(controller||task!=='reading'||$('source-check').disabled||!info?.readerCheck)return
  const s=sheet(),question=prompt.value,passage=$('passage').value
  revision++
  clearTimeout(timer)
  setIssue('')
  planning='source'
  s.assessment=null
  controller=new AbortController()
  const {signal}=controller
  controls()
  try{
    const res=await fetch('/api/compose/evidence',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({question,passage}),signal})
    if(!res.ok)throw Error()
    const {flagged}=await res.json()
    if(typeof flagged!=='boolean')throw Error()
    if(!signal.aborted)s.assessment={question,passage,flagged}
  }catch{
    if(!signal.aborted)setIssue('sourceCheckFailed')
  }finally{
    planning=false
    controller=null
    controls()
    $('source-check').focus({preventScroll:true})
    sync()
  }
}
$('suggest').onclick=async()=>{
  if(controller||!prompt.value.trim())return
  revision++
  clearTimeout(timer)
  setIssue('')
  planning=true
  controller=new AbortController()
  const {signal}=controller,s=sheet(),text=prompt.value
  controls();renderPlan()
  try{
    const res=await fetch('/api/compose/checks',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({prompt:text}),signal})
    if(!res.ok)throw Error()
    const {items}=await res.json()
    if(!Array.isArray(items))throw Error()
    if(text===prompt.value&&!signal.aborted)s.offers=offerChoices(items)
  }catch{
    if(!signal.aborted)setIssue('noPlan')
  }finally{
    planning=false
    controller=null
    controls();renderPlan()
    if(!s.result)render()
    if(s.offers?.length)$('proposals').querySelector('input').focus()
    else $('suggest').focus({preventScroll:true})
    sync()
  }
}
$('apply-rules').onclick=()=>{
  if(controller||$('apply-rules').disabled||!sheet().offers?.length)return
  const changes=selectedChecks(sheet().offers)
  for(const [k,v] of Object.entries(changes)){
    if(!names.includes(k)||['prompt','passage','limit','repair','guided','answer-language'].includes(k))continue
    if($(k).type==='checkbox')$(k).checked=v
    else $(k).value=Array.isArray(v)?v.join(', '):v
  }
  $('options').open=true
  $('precision').open=!!(changes.letterCase||changes.noComma||changes.term)
  $('formatRules').open=presentation.some(k=>!!changes[k])
  discard()
  controls()
  $('options').querySelector('summary').focus()
}
$('dismiss-rules').onclick=()=>{discard();controls();$('suggest').focus()}
$('clear-rules').onclick=()=>{resetChecks();setIssue('');controls();$('options').querySelector('summary').focus()}
$('clear').onclick=()=>{
  prompt.value=''
  if(task==='reading')$('passage').value=''
  discard();setIssue('');controls()
  if(task==='reading')$('passage').focus()
  else prompt.focus()
}
$('example').onclick=()=>{
  resetChecks()
  $('style').value='auto'
  prompt.value=info.examples[task]
  if(task==='reading'){
    $('passage').value=info.readingExample.passage
    prompt.value=info.readingExample.question
  }
  $('json').checked=task==='brief'
  if(task==='writing')$('max').value='99'
  if(task==='brief'){$('keys').value='year, work';$('from').value='Date, Title';$('numbers').value='year'}
  $('options').open=task==='brief'
  setIssue('')
  controls()
  prompt.focus()
  prompt.setSelectionRange(0,0)
  prompt.scrollTop=0
}
$('compose').addEventListener('input',e=>{
  if($('proposals').contains(e.target))return
  if(!['limit','repair'].includes(e.target.id))discard()
  controls()
  setIssue('')
})
$('compose').addEventListener('invalid',e=>{if($('options').contains(e.target))$('options').open=true;if($('precision').contains(e.target))$('precision').open=true;if($('formatRules').contains(e.target))$('formatRules').open=true},true)
$('compose').onsubmit=submit
$('continue').onclick=e=>submit(e,true)
$('review-draft').onclick=e=>submit(e,false,true)
$('stop').onclick=()=>{controller?.abort();controls()}
prompt.onkeydown=e=>{
  if((e.metaKey||e.ctrlKey)&&e.key==='Enter'&&!e.isComposing){e.preventDefault();$('compose').requestSubmit()}
}
$('first').onclick=()=>{sheet().show='first';render();$('draft').scrollTop=0}
$('coach').onclick=()=>{sheet().show='coach';render();$('draft').scrollTop=0}
$('revision').onclick=()=>{sheet().show='edit';render();$('draft').scrollTop=0}
const comparison=$('compare-drafts'),pairChoice=$('pair-choice')
const versions={first:'first',edit:'revision',coach:'coach'}
const panes=[$('left-draft'),$('right-draft')]
function indicateScroll(el){
  el.classList.toggle('more',el.scrollHeight-el.clientHeight-el.scrollTop>2)
}
const paneSize=new ResizeObserver(entries=>entries.forEach(({target})=>indicateScroll(target)))
for(const pane of panes)pane.addEventListener('scroll',()=>indicateScroll(pane),{passive:true})
function linkEdits(){
  const stops=panes.map(el=>[...el.querySelectorAll('mark')])
  const count=stops[0].length
  let current=-1
  $('change-jumps').hidden=!count
  ftext('pair-index','– / '+count)
  function jump(direction){
    const before=current
    current=before<0?(direction>0?0:count-1):(before+direction+count)%count
    for(const [i,pane] of panes.entries()){
      stops[i][before]?.classList.remove('active')
      const mark=stops[i][current]
      mark.classList.add('active')
      const box=mark.getClientRects()[0]||mark.getBoundingClientRect()
      pane.scrollTop+=box.top-pane.getBoundingClientRect().top-pane.clientHeight*.35
    }
    ftext('pair-index',(current+1)+' / '+count)
  }
  $('change-next').onclick=count?()=>jump(1):null
  $('change-prev').onclick=count?()=>jump(-1):null
}
function showPair(){
  const s=sheet(),r=s.result,pair=pairsFor(r,s.show)[pairChoice.selectedIndex]
  if(!pair||controller){comparison.close();return}
  const [a,b]=pair.map(key=>r[key].text)
  const data=markChanges(a,b)
  const note={identical:'pairSame',spacing:'pairSpacing',plain:'pairPlain',changed:'pairChanged'}
  ftext('pair-message',t(note[data.mode]))
  for(const [index,side] of ['left','right'].entries()){
    const key=pair[index],draft=r[key],stats=draft.stats
    const withheld=task==='reading'&&draft.text.trim()==='∅'
    const meta=withheld?[t('declined')]:[stats.words+' '+t('words')]
    if(!withheld&&stats.checks.length){
      const n=stats.checks.length,eq=task==='math'&&stats.checks.every(c=>c.id==='equation')
      meta.push(checkTotals(stats.checks,t)||(n-stats.failed)+' / '+n+' '+t(eq?'exactEqualities':'checks'))
    }
    if(draft.clipped)meta.push(t('truncated'))
    ftext(side+'-name',$(versions[key]).textContent)
    ftext(side+'-info',meta.join(' · '))
    const pane=$(side+'-draft')
    pane.replaceChildren(...data[side].map(([text,changed])=>{
      if(!changed)return document.createTextNode(text)
      const mark=document.createElement('mark')
      mark.textContent=text
      if(!text)mark.setAttribute('aria-hidden','true')
      return mark
    }))
    pane.scrollTop=0
    paneSize.observe(pane)
    $(side+'-open').onclick=()=>{
      comparison.close()
      $(versions[key]).click()
      $('draft').focus()
    }
  }
  linkEdits()
  panes.forEach(indicateScroll)
}
$('compare').onclick=()=>{
  const s=sheet(),pairs=pairsFor(s.result,s.show)
  if(!pairs.length||controller)return
  pairChoice.replaceChildren(...pairs.map(pair=>new Option(pair.map(key=>$(versions[key]).textContent).join('  /  '))))
  pairChoice.hidden=pairs.length===1
  comparison.showModal()
  showPair()
  comparison.scrollTop=0
}
pairChoice.onchange=showPair
$('pair-close').onclick=()=>comparison.close()
comparison.addEventListener('close',()=>{
  if(comparison.open)return
  paneSize.disconnect()
  $('change-next').onclick=$('change-prev').onclick=null
  pairChoice.replaceChildren()
  for(const side of ['left','right']){
    $(side+'-draft').replaceChildren()
    $(side+'-open').onclick=null
  }
})
for(const event of ['hashchange','pagehide','spyrm-language'])window.addEventListener(event,()=>{
  if(comparison.open)comparison.close()
})
$('reader').onclick=()=>{
  const el=$('draft'),max=el.scrollHeight-el.clientHeight
  const progress=max>0?el.scrollTop/max:0
  sheet().pretty=$('reader').getAttribute('aria-pressed')==='false'
  render()
  el.scrollTop=progress*(el.scrollHeight-el.clientHeight)
}
$('highlight').onclick=()=>{
  sheet().unmarked=!sheet().unmarked
  const top=$('draft').scrollTop
  render()
  $('draft').scrollTop=top
}
$('copy').onclick=async()=>{
  try{
    await navigator.clipboard.writeText($('draft').textContent)
    ftext('copy-label',t('copied'))
    clearTimeout(copyTimer)
    copyTimer=setTimeout(()=>ftext('copy-label',t('copy')),1600)
  }catch{setIssue('copyIssue')}
}
function downloadText(text,name,type,lineBreak=true){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([lineBreak?text+'\n':text],{type:type+';charset=utf-8'}))
  link.download=name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),3000)
}
$('save').onclick=()=>downloadText($('draft').textContent,'spyrm-'+task+'.txt','text/plain')
$('save-mapped').onclick=()=>{
  if(!controller&&task==='brief'&&!$('source-record').hidden&&$('mapped-values').textContent)
    downloadText($('mapped-values').textContent,'spyrm-source-fields.json','application/json')
}
window.addEventListener('spyrm-language',()=>{setIssue(sheet().error);controls();renderPlan();render()})
window.addEventListener('hashchange',()=>select(location.hash.slice(1)))
document.addEventListener('visibilitychange',sync)
window.addEventListener('pagehide',()=>{clearTimeout(timer);controller?.abort();revision++})
window.addEventListener('pageshow',e=>{if(e.persisted)sync()})
restore()
sync()
