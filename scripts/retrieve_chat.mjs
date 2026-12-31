// SPDX-License-Identifier: MIT
// Optional local WebGPU check. Pass in the GGUF separately. Keep the
// questions, the raw outputs and the document text out of the report.
import {createRequire} from 'node:module'
import {mkdtempSync,rmSync,statSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {catalog} from '../public/library/catalog.mjs'

// Keep only outcomes and time to complete each request. A withheld answer
// and a question with no excerpts are different observations.
export function scoreCatalog(test,empty,languages){
  if(test.id!==empty.id||test.digest!==empty.digest||test.hits.length!==languages.length||
     empty.hits.length!==languages.length||test.backend!=='WebGPU'||empty.backend!=='WebGPU')throw Error('Mismatched trials')
  return {id:test.id,sha:test.digest,items:test.hits.map((h,i)=>{
    const other=empty.hits[i]
    return {lang:languages[i],
      answer:h.exact?'exact':h.span?'span':h.displayed?'other':h.latency!=null?'held':'empty',
      control:other.displayed?'shown':other.latency!=null?'held':'empty',
      located:!!h.correctAvailable,ms:h.latency??null}
  })}
}

export async function measure(model,examples,adapter,recordTimes=false){
  const gguf=resolve(model)
  const spec=catalog.find(m=>m.size===statSync(gguf).size)
  if(!spec)throw Error('Use an exact catalog GGUF. The worker verifies its digest.')
  const api=createRequire(import.meta.url)('playwright-core')
  process.env.SPYRM_AUTONOMY='0'
  const {createLab}=await import('../server.mjs')
  const home=mkdtempSync(join(tmpdir(),'spyrm-doc-check-'))
  const lab=createLab(home,false,undefined,{rooms:false,directory:false})
  let browser
  try{
    lab.server.listen(0,'127.0.0.1')
    await once(lab.server,'listening')
    const origin='http://127.0.0.1:'+lab.server.address().port
    browser=await api.chromium.launch({headless:true,channel:'chrome',args:['--enable-gpu']})
    const page=await browser.newPage({reducedMotion:'reduce',serviceWorkers:'block'})
    await page.route('**/*',route=>{
      const url=new URL(route.request().url())
      if(url.protocol.startsWith('http')&&url.origin!==origin)return route.abort()
      return route.continue()
    })
    await page.goto(origin+'/library')
    const input=await page.evaluateHandle(()=>{
      const el=document.createElement('input')
      el.type='file';el.hidden=true
      document.body.append(el)
      return el
    })
    await input.asElement().setInputFiles(gguf)
    const extra=await page.evaluateHandle(()=>{
      const el=document.createElement('input')
      el.type='file';el.hidden=true
      document.body.append(el)
      return el
    })
    if(adapter)await extra.asElement().setInputFiles(resolve(adapter))
    const report=await page.evaluate(async([input,id,examples,extra,timing])=>{
      const {Compute,sentEvidence}=await import('/library/work.mjs')
      const {checkedAnswer}=await import('/library/evidence.mjs')
      const job=new Compute()
      const model={type:'browser',key:id,spec:{id,file:input.files[0]},device:'gpu'}
      if(extra.files.length){
        const {convertAdapter}=await import('/library/adapter.mjs')
        const a=await convertAdapter(extra.files[0])
        if(a.id!==id||id!=='qwen05')throw Error('The adapter needs the pinned Qwen2.5 0.5B base.')
        model.adapter=a.gguf;model.adapterBase=a.id;model.adapterKey='study'
      }
      const byLanguage={},hits=[]
      try{
        for(const {lang,question,refs,answers} of examples){
          const summary=byLanguage[lang]??={questions:0,located:0,displayed:0,span:0,exact:0}
          const hit={}
          hits.push(hit)
          summary.questions++
          if(!refs.length)continue
          const hasSpan=s=>answers.some(a=>s.toLowerCase().includes(a.toLowerCase()))
          if(refs.some(r=>r.right&&hasSpan(r.quote)))summary.located++
          const start=performance.now()
          const r=await job.answer(model,{question,lang,references:refs,limit:128,signal:AbortSignal.timeout(90000)})
          if(r.runtime.backend!=='WebGPU')throw Error('GPU required')
          const sent=sentEvidence(model,refs)
          if(timing)Object.assign(hit,{latency:Math.round(performance.now()-start),correctAvailable:sent.some(r=>r.right&&hasSpan(r.quote))})
          const shown=checkedAnswer(r.text,sent,question)
          if(!shown)continue
          summary.displayed++;hit.displayed=true
          const valid=shown.indices.some(i=>sent[i].right&&answers.some(a=>
            sent[i].quote.toLowerCase().includes(a.toLowerCase())&&shown.text.toLowerCase().includes(a.toLowerCase())))
          if(!valid)continue
          summary.span++;hit.span=true
          const normalized=s=>s.toLowerCase().trim().replace(/[.!?。]$/,'')
          if(answers.some(a=>normalized(shown.text)===normalized(a))){summary.exact++;hit.exact=true}
        }
      }finally{job.unload()}
      return {byLanguage,hits}
    },[input,spec.id,examples,extra,recordTimes])
    return {id:spec.id,digest:spec.sha,backend:'WebGPU',...report}
  }finally{
    await browser?.close()
    lab.shutdown()
    lab.server.closeAllConnections()
    if(lab.server.listening)await once(lab.server,'close')
    rmSync(home,{recursive:true,force:true})
  }
}
