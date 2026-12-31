// SPDX-License-Identifier: MIT
import {fieldKey,examine} from './field-test.mjs'
import {examinePlaces} from './places-check.mjs'
import {localLabel,sampleTexts} from './play-labels.mjs'
import {guideText} from './play-guide.mjs'
import {icons} from './icons.mjs'
import {predict} from './predictor.mjs'
import {selectPair,compare,modelUrl,checkedModel,placesModel,withPlaces} from './play-models.mjs'
import {translate} from './play-text.mjs'

const $=id=>document.getElementById(id)
const root=document.documentElement, message=$('message'), dataset=$('dataset')
const isStatic=root.hasAttribute('data-static')
const language=$('language'),theme=$('theme')
const dark=matchMedia('(prefers-color-scheme:dark)')
const help=key=>guideText(key,language.value)
const checks=['run-field','check-id','check-en'].map($)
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
  for(const node of document.querySelectorAll('[data-guide]'))node.textContent=help(node.dataset.guide)
  $('shelf-link').title=$('shelf-link').querySelector('span').textContent=help('books')
  $('shelf-link').setAttribute('aria-label',help('books'))
  $('pass-use').hidden=isStatic
  if(code==='id'||code==='en')$('run-field').querySelector('span').textContent=help('field')
  message.placeholder=t('message')
  show(notice)
  if(group){
    for(const [i,option] of Array.from(dataset.options).entries())option.text=t(catalog[i].name)
    $('dataset-name').textContent=t(group.name)
    updateSamples()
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
function samples(){
  const authored=sampleTexts(group,language.value)
  const original=[group.sample,...(group.samples||[])].filter(s=>typeof s==='string'&&s.trim()&&s.length<=512)
  return [...new Set([...authored,...original])]
}
function updateSamples(){
  const places=fieldKey(group)==='places'
  $('pair-samples').hidden=!places
  $('input-hint').textContent=help(places?'places':'input')
  $('sample').querySelector('span').textContent=t('sample')
  if(message.value===previousSample)message.value=previousSample=samples()[0]||''
  $('sample').hidden=!samples().length
  $('about').textContent=t(group.description)
}
function chooseGroup(){
  group=catalog.find(g=>g.id===dataset.value)
  updateSamples()
  $('dataset-name').textContent=t(group.name)
  linkSource()
  ids=selectPair(group.models,fieldKey(group)==='places'?[placesModel.id]:[])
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
    if(item===placesModel){
      const [app,json]=links.querySelectorAll('a')
      app.remove()
      json.href='./places.json'
      json.download='spyrm-places.json'
      json.setAttribute('aria-label',t('download')+' '+slot+' · JSON')
      const guide=document.createElement('a')
      guide.href='https://github.com/SpyrmLab/spyrm/blob/main/docs/places-model.md'
      guide.rel='noopener noreferrer'
      guide.target='_blank'
      guide.textContent='Spyrm · MIT ↗'
      links.append(guide)
    }else links.querySelectorAll('a').forEach((link,i)=>{
      link.href=modelUrl(id,i?'weights':'app',isStatic)
      link.download='spyrm-'+id.slice(0,10)+(i?'.json':'.html')
      link.setAttribute('aria-label',t('download')+' '+slot+' · '+link.textContent)
    })
    if(!isStatic&&item!==placesModel){
      const open=document.createElement('a')
      open.href='/library#model='+id
      open.textContent=help('books')+' ↗'
      open.setAttribute('aria-label',help('books')+' · '+slot)
      links.append(open)
    }
    $('weights').append(links)
    return article
  })
  icons()
}
const label=value=>value==='oos'&&language.value!=='id'?t('review'):localLabel(value,language.value)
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
      (r.features?t('score')+' '+percent(r.score):t('unseen'))+' · '+t('cut')+' '+percent(models[i].cut):''
  })
  $('distribution').hidden=!ok
  const original=language.value==='id'&&message.value&&message.value===previousSample&&!sampleTexts(group,'id').includes(previousSample)
  $('example-origin').hidden=!original
  $('verdict').removeAttribute('aria-label')
  $('verdict').textContent=!ok?t(notice||(models.length?'message':'loading')):results.length===1?t('one'):
    t(results[0].route===results[1].route?'agree':'differ')
  $('action').hidden=!ok
  $('raw').textContent=''
  if(!ok)return
  $('verdict').setAttribute('aria-label',results.map((r,i)=>(i?'B':'A')+' · '+label(r.route)).join(', '))
  const hold=results.some(r=>r.route==='oos')
  const advice=hold?'hold':results.length===1?'single':results[0].route===results[1].route?'verify':'mismatch'
  $('action').textContent=help(advice)
  $('raw').textContent=help('raw')+' · '+results.map((r,i)=>(i?'B':'A')+' = '+r.route).join(' · ')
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
  const res=await fetch(url,{signal,mode:'same-origin',redirect:'error',credentials:'same-origin',referrerPolicy:'no-referrer'})
  if(!res.ok)throw Error('Unavailable')
  return res.json()
}
async function loadModels(){
  const step=++sequence
  sheet=null
  examining=false
  $('run-field').hidden=true
  $('diagnostics').hidden=true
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
    const pair=await Promise.all(ids.map(id=>reusable.get(id)||request(id===placesModel.id?'./places.json':modelUrl(id,null,isStatic),signal)))
    if(step!==sequence)return
    keys=ids.slice()
    models=pair.map((m,i)=>checkedModel(m,group.models.find(item=>item.id===ids[i]),group.labels))
    checks.forEach(button=>{button.disabled=false})
    $('diagnostics').hidden=fieldKey(group)!=='places'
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
    if(node===counts)row.setAttribute('role','row')
    for(const [index,value] of values.entries()){
      const el=document.createElement('span')
      el.textContent=value
      if(node===counts)el.setAttribute('role',!node.childElementCount?'columnheader':index===0?'rowheader':'cell')
      if(hits[index]===false)el.className='miss'
      row.append(el)
    }
    node.append(row)
  }
  const cols=sheet.checkpoints
  box.classList.toggle('solo',cols.length===1)
  const extended=sheet.edition==='places-01'
  const lang=extended?sheet.language:'en'
  const tongue=language.value==='id'?(lang==='en'?'Inggris':'Indonesia'):(lang==='en'?'English':'Indonesian')
  $('field-title').textContent=[sheet.edition.toUpperCase(),t(group.name),number(sheet.total)+' · '+tongue].join(' / ')
  const allHeld=cols.every(c=>c.held===sheet.inScope&&!c.falseForwards&&(!extended||c.ambiguousHeld===sheet.ambiguous))
  $('field-note').textContent=[allHeld?help('allHeld'):'',extended?'':t('fieldHint'),help('limit')].filter(Boolean).join(' ')
  cases.replaceChildren()
  counts.replaceChildren()
  line(counts,[help('measure'),...cols.map((c,i)=>i?'B':'A')])
  cols.forEach((c,i)=>{
    const name=document.createElement('small')
    name.textContent=t(c.mode)
    counts.firstChild.children[i+1].append(name)
  })
  const breakdown=[
    [help('routed'),'routed','inScope'],
    [help('held'),'held','inScope'],
    [help('wrong'),'wrong','inScope']
  ]
  if(extended){
    breakdown.splice(1,0,[help('directions'),'directionsCorrect','directions'])
    breakdown.push([help('ambiguous'),'ambiguousHeld','ambiguous'])
  }
  breakdown.push([help('outside'),'falseForwards','outside'],[t('correctCount'),'correct','total'])
  for(const [name,attr,total] of breakdown){
    line(counts,[name,...cols.map(c=>number(c[attr])+' / '+number(sheet[total]))])
  }
  for(const item of sheet.cases){
    line(cases,[item.text,...item.routes.map((v,i)=>(i?'B':'A')+' '+(v===item.expected?'✓ ':'× ')+label(v))],
      [true,...item.routes.map(v=>v===item.expected)])
    const target=document.createElement('small')
    const kind=item.kind==='ambiguous'?help('ambiguousCase'):item.expected==='oos'?help('outsideCase'):''
    target.textContent=[kind,t('expected'),label(item.expected)].filter(Boolean).join(' · ')
    target.lang=root.lang
    cases.lastChild.firstChild.lang=lang
    cases.lastChild.firstChild.append(target)
  }
  box.hidden=false
}
async function runChecks(lang){
  if(!models.length||examining)return
  const step=sequence
  examining=true
  checks.forEach(button=>{button.disabled=true})
  try{
    const result=lang?await examinePlaces(lang,models,predict):await examine(fieldKey(group),models,predict)
    if(step!==sequence)return
    sheet=result
    renderSheet()
    const el=$('field-results')
    el.focus({preventScroll:true})
    el.scrollIntoView({block:'nearest',behavior:document.body.classList.contains('calm')||matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  }catch{if(step===sequence)show('failed')}
  finally{if(step===sequence){examining=false;checks.forEach(button=>{button.disabled=false})}}
}
$('run-field').onclick=()=>runChecks()
for(const lang of ['id','en']){
  $('check-'+lang).onclick=()=>runChecks(lang)
  $('try-'+lang).onclick=()=>{
    if(fieldKey(group)!=='places')return
    previousSample=message.value=sampleTexts(group,lang)[0]
    renderResult()
    message.focus({preventScroll:true})
  }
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
    catalog=withPlaces(data.datasets.filter(g=>g.models.length),fieldKey)
    dataset.replaceChildren(...catalog.map(g=>new Option(t(g.name),g.id)))
    if(catalog.some(g=>g.id===previous))dataset.value=previous
    else if(new URLSearchParams(location.search).get('example')==='places'){
      const example=catalog.find(g=>fieldKey(g)==='places')
      if(example)dataset.value=example.id
    }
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
  if(!list.length)return
  previousSample=message.value=list[(list.indexOf(message.value)+1)%list.length]
  renderResult()
}
$('clear').onclick=()=>{message.value=previousSample='';renderResult();message.focus()}
message.oninput=e=>{
  previousSample=null
  clearTimeout(timer)
  if(!e.isComposing)timer=setTimeout(renderResult,95)
}
icons();updatePalette();updateText();refresh()
const calm=globalThis.spyrmPrefs?.read('calm')==='1'
document.body.classList.toggle('calm',calm)
document.dispatchEvent(new Event('spyrm-ready'))
if(!calm)
  import('./play-echo.mjs').then(m=>m.mount($('echo'))).catch(()=>{})
