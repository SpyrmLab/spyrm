// SPDX-License-Identifier: MIT
import {readEvidence,readRetest,metricFor,referenceHash} from './retest.mjs'
import {readCourseRetest} from './retest-course.mjs'

const urls={field:'retest',languages:'languages-retest',notebooks:'notebooks-retest'}
const descriptions={field:'releaseTest',languages:'replayLanguages',notebooks:'replayWriting'}
const selections={
  notebooks:{ok:'bothHits',match:'targetLanguage',loop:'loopFlag',unknown:'undetected'},
  languages:{ok:'targetLanguage',loop:'loopFlag',unknown:'undetected'},
  prose:{ok:'prose',below:'checkBelow',capped:'capped'}
}

// The version check reuses the original Spyrm answers. Keep it apart
// from the 1.3.1 chart and request it only on demand.
export function versionPanel({$,t,put,num,add,join,remember,initial}){
  const fold=$('retest'),retry=$('version-retry'),panel=$('version-data')
  const title=$('version-title'),status=$('version-message')
  const controls=$('version-controls')
  const cache=new Map()
  let key,study,topic,seed,request,failed=false,mode='ok',buttons
  function choose(kind){
    const options=selections[kind]
    if(kind!==buttons){
      buttons=kind
      mode='ok'
      controls.replaceChildren()
      for(const id of Object.keys(options||{})){
        const b=add(controls,'button')
        b.type='button'
        b.dataset.count=id
        b.onclick=()=>{mode=id;draw()}
      }
    }
    controls.hidden=!options
    if(options){
      controls.setAttribute('aria-label',t('compareVersions'))
      for(const b of controls.children){
        b.textContent=t(options[b.dataset.count])
        b.setAttribute('aria-pressed',String(mode===b.dataset.count))
      }
    }
    return options?t(options[mode]):t(kind==='number'?'numeric':kind)
  }
  fold.open=initial
  const active=()=>!fold.hidden&&fold.open
  function close(){
    request?.abort()
    request=null
    failed=false
  }
  function draw(){
    $('first-version').hidden=!active()
    if(!active()){close();return}
    const trial=cache.get(key)
    put('version-note',t(descriptions[key]))
    const loading=!trial&&!failed
    panel.hidden=!trial
    status.hidden=!!trial
    retry.hidden=!failed&&!(document.activeElement===retry&&loading)
    retry.setAttribute('aria-disabled',String(loading))
    if(!trial){
      put('version-message',t(loading?'loading':'dataError'))
      if(loading&&!request)void fetchScores()
      return
    }
    const metric=key==='field'?metricFor(topic):key
    const {rows,gap}=trial(topic,seed)
    const label=choose(metric),stat=mode
    $('version-download').href='/'+urls[key]+'.json'
    $('version-download').download='spyrm-pythia-1.5.0-'+key+'.json'
    put('version-measure',join(t(key==='field'?topic:key+'Study'),label,seed?'Seed '+seed:t('both')))
    const table=$('version-scores')
    table.replaceChildren()
    for(const row of rows){
      const line=add(table,'tr')
      add(line,'th','',row.engine==='Spyrm'?row.engine:'Pythia '+row.engine).scope='row'
      add(line,'td','',num(+row.repeat,1))
      for(const {[stat]:ok,n} of [row.base,row]){
        const value=add(line,'td')
        add(value,'b','',num(ok))
        value.append(' / '+num(n))
      }
    }
    $('version-interval').hidden=!gap||stat!=='ok'
    if(gap&&stat==='ok'){
      const asPoints=v=>num(100*v,1)
      const comparison=t('difference')+' 1.5.0 ('+num(1,1)+')'
      put('version-interval',join(comparison,asPoints(gap.delta)+' '+t('points'),
        t('interval')+' ['+asPoints(gap.low)+', '+asPoints(gap.high)+']'))
    }
    $('version-prose').hidden=metric!=='prose'
  }
  async function fetchScores(reload=false){
    const call=request=new AbortController(),id=urls[key]
    const clock=setTimeout(()=>call.abort(),15000)
    try{
      const response=await fetch('/'+id+'.json',{cache:reload?'reload':'default',signal:call.signal})
      if(!response.ok)throw Error()
      const data=await readEvidence(id,await response.text())
      if(call!==request)return
      const trial=key==='field'?readRetest(data,study):readCourseRetest(key,data,study,referenceHash(key))
      cache.set(key,trial)
    }catch{if(call===request)failed=true}
    finally{clearTimeout(clock)}
    if(call!==request)return
    request=null
    if(cache.has(key)&&document.activeElement===retry)title.focus({preventScroll:true})
    draw()
  }
  function retryLoad(){
    if(!active()||!failed||request)return
    failed=false
    void fetchScores(true)
    draw()
  }
  fold.ontoggle=()=>{
    if(fold.hidden)return
    draw()
    remember()
  }
  // A pointer click in WebKit may leave focus on the surrounding main
  // element. Keep the retry available until completion. Respect a reader
  // who moves elsewhere while the new request is running.
  retry.onclick=()=>{
    retry.focus({preventScroll:true})
    retryLoad()
  }
  addEventListener('online',retryLoad)
  addEventListener('pagehide',close)
  addEventListener('pageshow',e=>{if(e.persisted)draw()})
  return {
    // Keep deep links stable while the selected study is still loading.
    active:()=>fold.open&&Object.hasOwn(urls,key),
    show(name,report,task,value){
      if(name!==key)close()
      key=name
      fold.hidden=!report||!Object.hasOwn(urls,key)
      study=report
      topic=task
      seed=value
      draw()
    }
  }
}
