// SPDX-License-Identifier: MIT
import {editLimit,editShelf,editSource,recipientWarning} from './edit-session.mjs'
import {icon} from './icons.mjs'

// The editor never changes what Studio can continue, replay or evaluate.
export function copyEditor({$,t,ftext,downloadText}){
  const shelf=editShelf()
  const modal=$('edit-dialog'),choose=$('edit-choose'),field=$('edit-text')
  const button=$('edit-copy'),library=$('my-copies')
  const request=$('edit-request'),original=$('edit-before')
  const outcome=$('edit-outcome'),rules=$('edit-rules')
  const changes=$('edit-languages'),passages=$('language-changes')
  let current,active,worker,delay,limit,seq=0,copyId=0
  function warn(id,source,text){
    const name=recipientWarning(source,text)
    $(id).hidden=!name
    ftext(id,name?name+' · '+t('reviewGreeting'):'')
  }
  function buttons(){
    const entries=shelf.list()
    library.hidden=!entries.length
    ftext('copy-number',entries.length)
    button.hidden=!current
    button.querySelector('span').textContent=t(shelf.modified(current)?'openCopy':'editCopy')
  }
  function options(){
    const rows=shelf.list()
    if(!rows.includes(active))rows.unshift(active)
    choose.replaceChildren(...rows.map(item=>{
      const label=t(item.source.task)+' · '+item.number+'  —  '+item.source.prompt.replace(/\s+/gu,' ').slice(0,72)
      return new Option(label,String(item.number),false,item===active)
    }))
    choose.hidden=rows.length<=1
  }
  function stopJob(){
    ++seq
    clearTimeout(delay)
    clearTimeout(limit)
  }
  function stopWorker(){
    worker?.terminate()
    worker=undefined
  }
  function resetLanguages(){
    changes.hidden=true
    changes.open=false
    passages.replaceChildren()
    ftext('switch-count','')
  }
  // WebKit can select an offscreen range without scrolling a textarea.
  // Measure wrapped lines only on a deliberate jump, never on a keystroke.
  function jump(start,end){
    field.focus({preventScroll:true})
    field.setSelectionRange(start,end,'backward')
    field.scrollIntoView({block:'center',behavior:'instant'})
    if(field.scrollHeight<=field.clientHeight)return
    const probe=document.createElement('textarea')
    probe.className='edit-measure'
    probe.inert=true
    probe.dir=field.dir
    probe.style.width=field.offsetWidth+'px'
    probe.value=field.value.slice(0,start)+'X'
    field.after(probe)
    const offset=probe.scrollHeight
    probe.remove()
    const line=parseFloat(getComputedStyle(field).lineHeight)
    field.scrollTop=Math.max(0,offset-2*line-field.clientHeight*.2)
  }
  function showLanguages(items){
    if(!items?.length)return resetLanguages()
    let names
    try{names=new Intl.DisplayNames([document.documentElement.lang],{type:'language'})}catch{}
    const lang=code=>names?.of(code)||code.toUpperCase()
    const fragment=document.createDocumentFragment()
    function passageLink({number,from,to,start,end}){
      const link=document.createElement('button')
      link.type='button'
      const marker=document.createElement('small'),change=document.createElement('span')
      marker.textContent=t('passageNumber')+' '+number
      change.textContent=lang(from)+' → '+lang(to)
      link.append(marker,change)
      link.onclick=()=>jump(start,end)
      return link
    }
    if(items.length<=6){
      fragment.append(...items.map(passageLink))
    }else{
      // Keep a long bilingual text to two tab stops. Choosing a passage
      // leaves focus on the native select until the reader asks to jump.
      const list=document.createElement('select')
      list.setAttribute('aria-label',t('languageChanges'))
      const options=document.createDocumentFragment()
      for(const {number,from,to} of items){
        options.append(new Option(number+' · '+from.toUpperCase()+' → '+to.toUpperCase()))
      }
      list.append(options)
      let current=passageLink(items[0])
      list.onchange=()=>{
        if(list.selectedIndex<0)return
        const next=passageLink(items[list.selectedIndex])
        current.replaceWith(next)
        current=next
      }
      fragment.append(list,current)
    }
    passages.replaceChildren(fragment)
    passages.scrollTop=0
    ftext('switch-count',items.length)
    changes.hidden=false
  }
  function paint(stats,languages){
    showLanguages(languages)
    rules.setAttribute('aria-busy','false')
    const reference=active.source.key.stats
    if(stats&&reference&&active.text===active.source.original){
      // Browser and Node can disagree on boundaries such as the dots
      // in P.S. Keep the actual recording for a completely unchanged copy.
      $('edit-method').hidden=reference.words===stats.words&&
        JSON.stringify(reference.checks)===JSON.stringify(stats.checks)
      stats=reference
    }
    outcome.classList.toggle('warn',!stats||!!stats.failed)
    if(!stats){
      rules.replaceChildren()
      ftext('edit-outcome',t('editFailed'))
      return
    }
    ftext('edit-count',stats.words+' '+t('words')+'  ·  '+stats.chars+' '+t('editCharacters'))
    const n=stats.checks.length
    ftext('edit-outcome',n?(n-stats.failed)+' / '+n+' '+t('checks'):t('editNoChecks'))
    rules.replaceChildren(...stats.checks.slice().sort((a,b)=>Number(a.ok)-Number(b.ok)).map(check=>{
      const row=document.createElement('div')
      row.className='check '+check.ok
      row.innerHTML=icon(check.ok?'check':'x')
      const state=document.createElement('small')
      state.className='check-state'
      state.textContent=t(check.ok?'metCheck':'missedCheck')+' · '
      const name=document.createElement('span'),detail=document.createElement('span')
      name.append(state,t(check.id))
      detail.dir='auto'
      detail.textContent=check.detail
      row.append(name,detail)
      return row
    }))
  }
  function check(){
    stopJob()
    const id=seq
    rules.setAttribute('aria-busy','true')
    warn('edit-greeting',active.source,active.text)
    outcome.classList.remove('warn')
    ftext('edit-count','')
    ftext('edit-outcome',t('editPending'))
    const {text,source}=active
    function finish(stats,languages){
      if(seq!==id||!modal.open)return
      stopJob()
      paint(stats,languages)
    }
    // A slow check on a prior draft must not delay editing, or publish
    // its counts after a new key stroke, draft change or dialog close.
    try{
      if(!worker)worker=new Worker(new URL('./edit-check.mjs',import.meta.url),{type:'module'})
      const mine=worker
      worker.onmessage=({data})=>{if(data.seq===id)finish(data.stats,data.languages)}
      worker.onerror=event=>{
        event.preventDefault()
        if(worker===mine){
          stopWorker()
          finish()
        }
      }
      const {rules,prompt,style}=source
      worker.postMessage({seq:id,text,source:{rules,prompt,style}})
      limit=setTimeout(()=>{if(seq===id){stopWorker();finish()}},5500)
    }catch{stopWorker();finish()}
  }
  function confirm(show){
    $('confirm-drop').hidden=!show
    $('edit-drop').hidden=show||active.text===active.source.original
  }
  function refresh(){
    ++copyId
    ftext('edit-notice','')
    $('edit-limit').hidden=field.value.length<editLimit-500
    $('edit-clipboard').disabled=$('edit-save').disabled=!field.value.trim()
    confirm(false)
  }
  function show(entry){
    active=entry
    resetLanguages()
    field.value=entry.text
    field.style.height=''
    field.setSelectionRange(0,0)
    field.scrollTop=0
    rules.replaceChildren()
    $('edit-method').hidden=true
    request.open=original.open=false
    request.querySelector('p').textContent=entry.source.prompt
    original.querySelector('p').textContent=entry.source.original
    options()
    refresh()
    if(!modal.open)modal.showModal()
    modal.scrollTop=0
    check()
  }
  // Do not silently accept a partial paste if the browser would trim it.
  field.addEventListener('paste',event=>{
    const paste=event.clipboardData?.getData('text/plain').replace(/\r\n?/g,'\n')
    if(paste&&field.value.length+paste.length-(field.selectionEnd-field.selectionStart)>editLimit){
      event.preventDefault()
      ++copyId
      ftext('edit-notice',t('editRange'))
    }
  })
  field.addEventListener('input',()=>{
    if(!active)return
    if(!changes.hidden)resetLanguages()
    shelf.write(active,field.value)
    refresh()
    stopJob()
    // Keep the previous layout while typing. Hide obsolete scores from
    // both assistive technology and the screen until the next result.
    rules.setAttribute('aria-busy','true')
    $('edit-greeting').hidden=true
    ftext('edit-count','')
    ftext('edit-outcome',t('editPending'))
    outcome.classList.remove('warn')
    delay=setTimeout(check,170)
  })
  choose.onchange=()=>{
    const v=shelf.list().find(item=>item.number===Number(choose.value))
    if(v)show(v)
  }
  button.onclick=()=>{if(current)show(shelf.open(current))}
  library.onclick=()=>{if(shelf.list().length)show(shelf.list()[0])}
  $('edit-close').onclick=()=>modal.close()
  $('edit-drop').onclick=()=>{confirm(true);$('edit-keep').focus()}
  $('edit-keep').onclick=()=>{confirm(false);$('edit-drop').focus()}
  $('edit-remove').onclick=()=>{
    shelf.remove(active)
    const next=shelf.list()[0]
    if(next){show(next);$('edit-close').focus()}
    else modal.close()
  }
  $('edit-save').onclick=()=>downloadText(field.value,'spyrm-edit-'+active.source.task+'-'+active.number+'.txt','text/plain',false)
  $('edit-clipboard').onclick=async()=>{
    const job=++copyId
    try{
      await navigator.clipboard.writeText(field.value)
      if(copyId===job)ftext('edit-notice',t('copied'))
    }catch{
      if(copyId===job){
        field.select()
        ftext('edit-notice',t('copyIssue'))
      }
    }
  }
  modal.addEventListener('close',()=>{
    if(modal.open)return
    stopJob()
    stopWorker()
    ++copyId
    field.value=''
    active=null
    resetLanguages()
    rules.replaceChildren()
    choose.replaceChildren()
    request.querySelector('p').textContent=original.querySelector('p').textContent=''
    ftext('edit-greeting','')
    ftext('edit-count','')
    ftext('edit-notice','')
    const returnToDraft=document.activeElement===library&&!shelf.list().length
    buttons()
    if(returnToDraft)(button.hidden?$('main-content'):button).focus()
  })
  for(const event of ['hashchange','pagehide','spyrm-language'])window.addEventListener(event,()=>{
    if(modal.open)modal.close()
  })
  return (result,view)=>{
    current=editSource(result,view)
    warn('review-greeting',current,current?.original)
    buttons()
  }
}
