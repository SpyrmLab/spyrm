// SPDX-License-Identifier: MIT
import {fieldKey,examine} from './field-test.mjs'
import {icons} from './icons.mjs'
import {predict} from './predictor.mjs'
import {selectPair,compare,modelUrl,checkedModel} from './play-models.mjs'
import {translate} from './play-text.mjs'

const $=id=>document.getElementById(id)
const root=document.documentElement, message=$('message'), dataset=$('dataset')
const isStatic=root.hasAttribute('data-static')
const language=$('language'),theme=$('theme')
const dark=matchMedia('(prefers-color-scheme:dark)')
const t=key=>translate(language.value,key)
let catalog=[],group,ids=[],cards=[],models=[],sequence=0,controller,expanded=false,previousSample=''
let keys=[],percent,number,notice='loading',rowMap=new Map(),timer
let sheet,examining=false
function updatePalette(){
  const night=theme.value==='dark'||theme.value==='system'&&dark.matches
  root.dataset.theme=night?'dark':'light'
  document.querySelector('meta[name="theme-color"]').content=night?'#060d18':'#f4fafb'
  $('home').querySelector('img').src=night?'/art/spyrm.svg':'/art/spyrm-ink.svg'
}
function updateText(){
  const code=language.value
  root.lang=code==='zh'?'zh-CN':code==='pt'?'pt-BR':code
  percent=new Intl.NumberFormat(root.lang,{style:'percent',maximumFractionDigits:1}).format
  number=new Intl.NumberFormat(root.lang).format
  for(const item of document.querySelectorAll('[data-text]'))item.textContent=t(item.dataset.text)
  document.title='Spyrm · '+t('title')
  $('short').textContent=code==='zh'?'简中':code.toUpperCase()
  for(const id of ['dataset','message','theme','language','lab'])$(id).setAttribute('aria-label',t(id))
  message.placeholder=t('message')
  show(notice)
  if(group){
    for(const [i,option] of Array.from(dataset.options).entries())option.text=t(catalog[i].name)
    $('dataset-name').textContent=t(group.name)
    $('about').textContent=t(group.description)
    renderModels()
    renderResult()
    if(sheet)renderSheet()
  }
}
function show(key){
  notice=key
  $('notice').hidden=!key
  $('notice').firstChild.textContent=key?t(key):''
  $('retry').hidden=!key||key==='loading'
}
function linkSource(){
  const {url,name,license,attribution,repo}=group.source||{}
  $('source').textContent=name||group.name
  if(url&&/^https:\/\//i.test(url)){
    const a=document.createElement('a')
    a.href=url;a.textContent=name||group.name
    a.rel='noopener noreferrer';a.target='_blank'
    $('source').replaceChildren(a)
  }
  $('license').textContent=[repo!==name&&repo,license,attribution].filter(Boolean).join(' · ')
}
const samples=()=>[...new Set([group.sample,...(group.samples||[])].filter(s=>typeof s==='string'&&s.trim()&&s.length<=512))]
function chooseGroup(){
  group=catalog.find(g=>g.id===dataset.value)
  const keep=message.value&&message.value!==previousSample
  previousSample=samples()[0]||''
  if(!keep)message.value=previousSample
  $('sample').hidden=!samples().length
  $('dataset-name').textContent=t(group.name)
  $('about').textContent=t(group.description)
  linkSource()
  ids=selectPair(group.models)
  expanded=false
  loadModels()
}
function renderModels(){
  $('models').replaceChildren()
  $('weights').replaceChildren()
  $('graph').replaceChildren()
  rowMap.clear()
  $('distribution').classList.toggle('single',ids.length===1)
  cards=ids.map((id,side)=>{
    const slot=side?'B':'A'
    const item=group.models.find(m=>m.id===id)
    const article=$('column').content.firstElementChild.cloneNode(true)
    const select=article.querySelector('select')
    article.querySelector('.letter').textContent=slot
    const name=m=>[m.actor,t(m.mode),m.cycle?'#'+m.cycle:m.name].filter(Boolean).join(' · ')
    const title=m=>name(m)+(group.models.filter(n=>name(m)===name(n)).length>1?' · '+m.id.slice(0,6):'')
    for(const m of group.models)select.add(new Option(title(m)+(m.champion?" ✓":""),m.id))
    select.value=id
    select.setAttribute('aria-label',t('model')+' '+slot)
    if(item.cycle)select.title=t('cycle')+' '+number(item.cycle)
    select.onchange=()=>{
      const next=ids.slice()
      if(ids.includes(select.value))next.reverse()
      else next[side]=select.value
      ids=selectPair(group.models,next,side)
      loadModels()
      cards[side].querySelector('select').focus({preventScroll:true})
    }
    select.disabled=group.models.length===1
    select.parentElement.classList.toggle('single',select.disabled)
    const nameEl=article.querySelector('.model-name')
    nameEl.textContent=title(item)
    if(item.cycle){
      // Keep the cycle number with the side indicator on narrow screens.
      const badge=document.createElement('span'),short=document.createElement('span')
      badge.className='cycle-label'
      badge.textContent='#'+item.cycle
      badge.title=t('cycle')+' '+number(item.cycle)
      article.querySelector('.picker').insertBefore(badge,select.parentElement)
      short.className='short-name'
      short.textContent=title(item).replace(' · #'+item.cycle,'')
      nameEl.after(short)
    }
    article.querySelector('.metric').textContent=(item.champion?t('selected')+' · ':'')+
      t('validation')+' '+(item.total?number(item.correct)+'/'+number(item.total)+' · '+percent(item.correct/item.total):'—')
    $('models').append(article)
    const links=$('export').content.firstElementChild.cloneNode(true)
    links.querySelector('span span').textContent=t('download')+' '+slot
    links.querySelectorAll('a').forEach((link,i)=>{
      link.href=modelUrl(id,i?'weights':'app',isStatic)
      link.download='spyrm-'+id.slice(0,10)+(i?'.json':'.html')
      link.setAttribute('aria-label',t('download')+' '+slot+' · '+link.textContent)
    })
    if(!isStatic){
      const open=document.createElement('a')
      open.href='/library#model='+id
      open.textContent='Library ↗'
      open.setAttribute('aria-label','Echo Library · '+slot)
      links.append(open)
    }
    $('weights').append(links)
    return article
  })
  icons()
}
const label=value=>value==='oos'?t('review'):value.replaceAll('_',' ')
// Break imported names at word boundaries. Keep the route value intact in
// the model, exports and case comparisons, even on a narrow touch screen.
function showRoute(node,value){
  const words=(value?label(value):'—').split(/(?<=[a-z0-9])(?=[A-Z])/)
  node.replaceChildren(words[0])
  for(const word of words.slice(1))node.append(document.createElement('wbr'),word)
  if(value)node.title=value
  else node.removeAttribute('title')
}
function renderResult(){
  clearTimeout(timer)
  $('length').textContent=message.value.length+' / 512'
  const text=message.value.trim()
  const ok=text&&models.length&&message.value.length<=512
  const {list,results}=ok?compare(text,models,predict):{list:[],results:[]}
  cards.forEach((article,i)=>{
    const r=results[i]
    showRoute(article.querySelector('.prediction'),r?.route)
    article.querySelector('.detail').textContent=r?
      (r.features?percent(r.score)+' '+t('score'):t('unseen'))+' · '+t('cut')+' '+percent(models[i].cut):''
  })
  $('distribution').hidden=!ok
  $('verdict').textContent=!ok?t(notice||(models.length?'message':'loading')):results.length===1?t('one'):
    t(results[0].route===results[1].route?'agree':'differ')
  if(!ok)return
  const graph=$('graph')
  // Keep each label's bar mounted so keystrokes only alter transforms.
  for(const [i,entry] of list.entries()){
    let row=rowMap.get(entry.label)
    if(!row){
      row=document.createElement('li')
      const text=document.createElement('strong')
      showRoute(text,entry.label)
      const parts=['span','i','i','span'].map(tag=>document.createElement(tag))
      row.append(...parts.slice(0,2),text)
      if(models.length===2)row.append(...parts.slice(2))
      rowMap.set(entry.label,row)
    }
    if(graph.children[i]!==row)graph.insertBefore(row,graph.children[i]||null)
    row.hidden=i>=4&&!expanded
    entry.scores.forEach((score,index)=>{
      row.children[index?4:0].textContent=score===null?'—':percent(score)
      row.children[index?3:1].style.setProperty('--score',score||0)
    })
  }
  $('expand').hidden=list.length<=4
  $('expand').textContent=expanded?t('less'):t('more')+' ('+number(list.length)+')'
  $('expand').setAttribute('aria-expanded',String(expanded))
}
async function request(url,signal){
  const res=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
  if(!res.ok)throw Error('Unavailable')
  return res.json()
}
async function loadModels(){
  const step=++sequence
  sheet=null
  examining=false
  $('run-field').hidden=true
  $('field-results').hidden=true
  $('field-details').open=false
  controller?.abort()
  controller=new AbortController()
  const {signal}=controller
  const cancel=setTimeout(()=>{if(step===sequence)controller.abort()},35000)
  const reusable=new Map(models.map((model,i)=>[keys[i],model]))
  models=[]
  show(null);renderModels();renderResult()
  $('verdict').textContent=t('loading')
  $('compare').setAttribute('aria-busy','true')
  try{
    const pair=await Promise.all(ids.map(id=>reusable.get(id)||request(modelUrl(id,null,isStatic),signal)))
    if(step!==sequence)return
    keys=ids.slice()
    models=pair.map((m,i)=>checkedModel(m,group.models.find(item=>item.id===ids[i]),group.labels))
    $('run-field').disabled=false
    $('run-field').hidden=!fieldKey(group)
    renderResult()
  }catch{
    if(step!==sequence)return
    models=[]
    show('failed');renderResult()
  }finally{
    clearTimeout(cancel)
    if(step===sequence)$('compare').removeAttribute('aria-busy')
  }
}
function renderSheet(){
  const box=$('field-results'),cases=$('test-cases'),counts=$('counts')
  function line(node,values,hits=[]){
    const row=document.createElement('div')
    for(const [index,value] of values.entries()){
      const el=document.createElement('span')
      el.textContent=value
      if(hits[index]===false)el.className='miss'
      row.append(el)
    }
    node.append(row)
  }
  const cols=sheet.checkpoints
  box.classList.toggle('solo',cols.length===1)
  $('field-title').textContent=sheet.edition.toUpperCase()+'  /  '+t(group.name)
  cases.replaceChildren()
  counts.replaceChildren()
  line(counts,['',...cols.map((c,i)=>(i?'B':'A')+' · '+t(c.mode))])
  for(const [key,attr,total] of [['correctCount','correct','total'],['known','routed','inScope'],['falseForwards','falseForwards','outside']]){
    line(counts,[t(key),...cols.map(c=>number(c[attr])+' / '+number(sheet[total]))])
  }
  for(const item of sheet.cases){
    line(cases,[item.text,...item.routes.map((v,i)=>(i?'B':'A')+' '+(v===item.expected?'✓ ':'× ')+label(v))],
      [true,...item.routes.map(v=>v===item.expected)])
    const target=document.createElement('small')
    target.textContent=t('expected')+' · '+label(item.expected)
    cases.lastChild.firstChild.append(target)
  }
  box.hidden=false
}
$('run-field').onclick=async()=>{
  if(!models.length||examining)return
  const step=sequence
  examining=true
  $('run-field').disabled=true
  try{
    const result=await examine(fieldKey(group),models,predict)
    if(step!==sequence)return
    sheet=result
    renderSheet()
    const el=$('field-results')
    el.focus({preventScroll:true})
    el.scrollIntoView({block:'nearest',behavior:document.body.classList.contains('calm')||matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  }catch{if(step===sequence)show('failed')}
  finally{if(step===sequence){examining=false;$('run-field').disabled=false}}
}
$('save-field').onclick=()=>{
  if(!sheet)return
  const file=new Blob([JSON.stringify(sheet,null,2)+'\n'],{type:'application/json'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(file)
  a.download='spyrm-'+sheet.edition+'-'+sheet.key+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),15000)
}
let retryTimer,waiting=false,refreshing=false,attempt=0
function retryCatalog(){
  if(!waiting||document.hidden)return
  clearTimeout(retryTimer)
  retryTimer=setTimeout(refresh,Math.min(30000,2000*2**Math.max(0,Math.min(4,attempt++-3))))
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)clearTimeout(retryTimer)
  else if(waiting)refresh()
})
async function refresh(){
  if(refreshing)return
  refreshing=true
  clearTimeout(retryTimer)
  waiting=false
  const previous=dataset.value||new URLSearchParams(location.search).get('dataset')
  $('lab').hidden=isStatic
  $('shelf-link').hidden=isStatic
  $('home').href=isStatic?'#home':'/'
  if(!attempt)show('loading')
  else $('retry').hidden=true
  $('workbench').hidden=true
  try{
    const data=await request(isStatic?'/data/index.json':'/api/playground',AbortSignal.timeout(30000))
    $('pass-link').hidden=isStatic
    $('train-own').hidden=isStatic
    $('lab').hidden=isStatic
    $('home').href=$('lab').hidden?'#home':'/'
    if(!isStatic&&data.pending===true){
      waiting=true
      show('preparing')
      return retryCatalog()
    }
    attempt=0
    catalog=data.datasets.filter(g=>g.models.length)
    if(!catalog.length)return show('empty')
    dataset.replaceChildren(...catalog.map(g=>new Option(t(g.name),g.id)))
    if(catalog.some(g=>g.id===previous))dataset.value=previous
    $('workbench').hidden=false
    chooseGroup()
  }catch{
    if(attempt){waiting=true;retryCatalog()}
    show('failed')
  }finally{refreshing=false}
}
theme.value=globalThis.spyrmPrefs?.read('theme')||'dark'
language.value=globalThis.spyrmPrefs?.read('language')||'en'
if(!language.value)language.value='en'
language.onchange=()=>{globalThis.spyrmPrefs?.write('language',language.value);updateText()}
theme.onchange=()=>{globalThis.spyrmPrefs?.write('theme',theme.value);updatePalette()}
dark.addEventListener('change',updatePalette)
dataset.onchange=chooseGroup
$('expand').onclick=()=>{expanded=!expanded;renderResult()}
$('retry').onclick=()=>{attempt=0;refresh()}
$('sample').onclick=()=>{
  const list=samples()
  previousSample=message.value=list[(list.indexOf(message.value)+1)%list.length]
  renderResult()
}
$('clear').onclick=()=>{message.value='';renderResult();message.focus()}
message.oninput=e=>{
  clearTimeout(timer)
  if(!e.isComposing)timer=setTimeout(renderResult,95)
}
icons();updatePalette();updateText();refresh()
const calm=globalThis.spyrmPrefs?.read('calm')==='1'
document.body.classList.toggle('calm',calm)
document.dispatchEvent(new Event('spyrm-ready'))
if(!calm)
  import('./play-echo.mjs').then(m=>m.mount($('echo'))).catch(()=>{})
