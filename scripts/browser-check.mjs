// SPDX-License-Identifier: MIT
// Optional release smoke test against the local visitor server. Fresh
// browser contexts, no private lab access and no external network requests.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {examTasks} from '../public/sample-check.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {topics,studies} from '../public/study.mjs'

const languages=['en','es','fr','de','pt','ja','ko','zh','id']

export function verifyPageText(text,place,verifiedReplies=[]){
  // An instructor literally says an ordering is undefined. Only exempt
  // that word within a full reply already matched against the recording.
  for(const reply of new Set(verifiedReplies)){
    if(/\bundefined\b/.test(reply)&&/\p{L}/u.test(reply.replace(/\bundefined\b/g,''))){
      text=text.replace(reply,value=>value.replace(/\bundefined\b/g,''))
    }
  }
  assert.doesNotMatch(text,/\b(?:undefined|NaN)\b|\[object Object\]/,place)
}

async function layout(page,place,verifiedReplies){
  const {excess,text,small}=await page.evaluate(async()=>{
    await document.fonts.ready
    // The transparent selects receive the tap even when the visible
    // globe and sun fit. Measure their targets after the fonts settle.
    const small=[...document.querySelectorAll('header select,header .topright .code')].filter(node=>{
      const box=node.getBoundingClientRect()
      return box.width>0&&Math.min(box.width,box.height)<31.5
    }).map(node=>node.id||'source')
    return {excess:document.documentElement.scrollWidth-innerWidth,text:document.body.innerText,small}
  })
  assert(excess<=1,place+' overflows by '+excess+'px')
  assert.deepEqual(small,[],place+' has a compact header target below 32px')
  verifyPageText(text,place,verifiedReplies)
}
async function languagesAt(page,place){
  const choose=page.locator('#language')
  assert.deepEqual(await choose.locator('option').evaluateAll(list=>list.map(e=>e.value)),languages)
  for(const language of languages){
    await choose.selectOption(language)
    await page.waitForFunction(lang=>document.documentElement.lang.split('-')[0]===lang,language)
    await layout(page,place+' '+language)
    if(place==='Live lab'){
      // Switching locale should also repaint timestamps without altering progress.
      const valid=await page.evaluate(()=>{
        const times=[...document.querySelectorAll('#ob-lines .ob-line time')]
        const formatter=new Intl.DateTimeFormat(document.documentElement.lang,
          {hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
        return times.every(t=>Number.isFinite(Date.parse(t.dateTime))&&
          formatter.format(Date.parse(t.dateTime))===t.textContent)
      })
      assert(valid,'Activity timestamps in '+language)
    }
    assert((await page.locator('.jump-main').textContent()).trim())
  }
  await choose.selectOption('en')
}

async function scoreColumns(page){
  // Language-specific decimal separators and a nonbreaking space before
  // the percent sign must still fit when readers use wider text spacing.
  await page.locator('#language').selectOption('fr')
  await page.waitForFunction(()=>document.documentElement.lang==='fr'&&document.querySelector('#graph li:not([hidden]) span'))
  const bad=await page.evaluate(async()=>{
    await document.fonts.ready
    const cells=[...document.querySelectorAll('#graph li:not([hidden]) span')]
    for(const cell of cells){
      cell.style.letterSpacing='.12em'
      cell.style.wordSpacing='.16em'
    }
    return cells.filter(cell=>cell.scrollWidth>cell.clientWidth+1).map(cell=>cell.textContent)
  })
  assert.deepEqual(bad,[],'The percentages need their own space beside each graph bar')
  await page.locator('#language').selectOption('en')
}

async function check(page,origin,compact){
  const faults=[]
  const onPage=async path=>{
    await page.goto(origin+path,{waitUntil:'domcontentloaded'})
    const skip=page.locator('.jump-main')
    await skip.focus()
    await page.keyboard.press('Enter')
    await page.waitForFunction(()=>document.activeElement===document.querySelector('main'))
    await layout(page,path)
  }
  const find=selector=>page.locator(selector)
  page.on('pageerror',e=>faults.push(e.message))
  page.on('console',m=>{if(m.type()==='error')faults.push(m.text().slice(0,200))})
  page.on('response',r=>{if(r.status()>=400)faults.push(r.status()+' '+new URL(r.url()).pathname)})
  await page.route('**/*',route=>{
    const {origin:where,protocol}=new URL(route.request().url())
    if((protocol==='http:'||protocol==='https:')&&where!==origin){
      faults.push('Unexpected external request to '+where)
      return route.abort()
    }
    return route.continue()
  })
  // Drop only the connection. Both snapshots come from the real relay.
  await page.addInitScript(()=>{
    const Native=window.EventSource
    window.labStreams=[]
    window.EventSource=class extends Native {
      constructor(...args){super(...args);window.labStreams.push(this)}
    }
  })
  await onPage('/')
  await find('#crew').waitFor()
  await page.waitForFunction(()=>document.getElementById('crew').children.length>=6)
  await find('#live-lesson').focus()
  await page.evaluate(()=>{
    const stream=window.labStreams[0]
    stream.close()
    stream.dispatchEvent(new Event('error'))
  })
  await find('#connection').waitFor({state:'visible'})
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await page.waitForFunction(()=>window.labStreams.length===2&&
    window.labStreams[1].readyState===EventSource.OPEN&&document.getElementById('connection').hidden,null,{timeout:6000})
  assert.equal(await page.evaluate(()=>document.activeElement.id),'live-lesson')
  await languagesAt(page,'Live lab')
  assert.equal(await find('#ob-lines').getAttribute('tabindex'),'0')
  assert.equal(await find('#ob-lines').getAttribute('role'),'region')
  assert((await find('#ob-lines').getAttribute('aria-label')).trim())
  // Browser history is restored before the late gallery has a height.
  // Keep the activated row visible and keyboard focus on it after Back.
  const last=find('#examples a').last()
  await last.waitFor()
  await last.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
  const target=await last.getAttribute('href')
  await last.focus()
  await last.press('Enter')
  await page.waitForURL(origin+target)
  await find('#workbench').waitFor()
  await page.goBack({waitUntil:'domcontentloaded'})
  await page.waitForFunction(href=>{
    const row=document.activeElement
    if(!row.matches('#examples a')||row.getAttribute('href')!==href)return false
    const box=row.getBoundingClientRect()
    return box.top>=document.querySelector('header').getBoundingClientRect().bottom-1&&box.bottom<=innerHeight+1
  },target)
  await layout(page,'Return from Playground')
  await onPage('/research.html')
  await find('#samples').waitFor()
  await page.waitForFunction(()=>document.getElementById('health').textContent.trim().length>0)
  const histories=find('#participants button:enabled')
  for(const button of await histories.all()){
    const name=(await button.textContent()).trim()
    await button.click()
    assert.equal(await button.getAttribute('aria-pressed'),'true')
    assert.equal(await find('#participants button[aria-pressed=true]').count(),1)
    assert(await find('#cycle').evaluate((el,agent)=>el.length>0&&[...el.options].every(o=>o.textContent.includes(agent)),name))
    const table=find('#trial-output .skill-review')
    assert.equal(await table.locator('tbody tr').count(),5)
    const y=await find('#trial-output .performance strong').evaluateAll(labels=>labels.map(el=>el.getBoundingClientRect().top))
    assert(Math.abs(y[0]-y[1])<1,'Before and after values must align')
    await layout(page,'Training history for '+name)
    await find('#see-latest').click()
    assert(await find('#see-latest').isHidden())
    assert(await find('#cycle').evaluate(e=>e.selectedIndex===0&&document.activeElement===e))
  }
  const members=find('#by-agent button')
  assert.equal(await members.count(),6)
  for(const button of await members.all()){
    await button.click()
    assert((await find('#sample-request').textContent()).trim())
    assert.equal(await find('#answers article').count(),2)
  }
  const {exam}=await (await page.request.get(origin+'/samples.json')).json()
  if(exam){
    await find('#exam-summary').press('Enter')
    await find('#exam-table table').waitFor()
    assert.equal(await find('#read-students').getAttribute('href'),'/read.html?match=school')
    for(const measure of ['passed','changed','capped']){
      const switcher=find('#exam-switch [data-measure="'+measure+'"]')
      await switcher.click()
      assert.equal(await switcher.getAttribute('aria-pressed'),'true')
      assert.equal((await find('#exam-note').textContent()).includes('####'),measure==='passed')
      const observed=await find('#exam-table tbody tr').evaluateAll(rows=>rows.map(r=>
        Array.from(r.querySelectorAll('progress'),p=>[p.value,p.max])))
      const student=exam.runs.at(-1)
      const order=[student.focus,...Object.keys(examTasks).filter(key=>key!==student.focus)]
      assert.deepEqual(observed,order.map(key=>{
        const s=student.scores[key]
        const values=measure==='changed'?[s.gained,s.lost]:[exam.runs[0].scores[key][measure],s[measure]]
        return values.map(v=>[v,s.count])
      }))
      await layout(page,'Agent results '+measure)
    }
  }
  await find('#theme').selectOption(compact?'light':'dark')
  await find('#paired summary').press('Enter')
  await find('#paired-body tr').first().waitFor()
  for(const study of studies){
    await find('#study').selectOption(study)
    await page.waitForFunction(key=>document.getElementById('proof').getAttribute('href')==='/'+key+'-benchmark.json',study)
    await find('#comparison').waitFor()
    const tabs=find('#choose button:visible')
    assert.equal(await tabs.count(),topics(study).length)
    for(const [index,tab] of (await tabs.all()).entries()){
      await tab.click()
      for(const seed of ['42','91','0']){
        await find('[data-seed="'+seed+'"]').click()
        assert([3,4].includes(await find('#chart .bar-row').count()))
        assert.equal(await find('#gap').isVisible(),seed==='0')
        const pairs=await find('#paired-body tr').evaluateAll(rows=>rows.map(r=>[...r.cells].slice(1).map(c=>Number(c.textContent))))
        assert.equal(pairs.length,5)
        for(const i of [0,1]){
          assert.equal(pairs.slice(0,4).reduce((sum,row)=>sum+row[i],0),pairs[4][i])
          if(study==='members')assert.equal(pairs[4][i],(index?32:8)*6*(seed==='0'?2:1))
        }
      }
    }
    await layout(page,study)
    if(study==='notebooks'){
      await tabs.first().click()
      assert((await find('#test-name').textContent()).includes('896'))
      assert((await find('#secondary').textContent()).includes(' / 96'))
    }
  }
  await find('#paired summary').press('Enter')
  await find('#study').selectOption('members')
  await find('#mixes').waitFor()
  // Rapid keyboard/click changes previously left the graph on one
  // agent and the URL on another in WebKit. Check the actual reload.
  await page.evaluate(()=>{
    const tabs=[...document.querySelectorAll('#mixes [data-mix]')].filter(el=>el.dataset.mix)
    for(let i=0;i<140;i++)tabs[i%tabs.length].click()
  })
  assert.equal(await find('#mixes [aria-pressed=true]').textContent(),'Pip')
  await page.waitForFunction(()=>new URL(location.href).searchParams.get('member')==='Pip')
  await page.reload()
  await find('#comparison').waitFor()
  assert.equal(await find('#mixes [aria-pressed=true]').textContent(),'Pip')
  assert((await find('#test-name').textContent()).includes('Pip'))
  await languagesAt(page,'Language lab')
  assert.equal(await find('#benchmark a[href="/read.html"]').count(),1)
  await onPage('/read.html')
  await find('#desk').waitFor()
  await languagesAt(page,'Blind reading')
  const deck=await (await page.request.get(origin+'/reading.json')).json()
  const seed=Number(await find('#run').inputValue())
  const run=deck.runs.filter(r=>r.seed===seed)
  for(const [i,r] of run.entries()){
    assert.equal(await find('#request').textContent(),deck.cards[r.member].en)
    assert.doesNotMatch(await find('#answers').innerText(),/Spyrm|Pythia/u)
    const a=r.spyrm.answers[0].text.trim(),b=r.pythia.answers[0].text.trim()
    assert.equal(await find('#from-b').isHidden(),a===b)
    assert.equal(await find('#rail button').evaluateAll(items=>new Set(items.map(el=>el.offsetTop)).size),1)
    if(await find('#highlight').isVisible()){
      assert.notEqual(a,b)
      const answers=find('#answers p')
      await find('#highlight').press('Enter')
      assert.equal(await find('#highlight').getAttribute('aria-pressed'),'true')
      assert(await find('#answers mark').count())
      if(a&&b)assert.deepEqual((await answers.allTextContents()).sort(),[a,b].sort())
      await find('#highlight').press('Enter')
      assert.equal(await find('#answers mark').count(),0)
    }
    const key=a===b?'show':['a','tie','b','show'][i%4]
    const pick=find('#choices [data-key='+key+']')
    await pick.focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.evaluate(()=>document.activeElement.id),'verdict')
    const reveal=await find('#verdict').textContent()
    assert(reveal.includes('Spyrm')&&reveal.includes('Pythia'))
    if(deck.studio){
      await find('#instructor summary').click()
      assert.equal(await find('#studio-answer').textContent(),deck.studio.rows[i*9].text)
    }
    await layout(page,'Reveal '+r.member,deck.studio?[deck.studio.rows[i*9].text]:[])
    if(i<5)await find('#next').click()
  }
  await find('#scores').waitFor()
  await find('#other').click()
  assert.notEqual(await find('#run').inputValue(),String(seed))
  assert.equal(await find('#scores').isVisible(),false)
  if(deck.school){
    await find('#school').click()
    assert(await find('#seed-choice').isHidden())
    assert.equal(await find('#school').getAttribute('aria-pressed'),'true')
    for(const [i,member] of deck.school.models.entries()){
      const source=deck.school.rows[i*9]
      const mentor=deck.studio.rows[i*9]
      const answers=[source,mentor].map(r=>r.text.trim())
      assert.equal(await find('#request').textContent(),deck.cards[member.name].en)
      assert.equal(await find('#reveal').isVisible(),false)
      const columns=find('#answers section:visible p')
      assert.deepEqual((await columns.allTextContents()).sort(),[...new Set(answers)].sort())
      const key=answers[0]===answers[1]?'show':'b'
      await find('#choices [data-key='+key+']').press('Enter')
      assert((await find('#hint').textContent()).includes('#'+member.cycle))
      assert(await find('#instructor').isHidden())
      assert(await find('#selection').isVisible())
      await layout(page,'Class '+member.name,answers)
      if(i<5)await find('#next').press('Enter')
    }
    assert.equal((await find('#scores dd').allTextContents()).reduce((n,k)=>n+Number(k),0),6)
    await find('#other').click()
    assert.equal(await find('#members').getAttribute('aria-pressed'),'true')
    assert(await find('#scores').isHidden())
    await find('#school').click()
    assert(await find('#scores').isVisible())
    await page.reload()
    await find('#desk').waitFor()
    assert.equal(await find('#school').getAttribute('aria-pressed'),'true')
    assert(await find('#scores').isHidden())
  }
  await onPage('/playground.html')
  await find('#workbench').waitFor()
  await find('#sample').click()
  await page.waitForFunction(()=>document.getElementById('message').value.trim().length>0)
  await languagesAt(page,'Playground')
  await scoreColumns(page)
  await onPage('/library')
  await find('#example').click()
  await find('#transcript .citation').first().click()
  await find('#source-view').waitFor()
  assert.ok((await find('#source-view').textContent()).trim())
  await find('#close-source').click()
  await layout(page,'Document search')
  await find('[data-page="models"]').click()
  assert.equal(await find('#catalog .model').count(),6)
  await find('#model-study summary').click()
  await find('#study-rows .study-jump').first().waitFor()
  assert.equal(await find('#study-rows tr').count(),6)
  await find('#study-language').selectOption('id')
  await find('#study-order').selectOption('size')
  assert.match(await find('#study-rows .study-hit').first().innerText(),/\/ 24$/)
  await languagesAt(page,'Model shelf')
  await find('#study-rows .study-jump').first().click()
  assert.equal(await page.evaluate(()=>document.activeElement.id),'weight-smol135')
  await find('[data-page="share"]').click()
  await layout(page,'Sharing')
  await onPage('/teach.html')
  await find('#train').click()
  await find('#results').waitFor()
  await layout(page,'Browser training')
  await onPage('/source/')
  await find('#integrity').waitFor()
  const zip=await page.request.get(origin+'/spyrm-source.zip',{maxRedirects:0})
  assert(zip.ok())
  const digest=createHash('sha256').update(await zip.body()).digest('hex')
  assert.equal((await find('#checksum').textContent()).trim(),digest)
  await layout(page,'Source')
  await find('#cpu-next').click()
  const prompt=await find('#cpu-prompt').innerText()
  assert.ok(prompt.trim())
  await find('#study-gpu').click()
  await find('#cpu-description').waitFor()
  assert.equal(await find('#cpu-raw').getAttribute('href'),'/gpu-check.json')
  assert.equal(await find('#cpu-prompt').innerText(),prompt)
  await layout(page,'Metal comparison')
  await find('#study-cpu').click()
  await find('#cpu-description').waitFor({state:'hidden'})
  assert.equal(await find('#cpu-prompt').innerText(),prompt)
  // Only the first response to these two requests is interrupted. A retry
  // must validate the real files and preserve the deep-linked choices.
  const held=new Map([['/samples.json',0],['/transfer-benchmark.json',0]])
  for(const path of held.keys())await page.route(origin+path,route=>{
    const n=held.get(path)
    held.set(path,n+1)
    return n?route.continue():route.fulfill({contentType:'application/json',body:'{}'})
  })
  await page.goto(origin+'/research.html?agent=Kip&study=transfer&task=math&seed=91#samples')
  for(const section of ['samples','study'])await find('#retry-'+section).waitFor()
  for(const [section,target] of [['samples','#by-agent'],['study','#choose']]){
    const retry=find('#retry-'+section)
    if(compact)await retry.tap()
    else await retry.press('Enter')
    const active=find(target+' [aria-pressed="true"]')
    await active.waitFor()
    await page.waitForFunction(s=>document.activeElement===document.querySelector(s+' [aria-pressed="true"]'),target)
  }
  assert.match(await find('#sample-agent').textContent(),/Kip/)
  assert.match(await find('#test-name').textContent(),/GSM8K/)
  assert.equal(await find('[data-seed="91"]').getAttribute('aria-pressed'),'true')
  assert.deepEqual([...held.values()],[2,2])
  await layout(page,'Recovered data')

  // The optional CPU version panel must fail independently of Field.
  // A tap on WebKit can leave focus on main even if the request succeeds.
  let attempts=0
  await page.route(origin+'/retest.json',route=>attempts++
    ?route.continue():route.fulfill({contentType:'application/json',body:'{}'}))
  await page.goto(origin+'/research.html?study=field&task=math&version=1.5.0#benchmark')
  await find('#version-retry').waitFor()
  assert(await find('#chart').isVisible())
  assert(await find('#version-data').isHidden())
  if(compact)await find('#version-retry').tap()
  else await find('#version-retry').press('Enter')
  await find('#version-data').waitFor()
  assert.equal(await page.evaluate(()=>document.activeElement.id),'version-title')
  assert.equal(attempts,2)
  await page.evaluate(()=>document.fonts.ready)
  const scores=await find('#version-scores tr').evaluateAll(rows=>rows.flatMap(tr=>
    [...tr.cells].slice(2).map(cell=>{
      const range=document.createRange()
      range.selectNodeContents(cell)
      return {text:cell.textContent,fit:cell.scrollWidth<=cell.clientWidth+1&&
        range.getBoundingClientRect().height<=parseFloat(getComputedStyle(cell).lineHeight)+2}
    })
  ))
  assert.equal(scores.length,8)
  for(const [i,{text,fit}] of scores.entries()){
    assert.match(text,i%2?/^\d+ \/ 128$/:/^\d+ \/ 64$/)
    assert(fit,'Score wrapped or clipped at '+page.viewportSize().width+'px · '+text)
  }
  await layout(page,'CPU version comparison')
  assert.deepEqual(faults,[])
  console.log('Checked',page.viewportSize().width+'px',languages.length,'languages',studies.length,'studies',digest)
}
export async function browserCheck(port=4940,engine='chromium'){
  assert(Number.isInteger(port)&&port>=1024&&port<=65535)
  assert(['chromium','firefox','webkit'].includes(engine))
  let api
  try{api=createRequire(import.meta.url)('playwright-core')}
  catch{throw Error('Install playwright-core and its browser binary. See docs/public-site.md.')}
  const root=mkdtempSync(join(tmpdir(),'spyrm-browser-'))
  const env=engine==='firefox'?{...process.env,MOZ_APP_DATA:root}:process.env
  let browser
  try{
    browser=await api[engine].launch({headless:true,env,executablePath:process.env.SPYRM_TEST_BROWSER||undefined})
    for(const width of [1440,390,320]){
      const compact=width<760
      const page=await browser.newPage({viewport:{width,height:compact?844:925},
        reducedMotion:'reduce',hasTouch:compact,serviceWorkers:'block'})
      try{await check(page,'http://127.0.0.1:'+port,compact)}
      finally{await page.close()}
    }
  }finally{
    await browser?.close()
    rmSync(root,{force:true,recursive:true})
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [engine,port]=process.argv.slice(2)
  await browserCheck(port?Number(port):4940,engine)
}
