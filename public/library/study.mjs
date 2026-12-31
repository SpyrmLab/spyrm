// SPDX-License-Identifier: MIT
// Recorded reading checks. No trial executes or downloads a model in this view.
import {catalog} from './catalog.mjs'
import {$,el,button,fileSize,glyph} from './work.mjs'

const languages=['en','id','ko']
const count=(rows,accept)=>rows.filter(accept).length
const median=values=>{
  const sorted=values.sort((a,b)=>a-b),i=Math.floor(sorted.length/2)
  return sorted.length?(sorted.length%2?sorted[i]:(sorted[i-1]+sorted[i])/2):null
}
export function comparison(study,lang='all',sort='exact'){
  if(!(lang==='all'||languages.includes(lang))||!['exact','speed','missing','size'].includes(sort)||
     study.backend!=='Chrome WebGPU'||!Array.isArray(study.rows)||study.rows.length!==catalog.length)throw Error('study')
  const compare={
    exact:(a,b)=>b.exact-a.exact||a.size-b.size,
    missing:(a,b)=>a.replies-b.replies||b.exact-a.exact,
    speed:(a,b)=>a.speed-b.speed||b.exact-a.exact,
    size:(a,b)=>a.size-b.size
  }
  return catalog.map(({id,name,size,sha})=>{
    const row=study.rows.find(m=>m.id===id)
    if(!row||row.sha!==sha||!Array.isArray(row.items)||row.items.length!==72||
       languages.some(l=>count(row.items,r=>r.lang===l)!==24)||
       count(row.items,r=>r.ms!=null)!==65||count(row.items,r=>r.control!=='empty')!==41)throw Error('study')
    for(const r of row.items){
      if(!['exact','span','other','held','empty'].includes(r.answer)||!['empty','held','shown'].includes(r.control)||
         typeof r.located!=='boolean'||(!r.located&&['exact','span'].includes(r.answer))||
         (r.answer==='empty'?r.ms!==null||r.control!=='empty'||r.located:!Number.isSafeInteger(r.ms)||r.ms<0))throw Error('study')
    }
    // Skip exactly one cold request per model, not one per language.
    const first=row.items.find(r=>r.ms!=null)
    const items=row.items.filter(r=>lang==='all'||r.lang===lang)
    const ready=items.filter(r=>r.ms!=null&&r!==first)
    return {id,name,size,n:items.length,
      exact:count(items,r=>r.answer==='exact'),
      removed:count(items,r=>r.control!=='empty'),
      replies:count(items,r=>r.control==='shown'),
      speed:median(ready.map(r=>r.ms))}
  }).sort(compare[sort])
}

export function studyView(desk){
  const {t}=desk
  const panel=$('model-study'),lang=$('study-language'),sort=$('study-order')
  const table=$('study-results'),status=$('study-state'),list=$('study-rows')
  let recording,loading=false
  function value(n,d,color){
    const cell=el('td','study-value '+color)
    cell.append(el('span','',n+' / '+d))
    const bar=el('progress')
    bar.max=d||1;bar.value=n;bar.setAttribute('aria-hidden','true')
    cell.append(bar)
    return cell
  }
  function jump(id){
    const tile=$('weight-'+id)
    if(!tile)return
    tile.focus({preventScroll:true})
    tile.scrollIntoView({block:'center',behavior:'instant'})
  }
  function draw(){
    $('study-language-text').textContent=lang.selectedOptions[0].text
    $('study-order-text').textContent=sort.selectedOptions[0].text
    if(!recording){
      if(!status.hidden)status.textContent=t(loading?'studyLoading':'studyError')
      return
    }
    const rows=comparison(recording,lang.value,sort.value)
    const format=new Intl.NumberFormat(document.documentElement.lang,{maximumFractionDigits:0})
    const headers=table.querySelectorAll('thead th')
    const field=['size','exact','missing','speed'].indexOf(sort.value)
    headers.forEach((header,index)=>{
      if(index===field)header.setAttribute('aria-sort',sort.value==='exact'?'descending':'ascending')
      else header.removeAttribute('aria-sort')
    })
    const entries=[]
    for(const row of rows){
      const tr=el('tr'),name=el('th')
      name.scope='row'
      const visit=button(row.name,()=>jump(row.id),'study-jump')
      visit.setAttribute('aria-label',row.name)
      name.append(visit,el('small','',fileSize(row.size)))
      const latency=format.format(row.speed)+' ms'
      const mobile=el('small','study-mobile-time')
      mobile.append(glyph('history'),el('span','study-time-label',t('studyTime')+' '),latency)
      mobile.title=t('studyTime')
      name.append(mobile)
      const time=el('td','study-time',latency)
      tr.append(name,value(row.exact,row.n,'study-hit'),value(row.replies,row.removed,'study-risk'),time)
      entries.push(tr)
    }
    list.replaceChildren(...entries)
    table.hidden=false
    status.hidden=true
  }
  async function load(){
    if(!panel.open||recording||loading)return
    loading=true
    status.hidden=false
    status.textContent=t('studyLoading')
    try{
      const response=await fetch('/model-study.json',{credentials:'same-origin',signal:AbortSignal.timeout(10000)})
      if(!response.ok)throw Error('study')
      recording=await response.json()
      draw()
    }catch{
      recording=null
      status.textContent=t('studyError')
    }finally{loading=false}
  }
  panel.ontoggle=load
  lang.onchange=sort.onchange=draw
  window.addEventListener('spyrm-language',draw)
  draw()
  if(panel.open)load()
  return async function reveal(){
    panel.open=true
    // On a direct link the empty table can be too close to the bottom to
    // scroll into place. Wait for its height, without moving a reader later.
    const start=performance.now(),initial=window.scrollY
    await load()
    requestAnimationFrame(()=>{
      if(!panel.open||desk.page!=='models'||performance.now()-start>1500)return
      if(Math.abs(window.scrollY-initial)<2||panel.getBoundingClientRect().top>0&&window.scrollY===0)
        panel.scrollIntoView({block:'start',behavior:'instant'})
    })
  }
}
