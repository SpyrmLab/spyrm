// SPDX-License-Identifier: MIT
import {$,el,glyph,button,metrics,Search,sentEvidence,worker,request,timeout,issue} from './work.mjs'
import {revisions} from './revisions.mjs'
import {comparison} from './compare.mjs'
import {checkedAnswer} from './evidence.mjs'
import {partAt} from './parts.mjs'
import {limits,extensions} from './extract.mjs'

export function chatView(desk){
  const {t,lang}=desk
  const documents=new Map(),index=new Search()
  const query=$('question'),log=$('transcript'),input=$('documents'),reader=$('reader')
  const working=$('working')
  const compare=comparison(desk,cite,index)
  const tables=revisions(desk,documents,inspect,question=>{
    query.value=question;state();$('ask').requestSubmit()
  })
  $('try-tables').onclick=async()=>{
    if(locked()||documents.size)return
    await ingest(tables.samples(),'samplePair')
    if(documents.size===2){
      $('tbl-col').value=t('sampled');$('tbl-col').onchange()
      $('tbl-op').value='sum';$('tbl-op').onchange()
      tables.action()
    }
  }
  let history=[],sequence=0,batch,job,reading,inside=0
  const sourceList=()=>Array.from(documents.values()).filter(d=>d.active)
  const locked=()=>desk.locked||desk.current?.type==='router'||desk.current?.tuned
  const guide=()=>Array.from(documents.values()).some(d=>d.guide)
  function status(key,more=''){
    working.hidden=!key
    working.lastElementChild.textContent=key?t(key)+(more?' · '+more:''):''
  }
  function resize(){
    query.style.height='auto'
    if(query.value)query.style.height=Math.min(170,query.scrollHeight+2)+'px'
  }
  function clear(){
    history=[]
    log.replaceChildren()
    log.hidden=true
    $('welcome').hidden=false
    status()
    state()
  }
  function state(){
    const m=desk.current
    if(!m)return
    const quotes=m.type==='quotes',router=m.type==='router'
    const scoped=sourceList().length
    $('quota').textContent=documents.size+' / '+limits.files
    $('file-drop').hidden=!!documents.size
    $('remove-all').hidden=!documents.size
    $('remove-all').disabled=desk.locked
    $('add-doc').disabled=locked()||documents.size>=limits.files
    $('shelf').hidden=router||!!m.tuned
    $('pane-chat').classList.toggle('solo',$('shelf').hidden)
    for(const node of $('references').querySelectorAll('button,input'))node.disabled=desk.locked
    $('reset-chat').disabled=desk.locked||!log.childElementCount
    for(const tag of log.querySelectorAll('.check-quote'))if(tag.textContent!==t('checkQuote'))tag.textContent=t('checkQuote')
    for(const b of log.querySelectorAll('.compare-one')){
      b.disabled=desk.locked
      if(b.lastChild.textContent!==t('compareOne'))b.lastChild.textContent=t('compareOne')
    }
    $('kind-title').textContent=t(quotes?'exact':router?'router':m.tuned?'onePrompt':scoped?'grounded':'free')
    $('begin').textContent=t(router?'testRouter':scoped&&!m.tuned?'askFiles':quotes?'begin':'freeTitle')
    $('how').textContent=router?m.info.labels.join(' · '):t(m.tuned?'singleInfo':scoped?'follow':quotes?'how':'freeInfo')
    $('model-link').hidden=!!scoped&&!quotes
    $('example').hidden=router||!!m.tuned||!!scoped&&!guide()||documents.size>0&&!scoped
    $('example').lastElementChild.textContent=t(guide()?'suggest':'openGuide')
    $('privacy-note').textContent=t(m.type==='native'?'nativePrivacy':router?'routeInfo':'tabPrivacy')
    if(!scoped&&documents.size&&!router&&!m.tuned)$('privacy-note').textContent=t('chooseSource')
    query.placeholder=t(router?'classify':scoped&&!m.tuned?'prompt':'message')
    query.maxLength=router?512:1500
    $('length-label').textContent=query.value.length+' / '+query.maxLength
    if(m.span){
      $('kind-title').textContent=t('spanOnly')
      $('begin').textContent=t('askFiles')
      $('how').textContent=t('spanHelp')
      query.placeholder=t('prompt')
    }
    $('token-setting').hidden=router||quotes||!!m.span
    $('budget-label').textContent=$('tokens').value+' '+t('tokens')
    $('tokens').disabled=desk.locked
    $('send').disabled=desk.locked||query.value.length>query.maxLength||!query.value.trim()
    $('send').hidden=!!(job||batch)
    $('cancel-job').hidden=!(job||batch)
    tables.sync()
  }
  function place(r){
    return [r.section,t(r.unit)+' '+r.n].filter(Boolean).join(' · ')
  }
  function inspect(doc,idx,start=0,quote=''){
    if(!documents.has(doc.id))return
    const part=partAt(doc.parts,idx)
    if(!part)return
    const span=1440
    // Use a bounded window even when a file is one very long paragraph.
    const page=Math.floor(start/span),count=Math.ceil(part.text.length/span)
    reading={doc,idx,page,count,span}
    $('source-name').textContent=doc.name
    $('source-place').textContent=place(part)+'  ·  '+(idx+1)+' / '+doc.parts.length+(count>1?'  ·  '+(page+1)+' / '+count:'')
    $('previous').disabled=!idx&&!page
    $('next').disabled=idx===doc.parts.length-1&&page===count-1
    const view=$('source-view')
    view.replaceChildren()
    let current
    for(let i=Math.max(0,idx-2);i<=Math.min(doc.parts.length-1,idx+2);i++){
      const p=partAt(doc.parts,i),node=el('p')
      node.dir='auto'
      const pivot=i===idx?page*span:i<idx?p.text.length:0
      let from=Math.max(0,pivot-550),to=Math.min(p.text.length,pivot+span+530)
      if(/[\udc00-\udfff]/.test(p.text[from]))from--
      if(/[\ud800-\udbff]/.test(p.text[to-1]))to++
      if(i===idx&&/[\udc00-\udfff]/.test(p.text[start]))start--
      if(i===idx){
        current=node
        node.dataset.current=''
        let end=Math.min(to,start+(quote&&p.text.startsWith(quote,start)?quote.length:520))
        if(/[\ud800-\udbff]/.test(p.text[end-1]))end++
        node.append((from?'… ':'')+p.text.slice(from,start),el('mark','',p.text.slice(start,end)),p.text.slice(end,to)+(to<p.text.length?' …':''))
      }else node.textContent=(from?'… ':'')+p.text.slice(from,to)+(to<p.text.length?' …':'')
      view.append(node)
    }
    if(!reader.open)reader.showModal()
    view.scrollTop=Math.max(0,(current.querySelector('mark')||current).getBoundingClientRect().top-view.getBoundingClientRect().top+view.scrollTop-42)
  }
  $('previous').onclick=()=>{
    const {doc,idx,page,span}=reading
    if(page)return inspect(doc,idx,(page-1)*span)
    if(idx)inspect(doc,idx-1,Math.floor((partAt(doc.parts,idx-1).text.length-1)/span)*span)
  }
  $('next').onclick=()=>{
    const {doc,idx,page,count,span}=reading
    if(page+1<count)return inspect(doc,idx,(page+1)*span)
    inspect(doc,idx+1)
  }
  $('close-source').onclick=()=>reader.close()
  reader.onclose=()=>{reading=null;$('source-view').replaceChildren();$('source-name').textContent='';$('source-place').textContent=''}
  function list(){
    const shelf=$('references')
    shelf.replaceChildren()
    for(const doc of documents.values()){
      const row=el('div','source-file')
      const check=el('input')
      check.type='checkbox'
      check.checked=doc.active
      check.setAttribute('aria-label',t('include')+' '+doc.name)
      check.onchange=()=>{doc.active=check.checked;clear()}
      const title=button('',()=>inspect(doc,0),'')
      title.title=doc.name
      const name=el('strong','',doc.name)
      name.dir='auto'
      title.append(name,el('small','',doc.kind.toUpperCase()+' · '+doc.parts.length+' '+t('parts')+(doc.sample?' · '+t('samplePair'):'')))
      const drop=button('',()=>forget(doc.id),'round','x')
      drop.setAttribute('aria-label',t('remove')+' '+doc.name)
      row.append(check,title,drop)
      shelf.append(row)
    }
    state()
  }
  function forget(id){
    if(desk.locked)return
    if(id){
      documents.delete(id)
      if(documents.size)index.w?.postMessage({kind:'remove',id:++index.id,key:id})
    }else documents.clear()
    if(!documents.size)index.close()
    if(reader.open)reader.close()
    desk.compute.unload()
    input.value=''
    clear();list()
  }
  async function ingest(files,demo=false){
    if(locked()||!files.length)return
    const existing=[...documents.values()]
    if(files.length+existing.length>limits.files||[...files,...existing].reduce((n,f)=>n+f.size,0)>limits.bytes){
      desk.notice('size')
      return
    }
    batch=new AbortController()
    const {signal}=batch
    desk.lock('file')
    const failures=[]
    let changed=false
    try{
      for(const file of files){
        const id='source'+(++sequence)
        let extractor
        const end=timeout(batch,90000)
        try{
          signal.throwIfAborted()
          if(existing.some(d=>!demo&&d.name===file.name&&d.size===file.size&&d.modified===file.lastModified))throw Error('duplicate')
          status('reading',file.name)
          extractor=worker('extract')
          const {doc}=await request(extractor,file,r=>!!r.doc,r=>{
            if(r.page)status('reading',r.page+' / '+r.total)
          },signal)
          extractor.terminate()
          if(doc.chars+[...documents.values()].reduce((n,d)=>n+d.chars,0)>limits.allChars)throw Error('size')
          status('indexing',doc.name)
          doc.id=id
          await index.call({kind:'add',doc},signal)
          if(doc.tables)doc.tables=doc.tables.map(({labels})=>({labels}))
          Object.assign(doc,{active:true,guide:demo===true,sample:demo==='samplePair',size:file.size,modified:file.lastModified})
          existing.push(doc)
          documents.set(id,doc)
          if(doc.blank)failures.push(doc.name+' · '+doc.blank+' '+t('noText'))
          changed=true
          list()
        }catch(e){
          if(signal.aborted){
            index.w?.postMessage({id:++index.id,kind:'remove',key:id})
            failures.push(t('stopped'))
            break
          }
          const reason=issue(e,'format')
          failures.push(file.name+' · '+t(Object.hasOwn(desk.words,reason)?reason:'format'))
        }finally{end();extractor?.terminate()}
      }
    }finally{
      batch=null
      status()
      if(changed)clear()
      desk.lock('')
      $('import-notes').textContent=failures.join('\n')
      list()
      if(changed&&demo===true)askGuide()
    }
  }
  function askGuide(){
    query.value=t('sampleQ')
    state()
    $('ask').requestSubmit()
  }
  $('example').onclick=()=>{
    if(desk.locked)return
    if(guide())return askGuide()
    const text=['guide1','guide2','guide3','guide4'].map(k=>t(k)).join('\n\n')
    ingest([new File([text],'Spyrm · '+t('guide')+'.md',{type:'text/markdown'})],true)
  }
  $('remove-all').onclick=()=>{forget();$('import-notes').textContent=''}
  input.accept=extensions.map(s=>'.'+s).join(',')
  $('format-list').textContent=extensions.map(s=>s.toUpperCase()).join(' · ')
  $('add-doc').onclick=()=>input.click()
  $('model-link').onclick=()=>desk.show('models')
  input.onchange=()=>{const files=Array.from(input.files);input.value='';ingest(files)}
  for(const event of ['dragenter','dragover','dragleave','drop'])window.addEventListener(event,e=>{
    if(!e.dataTransfer?.types?.includes('Files'))return
    e.preventDefault()
    if(locked()||desk.page!=='chat')return
    if(event==='drop'){inside=0;ingest(Array.from(e.dataTransfer.files))}
    if(event==='dragenter')inside++
    if(event==='dragleave')inside=Math.max(0,inside-1)
    document.body.classList.toggle('drag',inside>0)
  })
  const bottom=()=>{log.scrollTop=log.scrollHeight}
  function addTurn(question){
    const turn=el('article','turn')
    const name=el('div','kind',desk.current.name+(desk.current.adapter?' + LoRA':''))
    const eye=el('img')
    eye.src='/art/eyes.svg';eye.alt=''
    name.prepend(eye)
    turn.append(el('p','mine',question),name)
    log.append(turn)
    while(log.childElementCount>20)log.firstElementChild.remove()
    log.hidden=false
    $('welcome').hidden=true
    bottom()
    return turn
  }
  function cite(turn,refs,indices=[],answer='',onlyUsed=false){
    for(const [i,r] of refs.entries()){
      if(onlyUsed&&!indices.includes(i))continue
      const f=documents.get(r.id)
      if(!f)continue
      const b=button('',()=>inspect(f,r.index,r.start,r.quote),'citation')
      const title='['+(i+1)+'] '+r.name+' · '+place(r)
      const quote=el('span','',r.quote)
      if(indices.includes(i)){
        b.dataset.cited=''
        const phrase=answer.replace(/[.!?。]$/,'').trim()
        const at=r.quote.toLowerCase().indexOf(phrase.toLowerCase())
        if(at!==-1&&phrase.length&&phrase.length<r.quote.length-1){
          const end=at+phrase.length
          quote.replaceChildren(r.quote.slice(0,at),el('mark','',r.quote.slice(at,end)),r.quote.slice(end))
        }
      }
      b.append(el('strong','',title+' ↗'),quote)
      turn.append(b)
    }
  }
  async function ask(e){
    e.preventDefault()
    const question=query.value.trim()
    if(!question||desk.locked||question.length>query.maxLength)return
    const model=desk.current
    const scope=model.type==='router'||model.tuned?[]:sourceList().map(d=>d.id)
    if(model.span&&!scope.length){
      desk.notice('chooseSource')
      $('add-doc').focus()
      return
    }
    if(model.type==='quotes'&&!documents.size){
      desk.pending=question
      desk.show('models')
      desk.models.language()
      $('draft-ready').focus()
      return
    }
    if(!scope.length&&!model.tuned&&model.type!=='router'&&documents.size){
      desk.notice('chooseSource')
      $('add-doc').focus()
      return
    }
    desk.pending=''
    job=new AbortController()
    const {signal}=job
    const deadline=timeout(job,240000)
    query.value='';resize()
    desk.lock('chat')
    const turn=addTurn(question)
    const context=history.slice(),limit=+$('tokens').value,language=lang.value
    let refs=[],text='',answer,info,indices=[],warning='',receipt=''
    const stream=el('p','transient')
    stream.setAttribute('aria-hidden','true')
    const begin=performance.now()
    try{
      if(scope.length){
        status('finding')
        const r=await index.call({kind:'ask',question,options:{scope,prior:history.at(-1)?.question,focus:history.at(-1)?.ids}},signal)
        if(r.table){
          receipt=tables.render(turn,r.table)
          history=[]
          return
        }
        refs=r.references
        if(!refs.length)warning=t('noEvidence')
      }
      if(model.type!=='quotes'&&!warning){
        status('loading')
        const step=value=>{
          if(value.stage)status(value.stage,value.total?Math.floor(value.bytes/value.total*100)+'%':'')
          if(!value.partial)return
          if(refs.length){status('checking',value.tokens?value.tokens+' '+t('tokens'):'');return}
          const follow=log.scrollHeight-log.scrollTop-log.clientHeight<68
          if(!stream.isConnected)turn.append(stream)
          stream.textContent=value.partial
          if(follow)bottom()
        }
        answer=await desk.compute.answer(model,{question,lang:language,references:refs,history:context,signal,limit,step})
        info=metrics(answer)
        desk.models.measure(answer)
        if(model.type==='router'){
          text=answer.route==='oos'?t('hold'):answer.route
          info=answer.features?t('score')+' '+Math.round(answer.score*100)+'% · '+t('threshold')+' '+Math.round(model.info.cut*100)+'%':t('unseen')
        }else{
          const eligible=checkedAnswer(answer.text,sentEvidence(model,refs),question)
          if(eligible){text=eligible.text;indices=eligible.indices}
          else warning=t(answer.reason==='abstain'?'notFoundSpan':'unverified')
          if(answer.reason==='length')warning=(warning?warning+' · ':'')+t('truncated')
        }
      }
      if(text||refs.length){
        history.push({question,text,ids:refs.map(r=>r.id)})
        history=history.slice(-5)
      }
    }catch(err){
      const key=signal.aborted?'stopped':issue(err,'loadError')
      warning=t(Object.hasOwn(desk.words,key)?key:'loadError')
      if(!query.value)query.value=question
      resize()
    }finally{
      stream.remove()
      if(text&&refs.length)turn.append(el('small','source-note check-quote',t('checkQuote')))
      if(text)turn.append(el('p','reply',text))
      if(warning)turn.append(el('p','warn',warning))
      cite(turn,refs,indices,text)
      const endLine=el('div','line')
      endLine.append(el('span','meta',info||Math.round(performance.now()-begin)+' ms'))
      if(receipt||text||refs.length){
        endLine.append(button(t('copy'),()=>desk.copy([receipt,text,...refs.map(r=>r.name+' · '+place(r)+'\n'+r.quote)].filter(Boolean).join('\n\n')),'small-link','copy'))
      }
      if((answer&&model.type!=='router')||(refs.length&&model.type==='quotes'&&!warning)){
        compare.attach(endLine,{model,question,refs,scope,history:context,limit,language,info,text,indices,warning})
      }
      turn.append(endLine)
      job=null;deadline();status();desk.lock('')
      log.scrollTop+=turn.getBoundingClientRect().top-log.getBoundingClientRect().top-8
    }
  }
  query.oninput=()=>{resize();state()}
  query.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229&&!matchMedia('(pointer:coarse)').matches){
      e.preventDefault()
      $('ask').requestSubmit()
    }
  }
  $('ask').onsubmit=ask
  $('tokens').onchange=state
  $('reset-chat').onclick=()=>{if(!desk.locked){clear();desk.compute.unload();query.value='';resize();state()}}
  $('cancel-job').onclick=()=>{batch?.abort();job?.abort()}
  return {state,clear,language:list,dispose(){job?.abort();batch?.abort();compare.dispose();index.close()}}
}
