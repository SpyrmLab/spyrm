// SPDX-License-Identifier: MIT
import {$,el,button,option,metrics,sentEvidence,issue,timeout} from './work.mjs'
import {checkedAnswer,normalizedClaim} from './evidence.mjs'

// A comparison can use only a model the owner has already made available.
// A sibling without a browser LoRA uses the same verified base file.
export function alternatives(models,first,sourced){
  if(first.type==='router')return []
  const list=models.filter(m=>m.key!==first.key&&['native','browser'].includes(m.type)&&(!sourced||!m.tuned)&&(sourced||!m.span))
  if(first.type==='browser'&&first.adapter){
    const {adapter,adapterKey,adapterBase,tuned,raw,...base}=first
    list.unshift({...base,key:'baseline',baseline:true,raw:!!raw,tuned:!!tuned})
  }
  if(first.reader){
    const base=list.findIndex(m=>m.type==='native'&&m.id==='qwen')
    if(base>=0)list.unshift({...list.splice(base,1)[0],baseline:true})
  }
  return list
}

export function comparison(desk,cite,index){
  const {t}=desk
  const dialog=$('compare-dialog'),picker=$('compare-model'),run=$('compare-run')
  const stop=$('compare-stop'),result=$('compare-result'),left=$('compare-original')
  const feedback=$('compare-status')
  let active,experiment,candidates=[],testing=false
  const name=m=>m.type==='quotes'?t('exact'):m.name+(m.adapter||m.reader?' + LoRA':'')+(m.baseline?' · '+t('withoutLoRA'):m.type==='native'?' · '+t('onDisk'):' · GGUF')
  function answer(column,m,{info,text,indices=[],warning},refs){
    column.replaceChildren(el('strong','kind',name(m)))
    if(info)column.append(el('small','meta',info))
    if(text&&refs.length)column.append(el('small','source-note',t('checkQuote')))
    if(text)column.append(el('p','reply',text))
    if(warning)column.append(el('p','warn',warning))
    if(m.type==='quotes')cite(column,refs)
    else if(indices.length)cite(column,refs,indices,text,true)
    if(text)column.append(button(t('copy'),()=>desk.copy(text),'small-link','copy'))
  }
  function setBusy(busy){
    picker.disabled=busy
    run.hidden=busy
    stop.hidden=!busy
    result.setAttribute('aria-busy',String(busy))
  }
  const current=()=>candidates.find(m=>m.key===picker.value)
  function prepare(){
    if(!current())return
    $('compare-title').textContent=picker.selectedOptions[0].textContent
    $('compare-disclosure').textContent=t(current().type==='native'?(testing||current().span?'nativePrivacy':'compareNative'):'tabPrivacy')
    result.replaceChildren()
    feedback.textContent=t(testing?'askWithout':'compareWith')
    result.append(el('strong','kind',name(current())))
    setBusy(false)
  }
  picker.onchange=prepare
  stop.onclick=()=>active?.abort()
  $('compare-close').onclick=()=>dialog.close()
  dialog.onclose=()=>{
    active?.abort()
    experiment=null
    candidates=[]
    result.replaceChildren();left.replaceChildren();picker.replaceChildren()
    $('compare-question').textContent=feedback.textContent=$('compare-title').textContent=''
    if(!active&&desk.mode==='compare')desk.lock('')
  }
  run.onclick=async()=>{
    if(!experiment||active||!dialog.open||!current())return
    const model=current()
    let {refs}=experiment
    const {question,limit,language}=experiment
    const history=testing?[]:experiment.history
    const controller=active=new AbortController()
    const {signal}=controller,end=timeout(controller,240000)
    setBusy(true)
    result.replaceChildren()
    feedback.textContent=t('loading')
    // Do not hold two GGUF workers or feed a competing answer into chat.
    if(!testing){
      desk.compute.unload()
      desk.models.measure(null)
    }
    try{
      let note=''
      if(testing){
        feedback.textContent=t('finding')
        const {scope,indices,text}=experiment
        const cited=indices.map(i=>({id:refs[i].id,index:refs[i].index}))
        const trial=await index.call({kind:'withhold',question,options:{scope,cited,answer:text}},signal)
        signal.throwIfAborted()
        refs=trial.references
        note=t('hiddenSources')+' · '+trial.withheld
        if(!refs.length){
          feedback.textContent=note
          result.append(el('p','holdout-note',t('noRetest')))
          return
        }
      }
      const step=value=>{
        if(signal.aborted)return
        if(value.stage)feedback.textContent=t(value.stage)
        if(value.tokens)feedback.textContent=t(refs.length?'checking':'decoding')+' · '+value.tokens+' '+t('tokens')
      }
      const a=await desk.compute.answer(model,{question,references:refs,history,limit,lang:language,step,signal})
      signal.throwIfAborted()
      const checked=checkedAnswer(a.text,sentEvidence(model,refs),question)
      const warning=[!checked&&t(a.reason==='abstain'?'notFoundSpan':'unverified'),a.reason==='length'&&t('truncated')].filter(Boolean).join(' · ')
      feedback.textContent=note
      answer(result,model,{...checked,warning,info:metrics(a)},refs)
      if(testing){
        const key=!checked?'noVerified':normalizedClaim(checked.text)===normalizedClaim(experiment.text)?'sameReply':'otherReply'
        const tag=el('p','holdout-note',t(key))
        result.prepend(tag)
        if(!checked)cite(result,sentEvidence(model,refs))
        desk.models.measure(a)
      }
      if(matchMedia('(max-width:690px)').matches)result.scrollIntoView({block:'nearest'})
    }catch(e){
      const key=signal.aborted?'stopped':issue(e,'loadError')
      if(dialog.open)feedback.textContent=t(Object.hasOwn(desk.words,key)?key:'loadError')
    }finally{
      if(!testing)desk.compute.unload()
      end()
      active=null
      setBusy(false)
      if(!dialog.open||!experiment)desk.lock('')
    }
  }
  function open(snapshot,trial=false){
    if(desk.locked||dialog.open||active)return
    if(trial&&desk.current!==snapshot.model)return desk.notice('modelMissing')
    testing=trial
    candidates=testing?[snapshot.model]:alternatives(desk.models.available(),snapshot.model,snapshot.refs.length>0)
    if(!candidates.length)return desk.notice('needModel')
    desk.lock('compare')
    experiment=snapshot
    picker.replaceChildren(...candidates.map(m=>option(name(m),m.key)))
    $('compare-heading').textContent=t(testing?'holdoutTitle':'compareReplies')
    $('holdout-help').hidden=!testing
    $('compare-help').hidden=testing
    picker.parentElement.hidden=testing
    run.textContent=t(testing?'askWithout':'compareRun')
    $('compare-question').textContent=snapshot.question
    answer(left,snapshot.model,snapshot,snapshot.refs)
    prepare()
    dialog.showModal()
    dialog.scrollTop=0
  }
  function attach(line,snapshot){
    if(snapshot.indices.length&&snapshot.text&&normalizedClaim(snapshot.text)&&
       ['browser','native'].includes(snapshot.model.type)&&!snapshot.model.tuned){
      const trial=button(t('holdoutTitle'),()=>open(snapshot,true),'small-link test-evidence','search')
      trial.setAttribute('aria-haspopup','dialog')
      line.append(trial)
    }
    if(!alternatives(desk.models.available(),snapshot.model,snapshot.refs.length>0).length)return
    const b=button(t('compareOne'),()=>open(snapshot),'small-link compare-one','cube')
    b.setAttribute('aria-haspopup','dialog')
    line.append(b)
  }
  return {attach,dispose(){active?.abort();if(dialog.open)dialog.close()}}
}
