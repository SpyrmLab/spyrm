// SPDX-License-Identifier: MIT
import {compareBatch} from './market-compare.mjs'
import { predict } from './predictor.mjs'
import { checkCatalog, checkListing, draft, listingLimit, catalogLimit, fingerprint, matches, parseJSON, portableModel } from './market-core.mjs'

const $ = id => document.getElementById(id)
const node = (name, text) => {
  const el = document.createElement(name)
  if (text != null) el.textContent = text
  return el
}
const local = document.documentElement.hasAttribute('data-review-inbox')
const label = name => name.replaceAll('_',' ')
const percent = value => (value*100).toFixed(1)+'%'
const format = bytes => bytes < 1000 ? bytes + ' B' : Math.ceil(bytes/1000) + ' KB'
let catalog = [], selected, sample, timer
function announce(text) {
  $('notice').textContent = text
  $('notice').hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => { $('notice').hidden = true }, 4100)
}
function save(item, listing) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(listing ? item : item.model)],{type:'application/json'}))
  const link = node('a')
  link.href = url
  link.download = 'spyrm-' + item.id.slice(0,12) + (listing ? '.listing.json' : '.json')
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
async function get(path, body, max=listingLimit) {
  const res = await fetch('./' + path, {mode:'same-origin',redirect:'error',credentials:body?'omit':'same-origin',cache:'no-store',
    signal:AbortSignal.timeout(26000),
    ...(body && {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})})
  if (!res.ok) throw Error(res.status === 409 ? 'This model was already submitted or listed.' : 'Could not complete this request.')
  if (Number(res.headers.get('content-length')) > max) throw Error('Response too large.')
  return parseJSON(await res.text(), max)
}

// One small drawing per model. The drawing follows its digest so it stays
// recognizable when a listing moves in the search results.
function shape(tag, attrs) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg',tag)
  for (const [attr,value] of Object.entries(attrs)) svg.setAttribute(attr,value)
  return svg
}
function mark(id) {
  const svg = shape('svg',{viewBox:'0 0 50 50','aria-hidden':true})
  const sector = 3 + parseInt(id[0],16)%6
  for (let n=0;n<sector;n++) {
    svg.append(shape('ellipse',{cx:25,cy:15,rx:4+parseInt(id[2],16)%7,ry:13,
      fill:'none',stroke:n%2?'var(--accent)':'var(--sea)','stroke-width':1.45,
      transform:'rotate('+(n*360/sector+parseInt(id[4],16)*8)+' 25 25)'}))
  }
  svg.append(shape('circle',{cx:25,cy:25,r:3,fill:'var(--accent)'}))
  return svg
}
for(let i=0;i<19;i++){
  const k = i/18
  $('tide').append(shape('path',{d:'M 0 '+(30+68*k)+' C 125 '+(-80+210*k)+' 160 '+(250-280*k)+' 283 '+(50+40*k)+' S 382 '+(60-52*k)+' 430 '+(48+65*k),opacity:.38+.6*k}))
}
for(const [cx,cy] of [[95,26],[249,100],[377,50]]) $('tide').append(shape('circle',{cx,cy,r:3}))
$('theme').onclick = () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'
  document.documentElement.dataset.theme = theme
  document.querySelector('[name="theme-color"]').content = theme==='light'?'#edf6f8':'#04101f'
  globalThis.spyrmPrefs?.write('theme',theme)
}
function infer() {
  const text = $('message').value.trim()
  const model = selected.model
  const reply = text && predict(text,model)
  $('scores').replaceChildren()
  $('verdict').textContent = !reply ? 'Enter a message to see the route.' :
    !reply.features ? 'Review · No familiar features' :
    reply.route === 'oos' ? 'Review · Below threshold' : 'Route → ' + label(reply.route)
  if (!reply?.features) return
  for (const [name, score] of Object.entries(reply.scores).sort((a,b)=>b[1]-a[1])) {
    const row = node('div')
    row.className = 'route-name' + (name === reply.route ? ' best' : '')
    const bar = node('progress')
    bar.value = score
    bar.setAttribute('aria-label',label(name))
    row.append(node('span',label(name)),bar,node('small',percent(score)))
    $('scores').append(row)
  }
}
function example() {
  $('message').value = selected.examples[sample++ % selected.examples.length]
  infer()
}
$('sample').onclick = example
$('message').oninput = infer
$('link').onclick = async () => {
  const url = new URL('./market.html',location.href)
  url.hash = selected.id
  try { await navigator.clipboard.writeText(url.href); announce('Model link copied.') }
  catch { prompt('Copy this model link',url.href) }
}
$('download').onclick = () => save(selected,false)
$('bundle').onclick = () => save(selected.original || selected,true)
$('try-file').onclick = () => $('test-file').click()
$('test-file').onchange = async () => {
  const file = $('test-file').files[0]
  if (!file) return
  $('test-file').value = ''
  $('import-error').hidden = true
  try {
    if (file.size > listingLimit) throw Error('Choose a file up to 1.5 MB.')
    const raw = parseJSON(await file.text())
    const item = raw?.schema ? await checkListing(raw,true) : null
    const model = portableModel(item?.model || raw)
    const localCopy = item || {id:await fingerprint(model),model,title:'Local model',summary:'Enter a message to test the imported weights.',examples:['']}
    const {benchmark,...display} = localCopy
    history.replaceState(null,'',location.pathname + location.search)
    show({...display,private:true,original:item})
    if (matchMedia('(max-width:810px)').matches) $('detail').scrollIntoView({block:'start'})
    $('message').focus({preventScroll:true})
  } catch(e) {
    $('import-error').textContent = e.message
    $('import-error').hidden = false
  }
}
$('discard').onclick = () => {
  $('search').value = ''
  search('')
  $('try-file').focus()
}
$('edit-preview').onclick = () => {
  const item = selected.original || selected.model
  openEditor()
  importFile(()=>JSON.stringify(item))
}
function show(item) {
  $('detail').hidden = !item
  selected = item
  resetComparison()
  if (!item) return
  const compatible=row=>row.model.labels.length===item.model.labels.length&&row.model.labels.every(k=>item.model.labels.includes(k))
  const choices = catalog.filter(row=>row.id!==item.id).sort((a,b)=>Number(compatible(b))-Number(compatible(a)))
  $('compare-models').hidden=!choices.length
  $('rival').replaceChildren(...choices.map(row=>new Option(row.title,row.id)))
  const {model,benchmark} = item
  $('preview-bar').hidden = $('edit-preview').hidden = !item.private
  $('link').hidden = Boolean(item.private)
  $('bundle').hidden = !item.license
  $('mark').replaceChildren(mark(item.id))
  $('name').textContent = item.title
  $('by').textContent = item.license ? item.author+' · '+item.license : 'Local classifier'
  $('description').textContent = item.summary
  $('checksum').textContent = item.id
  $('source').textContent = item.license ? item.license+' · '+item.credit : 'No license information in this export. Check the source before sharing.'
  $('evaluation').textContent = benchmark ?
    'Spyrm scored '+benchmark.correct+' of '+benchmark.total+' on the held-out '+benchmark.dataset+' split, including messages outside the task. These results apply only to that split.' :
    'This listing has no published test results. Try your own messages before relying on it.'
  $('threshold').textContent = 'Review below '+percent(model.cut)+' or when no features match. Scores are model estimates.'
  $('facts').replaceChildren()
  for(const [key,value] of [['Labels',model.labels.length],['Features',model.mode],
    ['Test correct',benchmark ? benchmark.correct+' / '+benchmark.total : 'Unscored'],['Model size',format(new Blob([JSON.stringify(model)]).size)]]) {
    const pair = node('div')
    pair.append(node('dt',key),node('dd',value))
    $('facts').append(pair)
  }
  $('sample').hidden = item.examples.length < 2
  $('notes').open = false
  sample = 0
  example()
  for (const button of $('list').children) {
    if (!item.private && button.dataset.id === item.id) button.setAttribute('aria-current','true')
    else button.removeAttribute('aria-current')
  }
}
function search(id=selected?.id) {
  const query = $('search').value
  const license = $('license-filter').value
  const visible = catalog.filter(item => (!license||item.license===license)&&matches(item,query))
  const order = $('sort-models').value
  if(order==='small')visible.sort((a,b)=>a.model.weights.length-b.model.weights.length)
  if(order==='name')visible.sort((a,b)=>a.title.localeCompare(b.title))
  $('list').replaceChildren()
  for (const item of visible) {
    const button = node('button')
    button.dataset.id = item.id
    button.title = item.title
    const copy = node('span')
    copy.append(node('b',item.title),node('small',item.model.labels.length+' labels · '+item.license))
    const arrow = node('i','↗')
    arrow.setAttribute('aria-hidden','true')
    button.append(mark(item.id),copy,arrow)
    button.onclick = () => {
      history.pushState(null,'','#'+item.id)
      show(item)
      if (matchMedia('(max-width:810px)').matches) $('detail').scrollIntoView({block:'start'})
      $('detail').focus({preventScroll:true})
    }
    $('list').append(button)
  }
  $('count').textContent = visible.length + ' of ' + catalog.length
  $('empty').hidden = visible.length > 0
  $('empty').textContent = catalog.length ? 'No match. Try another label or a creator name.' : 'There are no reviewed models yet.'
  $('clear').hidden = !query&&!license
  const next = visible.find(row=>row.id === id) || visible[0]
  if (next === selected && next) $('list').querySelector('[data-id="'+next.id+'"]').setAttribute('aria-current','true')
  else show(next)
}
$('search').oninput = () => search()
$('license-filter').onchange=$('sort-models').onchange=()=>search()
$('clear').onclick = () => { $('license-filter').value=''; $('search').value = ''; search(); $('search').focus() }

let candidate, fileVersion = 0
const form = $('submission')
const field = name => form.elements.namedItem(name)
const problem = message => {
  $('problem').textContent = message
  $('problem').hidden = !message
}
function openEditor() {
  if (!$('editor').open) $('editor').showModal()
}
$('publish').onclick = openEditor
$('close').onclick = () => $('editor').close()
$('editor').onclose = () => {
  fileVersion++
  form.reset()
  candidate = null
  $('metadata').disabled = true
  $('words').textContent = $('imported').textContent = $('preview').textContent = ''
  $('saved').hidden = true
  problem('')
  if (location.hash === '#publish') history.replaceState(null,'',location.pathname + location.search)
}
const examples = () => field('examples').value.split('\n').map(s=>s.trim()).filter(Boolean)
function preview() {
  $('preview').textContent = examples().slice(0,5).map(text=>{
    if (text.length > 200) return 'Keep each example within 200 characters.'
    const result = predict(text,candidate)
    return result.route === 'oos' ? 'Review' : label(result.route)
  }).join(' · ')
}
field('examples').oninput = preview
form.oninput = event => {
  $('saved').hidden = true
  problem('')
  if (event.target !== field('permission')) field('permission').checked = false
}
async function importFile(load) {
  const version = ++fileVersion
  candidate = null
  $('metadata').disabled = true
  $('imported').textContent = 'Reading classifier…'
  $('saved').hidden = true
  problem('')
  try {
    const raw = parseJSON(await load())
    const item = raw?.schema ? await checkListing(raw, true) : null
    if (version !== fileVersion) return
    candidate = portableModel(item?.model || raw)
    for (const name of ['title','author','summary','credit','license']) field(name).value = item?.[name] || ''
    field('examples').value = item?.examples.join('\n') || ''
    field('permission').checked = false
    $('words').textContent = Object.keys(candidate.vocab).join(' · ')
    $('imported').textContent = candidate.mode+' · '+candidate.labels.join(' / ')+' · '+candidate.scale.length+' features'
    $('metadata').disabled = false
    preview()
  } catch (e) {
    if (version !== fileVersion) return
    $('imported').textContent = ''
    problem(e.message)
  }
}
$('file').onchange = () => {
  const file = $('file').files[0]
  importFile(()=>{
    if (!file || file.size > listingLimit) throw Error('Select a classifier or listing up to 1.5 MB.')
    return file.text()
  })
}
$('submit-local').hidden = !local
form.onsubmit = async event => {
  event.preventDefault()
  if (!candidate || !field('permission').checked) return
  const version = fileVersion
  const send = event.submitter === $('submit-local')
  try {
    const item = await draft(candidate,{...Object.fromEntries(new FormData(form)),examples:examples()})
    if (version !== fileVersion) return
    if (local && send) {
      if (!confirm('Send this model, its vocabulary and the public details to the local reviewer?')) return
      const {receipt} = await get('submit',item)
      if (version !== fileVersion) return
      $('saved').textContent = 'Submitted for review. Receipt '+receipt
    } else {
      save(item,true)
      $('saved').textContent = 'Listing prepared for sharing. Send it to your catalog operator for review.'
    }
    $('saved').hidden = false
  } catch (e) { if (version === fileVersion) problem(e.message) }
}

function navigate() {
  const id = location.hash.slice(1)
  if (id === 'publish') {
    openEditor()
    try {
      const raw = sessionStorage.getItem('spyrm-market-draft')
      sessionStorage.removeItem('spyrm-market-draft')
      if (raw) importFile(()=>raw)
    } catch { problem('Session storage is unavailable. Import your classifier file instead.') }
  }
  if (catalog.length) {
    $('search').value = ''
    $('license-filter').value = ''
    search(id)
    if (id && id !== 'publish' && !catalog.some(row => row.id === id)) announce('This listing is unavailable.')
  }
}
async function load() {
  $('retry').hidden = true
  $('search').disabled = true
  try {
    catalog = await checkCatalog(await get('market.json',null,catalogLimit))
    $('license-filter').replaceChildren(new Option('All licenses',''),...[...new Set(catalog.map(item=>item.license))].map(x=>new Option(x,x)))
    $('search').disabled = false
    navigate()
    if (!catalog.length) search('')
  } catch (e) {
    $('count').textContent = ''
    $('empty').hidden = $('retry').hidden = false
    $('empty').textContent = 'Could not load a verified catalog. '+e.message
  }
}
let lastCheck
function resetComparison(){
  lastCheck=null
  $('pairs').replaceChildren()
  $('comparison').textContent=''
  $('export-check').hidden=true
}
$('checks').oninput=$('rival').onchange=resetComparison
$('compare-batch').onclick=()=>{
  resetComparison()
  const right=catalog.find(row=>row.id===$('rival').value)
  if(!selected||!right)return
  try{
    const {summary,results}=compareBatch([selected,right],$('checks').value,predict)
    lastCheck=summary
    const notes=summary.models.map((m,i)=>[selected,right][i].title+' · '+m.reviews+'/'+summary.total+' reviewed'+
      (summary.scored?' · '+m.correct+'/'+summary.scored+' correct':''))
    $('comparison').textContent=notes.join(' / ')+'. '+summary.differences+' decisions differ. This sample only. The saved summary omits messages and labels.'
    const table=node('table')
    const row=(tag,...values)=>{
      const tr=node('tr')
      tr.append(...values.map(value=>node(tag,value)))
      table.append(tr)
    }
    row('th','Message',selected.title,right.title)
    for(const entry of results)row('td',entry.text+(entry.expected?' · Expected '+entry.expected:''),...entry.routes.map(r=>r==='oos'?'Review':r))
    $('pairs').append(table)
    $('export-check').hidden=false
  }catch(e){$('comparison').textContent=e.message}
}
$('export-check').onclick=()=>{
  if(!lastCheck)return
  const link=node('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(lastCheck,null,2)],{type:'application/json'}))
  link.download='spyrm-comparison.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
$('retry').onclick = load
window.addEventListener('hashchange',navigate)
if (location.hash === '#publish') navigate()
load()
document.dispatchEvent(new Event('spyrm-ready'))
