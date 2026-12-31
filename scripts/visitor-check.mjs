// SPDX-License-Identifier: MIT
// Optional browser check against a loopback visitor build with a Places feed.
// Pass an existing Playwright Browser. All input is synthetic. No analytics.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

export async function visitorCheck(browser,origin){
  const url=new URL(origin)
  assert.equal(url.origin,origin)
  assert.equal(url.hostname,'127.0.0.1')
  const context=await browser.newContext({acceptDownloads:true})
  const page=await context.newPage()
  const marker='probe'+randomUUID().replaceAll('-','')
  const requests=[],errors=[],sockets=[]
  let phase='load'
  context.on('request',req=>{
    if(!/^https?:/.test(req.url()))return
    const text=JSON.stringify([req.url(),req.headers(),req.postData()])
    requests.push({phase,local:new URL(req.url()).origin===origin,read:req.method()==='GET',marker:text.includes(marker)})
  })
  page.on('pageerror',e=>errors.push(e.name))
  page.on('websocket',()=>sockets.push(phase))
  const storage=async()=>{
    const leak=await page.evaluate(value=>[localStorage,sessionStorage].some(store=>JSON.stringify(store).includes(value)),marker)
    assert.equal(leak,false,'Test marker in Web Storage')
  }
  const readExport=async selector=>{
    const download=page.waitForEvent('download')
    await page.click(selector)
    const stream=await (await download).createReadStream()
    let content=''
    for await(const chunk of stream)content+=chunk.toString()
    return content
  }
  try{
    page.setDefaultTimeout(15000)
    await page.goto(origin+'/playground.html?example=places')
    await page.waitForSelector('#check-id')
    await page.selectOption('#language','id')
    assert.equal(await page.inputValue('#message'),'Di mana restoran terdekat?')
    await page.click('#try-en')
    assert.equal(await page.inputValue('#message'),'Where is the nearest restaurant?')
    phase='play'
    await page.fill('#message',marker)
    await page.waitForFunction(size=>document.querySelector('#length').textContent.startsWith(size+' /'),marker.length)
    await page.selectOption('#language','en')
    assert.equal(await page.inputValue('#message'),marker)
    await page.click('#check-id')
    await page.waitForSelector('#field-results')
    assert.equal(await page.locator('#test-cases>div').count(),80)
    assert.equal((await readExport('#save-field')).includes(marker),false,'Typed text in diagnostic export')
    await storage()
    phase='load'
    await page.goto(origin+'/teach.html')
    const field=page.locator('#groups textarea').first()
    await field.waitFor()
    phase='train'
    // Repeat the marker across this class so it occurs in training, too.
    const examples=(await field.inputValue()).split('\n').map(s=>s+' '+marker).join('\n')
    await field.fill(examples)
    await page.selectOption('#language','id')
    assert.equal(await field.inputValue(),examples)
    await page.click('#train')
    await page.waitForSelector('#results')
    await page.fill('#message',marker)
    await page.waitForSelector('#reply')
    const model=JSON.parse(await readExport('#save'))
    const vocabularyVisible=Object.hasOwn(model.vocab,'w.'+marker)
    const fragments=Array.from({length:marker.length-2},(_,i)=>'c.'+marker.slice(i,i+3))
    const fragmentsVisible=fragments.every(part=>Object.hasOwn(model.vocab,part))
    assert.ok(vocabularyVisible||fragmentsVisible,'Expected training vocabulary or its fragments in the export')
    await storage()
    await page.goto('about:blank')
    assert.deepEqual(errors,[])
    assert.deepEqual(sockets,[])
    assert.ok(requests.some(r=>r.phase==='load'),'Expected to observe real page requests')
    assert.ok(requests.every(r=>r.local&&r.read&&!r.marker),'Inspect unexpected network traffic')
    return {requests:requests.length,afterInput:requests.filter(r=>r.phase!=='load').length,
      markerInTraffic:false,markerInWebStorage:false,modelMode:model.mode,wholeWord:vocabularyVisible,wordFragments:fragmentsVisible}
  }finally{await context.close()}
}
