// SPDX-License-Identifier: MIT
import {$,el,option,button,save,fileSize,metrics,worker,request,timeout,streamJob} from './work.mjs'
import {catalog,cachedName,checkHeader,savedModels,storage,partials} from './catalog.mjs'

const localURL=fragment=>location.origin+'/library#'+fragment
const ggufFile=async file=>{
  if(!file||!file.name.toLowerCase().endsWith('.gguf'))throw Error('format')
  checkHeader(new Uint8Array(await file.slice(0,24).arrayBuffer()),file.size)
  return file
}
export function modelView(desk){
  const {t}=desk
  const quotes={key:'quotes',name:t('exact'),type:'quotes'}
  desk.current=quotes
  const installed=new Map([[quotes.key,quotes]])
  const choices=$('choices'),device=$('device'),devices=()=>[option(t('automatic'),'auto'),
    option('WebGPU','gpu'),option('WebGPU + CPU · 8','hybrid'),option('CPU','cpu')]
  let partial=new Map(),router,transfer,browserCapable=false,last='',generation=0,activeDownload
  const controller=$('transfer'),progress=controller.querySelector('progress')
  const cancelWatch=()=>{if(transfer)transfer.abort()}
  controller.querySelector('button').onclick=cancelWatch
  function setStatus(title,ratio){
    controller.querySelector('p').textContent=title
    if(ratio==null)progress.removeAttribute('value')
    else progress.value=ratio
  }
  async function task(title,callback,ms=90000){
    if(desk.locked)return null
    transfer=new AbortController()
    const {signal}=transfer,done=timeout(transfer,ms)
    controller.hidden=false
    setStatus(title)
    desk.lock('transfer')
    try{return await callback(signal)}
    catch(e){if(signal.aborted)desk.notice('stopped');else desk.report(e)}
    finally{
      done();transfer=null;activeDownload=null;controller.hidden=true
      desk.lock('')
    }
  }
  const prefs=globalThis.spyrmPrefs,remember='library.default.v1'
  const desktop=document.documentElement.hasAttribute('data-desktop')
  const shelf='/api/desktop/weights'
  let remembered='',pinning=false
  const preference=()=>desktop?remembered:prefs?.read(remember)
  const stored=m=>({desktop:true,size:m.size})
  const readShelf=async()=>{
    const r=await fetch(shelf,{cache:'no-store'})
    if(!r.ok)throw Error('cacheError')
    return r.json()
  }
  const command=async(action,id)=>{
    const r=await fetch(shelf,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id})})
    if(!r.ok)throw Error('cacheError')
  }
  const discard=async m=>{
    if(desktop)await command('remove',m.id)
    else await (await storage()).removeEntry(cachedName(m))
  }
  function recall(){
    const key=preference()
    if(!desk.restore||!key||desk.locked||desk.current!==quotes||desk.pending||$('question').value||
        $('references').childElementCount||$('transcript').childElementCount||!installed.has(key))return
    const model=installed.get(key)
    if(model.cached||model.type==='native')change(key)
  }
  $('pin-choice').onchange=async()=>{
    const m=desk.current
    if(desk.locked||pinning||!canPin(m))return
    const key=$('pin-choice').checked?m.key:''
    if(desktop){
      $('pin-choice').disabled=pinning=true
      try{await command('pin',key);remembered=key}
      catch{desk.notice('cacheError')}
      finally{pinning=false}
    }else prefs?.write(remember,key)
    state()
  }
  const canPin=m=>!m.adapter&&(m.cached||m.type==='native')
  const canQueue=m=>!m.span&&['native','browser'].includes(m.type)&&!!desk.pending
  function change(key,page,allowAnswer=false){
    if(desk.locked||!installed.has(key))return
    const m=installed.get(key)
    desk.restore=false
    const answer=allowAnswer&&canQueue(m)&&desk.pending===$('question').value.trim()
    if(m!==desk.current){
      desk.current=m
      desk.compute.unload();last=''
      desk.chat?.clear()
    }
    if(page)desk.show(page)
    redraw()
    desk.sync()
    if(answer)$('ask').requestSubmit()
    if(page==='chat'&&$('library-desk').getBoundingClientRect().top<0)$('conversation').scrollIntoView({block:'nearest'})
  }
  choices.onchange=()=>{
    if(choices.value==='more')desk.show('models')
    else change(choices.value)
    choices.value=desk.current.key
  }
  $('settings').onclick=()=>desk.show('models')
  $('back-chat').onclick=()=>desk.show('chat')
  $('edit-draft').onclick=()=>{desk.show('chat');$('question').focus()}
  $('unload').onclick=()=>{desk.compute.unload();last='';desk.sync()}
  device.onchange=()=>{
    const model=desk.current
    if(model.type==='native'||model.type==='browser'){
      model.device=device.value
      desk.compute.unload();last=''
    }else browserDefault=device.value
    redraw()
    desk.sync()
  }
  let browserDefault='auto'
  function renderDevices(){
    const m=desk.current
    if(m.type==='native'){
      if(m.engine)device.replaceChildren(option(m.engine,m.device))
      else device.replaceChildren(...desk.lab.devices.map(d=>option(d.name,d.id)))
    }else if(m.type==='router')device.replaceChildren(option('CPU','cpu'))
    else device.replaceChildren(...devices())
    device.value=m.device||browserDefault
    $('device-label').textContent=device.selectedOptions[0]?.textContent||t('automatic')
    $('gpu-detected').textContent=m.type==='native'?t('onDisk')+' · '+m.name:m.type==='router'?t('router'):browserCapable?t('webgpu'):t('cpuOnly')
  }
  function state(){
    const locked=desk.locked
    for(const id of ['choices','settings','open-gguf','open-router','open-lora','remove-adapter','back-chat','unload',
      'open-card','starter-card','raw-prompt','consent'])$(id).disabled=locked
    for(const el of document.querySelectorAll('.cards button,#champions button,#saved-adapters button'))el.disabled=locked
    $('draft-ready').hidden=!desk.pending
    $('pin-model').hidden=!canPin(desk.current)
    $('pin-choice').checked=preference()===desk.current.key
    $('pin-choice').disabled=pinning||locked
    $('edit-draft').disabled=locked
    device.disabled=locked||device.options.length<=1
    $('unload').hidden=!desk.compute.runtime
    $('metrics').textContent=last
    $('card-tools').hidden=!router
    $('no-card').hidden=!!router
    const allow=router&&$('consent').checked&&!locked
    $('save-card').disabled=$('share-file').disabled=!allow
    $('card-url').disabled=!allow||!router?.code
    $('card-help').hidden=!router||!!router.code
    $('model-caption').textContent=desk.current.name+(desk.current.adapter?' + LoRA':'')
    choices.value=desk.current.key
  }
  function measure(answer){
    last=metrics(answer)
    $('metrics').textContent=last
    $('unload').hidden=!desk.compute.runtime
  }
  function tile(name,detail,active){
    const node=el('article','model'+(active?' active':''))
    node.append(el('strong','',name),el('span','file-tag',detail))
    return node
  }
  function credits(m,node){
    const detail=el('details'),link=el('a','',m.repo+' ↗')
    link.href='https://huggingface.co/'+m.repo+'/tree/'+m.revision
    link.target='_blank';link.rel='noopener noreferrer'
    detail.append(el('summary','',m.license+' · SHA-256'),link,el('code','',m.sha))
    const a=el('a','',t('manual')+' ↗')
    a.href=m.url;a.target='_blank';a.rel='noopener noreferrer'
    detail.append(a)
    node.append(detail)
  }
  function redraw(){
    quotes.name=t('exact')
    const here=$('installed'),store=$('catalog')
    choices.replaceChildren()
    here.replaceChildren()
    for(const [key,m] of installed){
      const active=m===desk.current
      const hint=m.type==='quotes'?t('noDownload'):m.type==='router'?t('router')+' · '+fileSize(m.file.size):
        m.type==='browser'?'GGUF · '+fileSize(m.spec.file.size)+(m.cached?'':' · '+t('tab')):t('onDisk')+(m.span?' · '+t('spanOnly'):m.tuned||m.reader?' · LoRA':'')
      choices.add(option(m.name+(m.type==='native'?' · '+t('onDisk'):m.type==='browser'?' · GGUF':''),key))
      const node=tile(m.name,hint,active)
      if(m.catalog)credits(m.catalog,node)
      const line=el('div','actions')
      line.append(button(canQueue(m)?t('answerNow'):active?t('selected'):t('use'),()=>change(key,'chat',true),'outline',active?'check':'arrow'))
      if(m.type==='browser'||m.type==='router')line.append(button(t(m.cached?'deleteCache':'remove'),()=>remove(key),'small-link'))
      node.append(line)
      here.append(node)
    }
    choices.add(option(t('choose')+'…','more'))
    choices.value=desk.current.key
    store.replaceChildren()
    for(const m of catalog){
      const node=tile(m.name,m.quant+' · '+fileSize(m.size))
      node.id='weight-'+m.id;node.tabIndex=-1
      const hint=({smol135:'smallest',smol360:'smolPlus',qwen05:'readerModel',qwen06:'multiModel'})[m.id]||'bigModel'
      node.append(el('span','model-guidance',t(hint)))
      credits(m,node)
      const saved=installed.has('saved-'+m.id)
      const actions=el('div','actions')
      const n=partial.get(m.id)
      actions.append(saved?button(t(desk.pending?'answerNow':'use'),()=>change('saved-'+m.id,'chat',true),'outline','check'):
        button(n?t(desk.pending?'resumeAnswer':'resume')+' · '+fileSize(n):t(desk.pending?'fetchAnswer':'download'),()=>download(m),'outline','down'))
      if(n&&!saved)actions.append(button(t('remove'),async()=>{
        if(desk.locked)return
        try{await discard(m);partial.delete(m.id);redraw()}
        catch{desk.notice('cacheError')}
      },'small-link'))
      node.append(actions)
      store.append(node)
    }
    $('open-lora').hidden=desk.current.type!=='browser'
    $('attached').hidden=!desk.current.adapter
    $('adapter-status').textContent=desk.current.adapter?.name||''
    $('raw-prompt').checked=!!desk.current.raw
    $('train-adapter').hidden=!desk.lab.local
    renderDevices();renderShare()
    state()
  }
  function renderShare(){
    if(router){
      const {info,file}=router
      const box=$('card-info')
      box.replaceChildren(el('strong','',info.labels.join(' · ')),el('p','',info.mode+' · '+fileSize(file.size)+' · '+info.parameters+' '+t('parameters')))
      if(info.source)box.append(el('p','',Object.values(info.source).join(' · ')))
      box.append(el('code','','SHA-256 '+info.sha))
      $('share-file').hidden=!navigator.canShare?.({files:[file]})
      $('card-help').textContent=t('largeCard')
    }
    const box=$('saved-adapters')
    box.replaceChildren()
    for(const m of installed.values()){
      if(m.tuned&&m.type==='native'){
        const a=el('a','small-link',m.name+' ↓ ZIP')
        a.href='/api/generative/export?id='+encodeURIComponent(m.id)
        a.download='spyrm-adapter.zip'
        box.append(a)
      }
      if(m.adapter)box.append(button(m.adapter.name,()=>save(m.adapter),'outline','down'))
    }
    $('checkpoints').hidden=!box.childElementCount
  }
  async function remove(key){
    if(desk.locked)return
    const m=installed.get(key)
    if(!m)return
    if(m.cached){
      try{await discard(m.catalog)}
      catch(e){if(e.name!=='NotFoundError')return desk.notice('cacheError')}
    }
    if(m===router){
      m.worker.terminate();router=null
      $('card-info').replaceChildren()
      $('consent').checked=false
    }
    if(preference()===key){if(desktop)remembered='';else prefs?.write(remember,'')}
    installed.delete(key)
    if(m===desk.current)change('quotes')
    else redraw()
  }
  function register(file,known,session=false){
    const key=known?'saved-'+known.id:'local-'+(++generation)
    installed.set(key,{type:'browser',key,name:known?.name||file.name.slice(-100),catalog:known,cached:!!known&&!session,
      spec:{file,id:known?.id||'custom'},device:desk.current.type==='browser'?desk.current.device:browserDefault})
    return key
  }
  async function download(m){
    if(desk.locked)return
    const result=await task(m.name,async signal=>{
      if(desktop){
        await streamJob({action:'get',id:m.id},signal,d=>{
          setStatus(m.name+' · '+fileSize(d.bytes)+' / '+fileSize(m.size),d.bytes/m.size)
        },shelf)
        return {file:stored(m)}
      }
      const w=worker('download')
      activeDownload=w
      const abort=()=>w.postMessage({cancel:true})
      signal.addEventListener('abort',abort,{once:true})
      const kill=()=>setTimeout(()=>w.terminate(),3000)
      signal.addEventListener('abort',kill,{once:true})
      try{
        const r=await request(w,{id:m.id},d=>!!d.file,d=>{
          if(d.session)return desk.notice('volatile')
          setStatus(m.name+' · '+fileSize(d.bytes)+' / '+fileSize(m.size),d.bytes/m.size)
        },signal)
        return r
      }finally{if(!signal.aborted)w.terminate()}
    },1800000)
    if(result){
      partial.delete(m.id)
      change(register(result.file,m,result.session),'chat',true)
      if(result.session)desk.notice('volatile')
    }else{
      try{partial=desktop?new Map((await readShelf()).partial):await partials()}
      catch{desk.notice('cacheError')}
      redraw()
      if(partial.has(m.id))desk.notice('paused')
    }
  }
  function pick(id,handler){
    const input=$(id)
    input.onchange=async()=>{
      const file=input.files?.[0]
      input.value=''
      if(file&&!desk.locked)try{await handler(file)}catch(e){desk.report(e)}
    }
    return ()=>input.click()
  }
  $('open-gguf').onclick=pick('gguf',async file=>{await ggufFile(file);change(register(file))})
  $('open-lora').onclick=pick('lora',async file=>{
    const m=desk.current
    if(m.type!=='browser')return
    let adapter,base
    if(file.name.toLowerCase().endsWith('.zip')){
      const value=await task(t('verify'),async signal=>{
        const w=worker('adapter')
        try{return await request(w,file,r=>!!r.gguf,undefined,signal)}
        finally{w.terminate()}
      })
      if(!value)return
      adapter=value.gguf;base=value.id
      if((m.catalog&&m.catalog.id!==base)||catalog.find(item=>item.id===base)?.size!==m.spec.file.size)throw Error('wrongBase')
    }else adapter=await ggufFile(file)
    Object.assign(m,{adapter,adapterBase:base,adapterKey:String(++generation),raw:base==='smol135',tuned:base==='smol135'})
    desk.compute.unload()
    desk.chat.clear();last=''
    redraw()
    desk.sync()
  })
  $('raw-prompt').onchange=()=>{
    desk.current.raw=desk.current.tuned=$('raw-prompt').checked
    desk.chat.clear()
    desk.compute.unload()
    desk.sync()
  }
  $('remove-adapter').onclick=()=>{
    for(const k of ['adapter','adapterKey','adapterBase','raw','tuned'])delete desk.current[k]
    desk.compute.unload()
    desk.chat.clear();last=''
    redraw();desk.sync()
  }
  async function card(input,page='chat'){
    const loaded=await task(t('verify'),async signal=>{
      const w=worker('card')
      try{
        if(input.expected){
          const response=await fetch('/api/playground/model?id='+input.expected,{signal})
          if(!response.ok)throw Error('modelMissing')
          input.file=await response.blob()
        }
        const r=await request(w,input,d=>!!d.info,undefined,signal)
        return {...r,worker:w}
      }catch(e){w.terminate();throw e}
    })
    if(!loaded)return
    router?.worker.terminate()
    $('consent').checked=false
    router={...loaded,type:'router',key:'router',name:'Spyrm · '+loaded.info.labels.join(' / '),device:'cpu'}
    installed.set('router',router)
    change('router',page)
  }
  const openCard=pick('router',file=>card({file},desk.page==='share'?'share':'chat'))
  $('open-card').onclick=$('open-router').onclick=openCard
  $('starter-card').onclick=()=>card({starter:true},'share')
  $('consent').onchange=state
  $('save-card').onclick=()=>{if(router&&$('consent').checked)save(router.file)}
  $('share-file').onclick=async()=>{
    if(!router||!$('consent').checked)return
    try{await navigator.share({files:[router.file]})}catch(e){if(e.name!=='AbortError')desk.notice('copyError')}
  }
  $('card-url').onclick=()=>{if(router?.code&&$('consent').checked)desk.copy(localURL('card='+router.code))}
  function updateLab(lab){
    for(const m of lab.models){
      const key='local-'+m.id
      const device=m.span?'span-cpu':m.engine?'llama.cpp':lab.devices.find(d=>d.id===(m.preferred||lab.preferred))?.id||lab.devices[0]?.id||lab.preferred
      installed.set(key,{...m,device,key,type:'native'})
    }
    recall();redraw()
  }
  async function init(){
    try{
      const gpu=await navigator.gpu?.requestAdapter()
      browserCapable=!!gpu&&!gpu.info?.isFallbackAdapter
    }catch{}
    if(desktop){
      const data=await readShelf()
      remembered=data.remember
      partial=new Map(data.partial)
      for(const m of catalog)if(data.saved.includes(m.id))register(stored(m),m)
    }else{
      partial=await partials()
      const saved=await savedModels()
      for(const m of catalog)if(saved.has(m.id))register(saved.get(m.id),m)
    }
    recall();redraw()
  }
  async function gallery(){
    try{
      const r=await fetch('/api/playground',{cache:'no-store'})
      if(!r.ok)return
      const {datasets,pending}=await r.json()
      // A new visitor feed publishes the index only after checking every file.
      if(pending===true){setTimeout(gallery,3000);return}
      for(const d of datasets.slice(0,24)){
        const best=d.models.find(m=>m.champion)
        if(!best||!/^[a-f0-9]{64}$/.test(best.id))continue
        $('champions').append(button(d.name,()=>card({expected:best.id}),'outline','cube'))
      }
      $('published').hidden=!$('champions').childElementCount
      state()
    }catch{/* A visitor may be entirely offline. */}
  }
  redraw()
  init().catch(()=>desk.notice('cacheError'))
  gallery()
  return {updateLab,state,measure,language:redraw,card,available:()=>Array.from(installed.values()),dispose(){cancelWatch();activeDownload?.terminate();router?.worker.terminate()}}
}
