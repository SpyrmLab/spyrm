import {t,preferences,translateDialog,locale,eventText,number} from './i18n.mjs'
import {jump,setupSections,collectionsReady} from './sections.mjs'
import {drawTrace} from './trace.mjs'
import {tr,ingest,fitSteps,disconnected,panel,eventLine} from './team.mjs'
import {showTraining,timeline} from './live.mjs'
import {connectAgents,agentView,manualLab} from './agents.mjs'
import {icon,icons} from './icons.mjs'
import {plot,motion,palette} from './pond.mjs'
import {startPond} from './pond-start.mjs'
import {datasetArt,modelArt} from './collection.mjs'

const $=id=>document.getElementById(id)
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const pct=n=>Number.isFinite(n)?(100*n).toLocaleString(locale(),{minimumFractionDigits:1,maximumFractionDigits:1})+'%':'—'
const label=s=>s==='oos'?t('Review'):(s||'').replaceAll('_',' ')
const date=ms=>new Date(ms).toLocaleString(locale(),{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})
const ms=n=>n>=1000?(n/1000).toFixed(1)+' s':Math.max(0,n||0).toFixed(0)+' ms'
const btn=(txt,action,ic='',val='',style='btn')=>'<button class="'+style+'" data-action="'+action+'" data-value="'+esc(val)+'">'+(ic?icon(ic):'')+esc(t(txt))+'</button>'
const anchor=(href,title,ic='download',style='btn')=>'<a class="'+style+'" href="'+esc(href)+'" download>'+icon(ic)+esc(title)+'</a>'
const options=(items,format=v=>v)=>items.map(v=>'<option value="'+esc(v)+'">'+esc(format(v))+'</option>').join('')
const option=(v,txt)=>'<option value="'+esc(v)+'">'+esc(txt)+'</option>'
const stat=(name,val)=>'<div class="stat"><span>'+esc(name)+'</span><b>'+esc(val)+'</b></div>'
const statrow=(...pairs)=>'<div class="stats">'+pairs.map(p=>stat(...p)).join('')+'</div>'
const table=(heads,rows)=>'<div class="table-wrap"><table><thead><tr>'+heads.map(h=>'<th>'+esc(t(h))+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
const selectText=id=>$(id).selectedOptions[0]?.textContent
const modal=$('dialog'),body=$('dcontent')
let toastTimeout,stage=null,run=null,lab={runs:[],datasets:[],capabilities:{}},metric='loss',messages=[],activeChat=false,waiting=false
let predictKey,previewResult,queued=false,pendingSelection=null
let activeRun=null,observe=globalThis.spyrmPrefs?.read('observe')!=='off',mentor=false,seed=42,customName='',lastPrediction=null,focusId,setupDirty=false
const busy=()=>!!lab.busy
const source=()=>lab.datasets.find(d=>d.id===$('ds').value)
const selected=()=>lab.datasets.find(d=>d.id===run?.dataset)
const ready=()=>run?.status==='ready'
const isLora=()=>run?.mode==='LoRA'
const link=(id,type)=>'/api/export?id='+encodeURIComponent(id)+'&type='+type
const count=r=>lab.runs.length-lab.runs.findIndex(x=>x.id===r.id)
const num=r=>t('Run')+' '+String(count(r)).padStart(3,'0')
function toast(message){
  clearTimeout(toastTimeout)
  modal.querySelector('.dialog-error')?.remove()
  if(modal.open){
    const note=document.createElement('p')
    note.className='dialog-error';note.setAttribute('role','alert')
    note.textContent=t(message)
    modal.append(note)
    toastTimeout=setTimeout(()=>note.remove(),4800)
    return
  }
  $('toast').textContent=t(message)
  $('toast').hidden=false
  toastTimeout=setTimeout(()=>$('toast').hidden=true,4800)
}
function show(title,html,key='misc'){
  modal.querySelector('.dialog-error')?.remove()
  $('toast').hidden=true
  stage=key
  $('dialog-title').textContent=key==='wide'?title:t(title)
  body.innerHTML=html
  translateDialog(body)
  modal.className=key
  if(!modal.open)modal.showModal()
  body.scrollTop=0
}
function close(){modal.close();stage=null}
modal.addEventListener('close',()=>{stage=null})
modal.addEventListener('click',e=>{if(e.target===modal)close()})
async function api(path,data){
  const res=await fetch('/api/'+path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  const result=await res.json()
  if(!res.ok)throw Error(result.error||'Unable to complete request.')
  return result
}
function error(e){toast(e.message||String(e))}
async function refresh(id,reset=false,opening=false){
  const request=Symbol()
  focusId=request
  const state=await api('state')
  const target=state.runs.find(r=>r.id===(opening&&state.busy||id))||state.runs.find(r=>r.id===state.busy)||state.runs.find(r=>r.status==='ready')||state.runs[0]
  const full=target?await api('run?id='+target.id):null
  const live=state.busy?(state.busy===full?.id?full:await api('run?id='+state.busy)):null
  if(request!==focusId)return false
  activeRun=live?.status==='training'?live:null
  if(!activeRun)state.busy=null
  lab=state
  const change=run?.id!==full?.id
  run=full
  if(change){messages=[];clearTest();globalThis.spyrmPrefs?.write('lastRun',run?.id||'')}
  const old=$('ds').value
  $('ds').innerHTML=lab.datasets.map(d=>option(d.id,d.custom?d.name:t(d.name))).join('')
  $('method').querySelector('[value=LoRA]').disabled=!lab.capabilities.lora
  if(reset||change&&!setupDirty){
    if(run){
      $('ds').value=run.dataset
      $('method').value=run.config.team||opening&&run.status!=='training'?'Team':run.config.mode
      seed=run.config.seed
      mentor=!!run.config.mentor&&lab.capabilities.teacher
      setEpoch(run.config.epochs)
    }
    setupDirty=false
  }else if(lab.datasets.some(d=>d.id===old))$('ds').value=old
  syncSetup()
  render()
  library()
  if(ready()&&!isLora()&&!$('question').value&&!$('question').matches(':focus')&&selected()?.sample){
    $('question').value=selected().sample
    classify(selected().sample,true)
  }
  return true
}
function setEpoch(n){
  const range=$('epochs')
  range.max=$('method').value==='LoRA'?12:40
  range.value=Math.min(+range.max,Math.max(1,Math.round(n||1)))
  $('inc').disabled=range.value===range.max
  $('dec').disabled=range.value===range.min
  pacing()
}
function syncSetup(){
  const d=source()
  const title=d?.custom?d.name:t(d?.name||'Select dataset')
  $('topic').textContent=title
  $('topic').classList.toggle('long-title',Array.from(title).length>23)
  $('brief').textContent=t(d?.description||'')
  $('dataset-info').innerHTML=d?t('{0} examples',number(d.rows))+' <span>·</span> '+t('{0} labels',d.labels.length)+' '+icon('forward'):''
  setEpoch(+$('epochs').value)
  if(['LoRA','Team'].includes($('method').value))mentor=false
  $('mentor-on').dataset.enabled=mentor?'yes':''
  $('mentor-on').hidden=!mentor||!$('live').hidden
  pacing()
  $('method').title=$('method').value==='Team'?tr('explain'):$('method').value==='Auto'?t('Compare word, subword and hybrid models'):selectText('method')
}
function summarize(){
  $('recipe').textContent=selectText('method')+' · '+t('Epochs')+' '+number(+$('epochs').value)
  $('tune').setAttribute('aria-label',t('Training settings')+' · '+$('recipe').textContent+(mentor?' · '+t('Qwen mentor'):''))
}
function setOptions(open){
  $('options').hidden=!open
  $('tune').setAttribute('aria-expanded',String(open))
  if(open)$('options').scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
}
$('tune').onclick=()=>setOptions($('options').hidden)
$('choices').addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('options').hidden){
    setOptions(false)
    $('tune').focus({preventScroll:true})
  }
})
function pacing(){
  summarize()
  $('pace').hidden=['Team','LoRA'].includes($('method').value)||!$('live').hidden
  $('watch-steps').checked=observe
  const total=+$('epochs').value*($('method').value==='Auto'?3:1)
  $('delay').textContent=observe&&total>1?'+'+number(Math.round(Math.min(300,9000/total)*(total-1)/100)/10)+' s':''
}
function observation(on){
  observe=on
  globalThis.spyrmPrefs?.write('observe',on?'on':'off')
  pacing()
}
$('watch-steps').onchange=e=>observation(e.target.checked)
for(const id of ['ds','method'])$(id).oninput=()=>{setupDirty=true;syncSetup()}
$('epochs').onchange=()=>{setupDirty=true;setEpoch(+$('epochs').value)}
for(const [id,k] of [['inc',1],['dec',-1]])$(id).onclick=()=>{
  setupDirty=true
  setEpoch(+$('epochs').value+k)
}
function clearTest(){
  predictKey=null
  lastPrediction=previewResult=null
  $('answer').replaceChildren();delete $('answer').dataset.note;delete $('answer').dataset.run
  $('question').value=''
}
function examples(){
  const d=selected()
  const queries=d&&ready()?[d.sample,isLora()?null:d.correctionSample].filter(Boolean):[]
  $('examples').innerHTML=queries.map((q,i)=>btn(i?'Try correction':'Use example','sample',i?'tune':'play',q,'chip inline')).join('')+(ready()&&run.revision?btn('Undo edit','undo','reset','','chip inline'):'')
  $('question').placeholder=d?.sample||t('Type a message to classify…')
  $('send').disabled=!ready()
  $('question').disabled=!ready()
}
function activity(max=4,record=run){
  const log=record?.team?[...record.log.slice(0,max),...record.team.events.slice(-max).map(e=>({time:e.time,message:eventLine(e)}))].sort((a,b)=>b.time-a.time):record?.log
  return log?.slice(0,max).map(e=>'<div class="event"><time>'+new Date(e.time).toTimeString().slice(0,8)+'</time><span>'+esc(eventText(e.message))+'</span></div>').join('')||'<p>'+t('Events appear when a run starts.')+'</p>'
}
function chart(){
  plot(run?.status==='training'&&run.team?fitSteps(run):run?.steps||[],metric,run?.config.epochs||8)
}
function runLog(record=run){
  const history=record?.steps.length&&record.status!=='training'
  show(record===run?'Run log':t('Run log')+' · '+num(record),(history?'<label class="scrub">'+t('Recorded epochs')+'<input id="tape" type="range" min="1" step="1"></label><div id="recorded" aria-live="polite"></div>':'')+activity(1000,record),record===run?'log':'archive')
  if(history)timeline(record)
}
function liveView(){
  const r=activeRun,d=lab.datasets.find(x=>x.id===r?.dataset)
  const watching=!!r&&r.id===run?.id
  showTraining(r,watching,r&&!d?.custom&&r.name===d?.name?t(r.name):r?.name)
  panel(run)
  agentView(!!r)
  if(watching)$('lines').innerHTML=activity(6)
}
function render(){
  const r=run,working=r?.status==='training',s=working&&r.team?fitSteps(r).at(-1):r?.steps.at(-1),m=r?.report
  document.body.classList.toggle('running',working)
  liveView()
  $('start').innerHTML=working?icon('stop')+t('Stop run'):busy()?icon('eye')+t('Live'):icon('play')+t('Start training')
  $('start').classList.toggle('cancel',working)
  $('try-model').hidden=working
  $('try-model').disabled=!ready()
  $('start').disabled=waiting||activeChat
  $('export').disabled=!ready()
  $('report').disabled=!ready()
  $('status').textContent=working&&r.team?t('Training')+' · '+tr('round')+' '+((r.team.events.at(-1)?.round??0)+1):working?(r.log[0]?.agent==='Mentor'?t('Reviewing'):s?t('Training')+' '+Math.floor(s.step/s.total*100)+'%':t('Starting')):t(ready()?'Model ready':r?.status||'Idle')
  $('run-description').textContent=r?[!selected()?.custom&&r.name===selected()?.name?t(r.name):r.name,methodName(r)].join(' · '):''
  const summary=m?t('{0} correct routes and {1} correct holds out of {2} tests.',m.knownCorrect??m.correct-m.unknown+m.unknownSent,m.unknown-m.unknownSent,m.total):eventText(r?.log?.[0]?.message||'Start training to see results.')
  $('summary').textContent=summary
  $('run-name').textContent=r?num(r):t('Run history')
  $('summary').dataset.run=r?.id||''
  $('summary').dataset.review=m?.wrong+m?.unknownSent>0?'yes':'no'
  $('summary').dataset.note=m?t('{0} held for review',m.review):working?t('Training')+' '+t(s?.mode||''):''
  $('status').dataset.state=r?.status||'idle'
  $('run-name').title=$('status').textContent
  $('run-name').parentElement.title=r?.name||'Runs'
  const a=m?.accuracy??s?.accuracy,b=m?.coverage??s?.coverage
  const measure=(name,v)=>'<div><span>'+t(name)+'</span><b>'+pct(v).replace('%','<small>%</small>')+'</b></div>'
  $('measure').innerHTML='<div class="measure">'+measure(m?'Test accuracy':'Validation',a)+measure('Coverage',b)+'</div>'
  $('curve').innerHTML=t(metric==='loss'?(r?.config.mode==='LoRA'?'Training loss':'Validation loss'):'Validation accuracy')+icon('switch')
  const measured=working&&r.team?r.team.events.findLast(e=>e.curve):null
  $('axis').textContent=r?(measured?tr('round')+' '+(measured.round+1)+' · '+t(s.mode)+' · ':'')+t('Epochs')+' · '+r.config.epochs:''
  chart()
  examples()
  if(modal.open&&stage==='log'){
    if(working)body.innerHTML=activity(1000)
    else if(!$('tape'))runLog()
  }
}
function events(){
  // An explicit selection has priority over updates from other tabs.
  // Reconcile the snapshot once the requested model is in place.
  const reconcile=async id=>{
    const pending=pendingSelection
    if(pending)await pending
    if(pendingSelection)return
    return refresh(pending?run?.id:id)
  }
  const feed=new EventSource('/api/events')
  feed.onopen=()=>{
    $('network').innerHTML='<b class="dot"></b> '+t('Local')
    $('network').classList.remove('offline')
    disconnected(false)
    reconcile(run?.id).catch(error)
  }
  feed.onerror=()=>{disconnected(true);$('network').innerHTML='<b class="dot"></b> '+t('Offline');$('network').classList.add('offline')}
  let loading,updatedFits=false
  feed.onmessage=e=>{
    const p=JSON.parse(e.data)
    if(p.status!=='training'){
      const follow=!run||run.id===p.id||waiting
      reconcile(follow?p.id:run.id).then(()=>{
        if(p.status==='ready'&&run?.id===p.id)
          document.dispatchEvent(new CustomEvent('echo-visit',{detail:{id:'summary',run:p.id}}))
      }).catch(error)
      return
    }
    if(activeRun?.id!==p.id||p.step&&p.step.step>activeRun.steps.length+1||
        p.work&&p.work.seq>(activeRun.team?.events.length??0)+1){
      if(loading!==p.id){
        loading=p.id
        reconcile(!run||waiting?p.id:run.id).catch(error).finally(()=>{if(loading===p.id)loading=null})
      }
      return
    }
    if(p.work)ingest(activeRun,p)
    if(p.work?.curve)updatedFits=true
    if(p.step&&p.step.step>activeRun.steps.length)activeRun.steps.push(p.step)
    if(p.activity&&activeRun.log[0]?.message!==p.activity.message)activeRun.log.unshift(p.activity)
    if(!queued){
      queued=true
      requestAnimationFrame(()=>{
        queued=false
        const draw=updatedFits
        updatedFits=false
        if(activeRun?.team){
          if(draw&&activeRun.id===run?.id)return render()
          if(activeRun.id===run?.id){
            $('status').textContent=t('Training')+' · '+tr('round')+' '+((run.team.events.at(-1)?.round??0)+1)
            if(modal.open&&stage==='log')body.innerHTML=activity(1000)
          }
          liveView()
        }else if(activeRun&&activeRun.id===run?.id)render()
        else liveView()
      })
    }
  }
}
window.addEventListener('hashchange',()=>{if(modal.open)close()})
new ResizeObserver(chart).observe($('graph'))
async function start(){
  if(busy()&&run?.id!==lab.busy)return refresh(lab.busy)
  if(busy()){await api('stop',{id:lab.busy});await refresh(run?.id);return}
  $('toast').hidden=true
  waiting=true
  $('start').disabled=true
  try{
    const team=$('method').value==='Team'
    const conf={dataset:source().id,mode:team?'Auto':$('method').value,team,epochs:+$('epochs').value,seed,observe:!team&&observe,mentor,name:customName}
    const next=await api('train',conf)
    setupDirty=false
    customName=''
    close()
    await refresh(next.id)
    jump('lab',false,false)
  }finally{waiting=false;$('start').disabled=false}
}
function advanced(){
  const lora=$('method').value==='LoRA'
  show('Advanced settings','<label>Run name<input id="name" class="input" maxlength="48" value="'+esc(customName)+'" placeholder="'+esc(source().name)+'"></label><label>Random seed<input class="input" type="number" id="seed" min="0" max="4294967295" value="'+seed+'"></label>'+
    ($('method').value==='Team'?'<p>'+tr('explain')+'</p>':lora?'<p>MLX · SmolLM2 135M · rank 8 · last 8 layers · batch 8. Validated after each epoch.</p>':
    '<label class="setting"><input type="checkbox" id="observe" '+(observe?'checked':'')+'><span><b>Slow playback of training steps</b><small>Pause briefly between real training passes to follow the live graph. Turn off for full speed.</small></span></label>'+
    '<label class="setting"><input type="checkbox" id="mentor" '+(mentor?'checked':'')+(lab.capabilities.teacher?'':' disabled')+'><span><b>Qwen mentor</b><small>'+ (lab.capabilities.teacher?'Local Qwen proposes practice examples from a missed validation case. The trainer only keeps updates with a measurable gain and no validation regressions.':'Connect a local Qwen GGUF to enable the mentor.')+'</small></span></label>')+
    btn('Save settings','saveConfig','check','','primary'))
}
function guide(){
  show('Inside the lab','<img class="banner" src="art/lesson.png?v=9" alt="Echo teaching a school of tadpoles"><h3>Meet Echo 04</h3><p>Tap a little swimmer to take the lead. Tap the leader to bring Echo back.</p><p>Drag Echo to change the viewing angle. Tap the water to guide Echo. Open the expanded view to swim, spin, zoom or download a transparent PNG. Without WebGL 2, the group swims in 2D.</p><h3>Echo + 5</h3><p>'+tr('explain')+'</p><h3>Train a classifier</h3><p>Choose a dataset and start training. Auto-select compares representations, replays difficult training examples and uses validation data to pick a review threshold and a checkpoint. The test split is scored separately. A first local run is created for you.</p><h3>Try the model</h3><p>Send a message in the playground. Each prediction suggests a route. Uncertain cases are held for review. No external tools run. Teach a fresh example to adjust a CPU model and undo it at any time.</p><h3>Take it with you</h3><p>Export a CPU model as a standalone HTML app or JSON weights. LoRA produces an adapter for SmolLM2. Treat exports as private, especially on your own data.</p>'+btn('Compare training methods','methods','network')+btn('Source and local setup','source','code'))
}
function methods(){
  show('Training methods','<p>Every method learns to route a message to one of your labels. A low score sends it to human review.</p>'+[
    ['Echo + 5',tr('explain')],
    ['Auto-select','Trains all three CPU models. Selection penalizes wrong answers and false accepts on validation data.'],
    ['Word model','A sparse linear classifier that learns which words matter.'],
    ['Subword model','Uses character trigrams to recognize shared word fragments.'],
    ['Hybrid model','Combines words, subwords and neighboring word pairs.'],
    ['SmolLM2 · LoRA','Trains low-rank updates to attention layers for label selection. Compares against the frozen 135M model. Requires the MLX runtime on Apple silicon.']
  ].map(([t,p])=>'<div class="item"><b>'+t+'</b><p>'+p+'</p></div>').join('')+btn('Local setup','source','code'))
}
function sourceView(){
  show('Open source','<div class="word"><img src="art/'+(document.documentElement.dataset.theme==='dark'?'spyrm':'spyrm-ink')+'.svg" alt="spyrm"></div><p>Version 0.28.0 · MIT. Source code, model recipes, tests, dataset notices and a command-line client. No private runs or downloaded model weights are included.</p>'+
  anchor('/spyrm-offline.html','Offline trainer · HTML','download')+anchor('/api/source','Download source ZIP','download','primary')+'<h3>Run locally</h3><p>Extract the ZIP and open its folder in a terminal with Node.js 22 or newer.</p><pre>npm test\nnpm start</pre>'+
  '<h3>Optional language models</h3><p>For local LoRA training, see docs/mlx.md. For Qwen, set SPYRM_TEACHER to a local Qwen3.5 GGUF and install llama.cpp.</p><pre>python3 scripts/setup-mlx.py --install</pre>'+
  '<p>SmolLM2 on MLX · '+(lab.capabilities.lora?'connected':'not configured')+'<br>Qwen mentor · '+(lab.capabilities.teacher?'connected':'not configured')+'</p><p class="note">Travel desk uses CLINC150 by Larson et al. (2019), CC BY 3.0. The source includes the dataset license and provenance.</p>')
}
function settings(){
  show('Lab settings','<div class="prefrow"><label>Appearance<select id="mode-option" class="input"></select></label><label>Language<select id="lang-option" class="input"></select></label></div><p class="note">Language changes the interface. Examples and labels stay in their original language.</p><label class="setting"><input id="calm" type="checkbox" '+(globalThis.spyrmPrefs?.read('calm')==='1'?'checked':'')+'><span><b>Reduce motion</b><small>Pause automatic swimming and blinking. You can still rotate Echo manually.</small></span></label><p>Training files and results are stored on this machine. Delete runs in Runs and remove private data from Datasets. The application never sends examples to a cloud provider.</p>'+btn('Lab guide','guide','help')+btn('Source and runtimes','source','code'))
  for(const [id,main] of [['mode-option','theme'],['lang-option','language']]){
    const picker=$(id),base=$(main)
    picker.innerHTML=base.innerHTML
    picker.value=base.value
    picker.onchange=()=>{base.value=picker.value;base.onchange()}
  }
  $('calm').onchange=e=>{globalThis.spyrmPrefs?.write('calm',e.target.checked?'1':'0');motion()}
}


function exportsView(){
  if(!ready())return
  show('Export model','<p>'+esc(run.name)+' · '+run.mode+' · '+pct(run.report.accuracy)+' '+t('Test accuracy')+'</p>'+
    (isLora()?anchor(link(run.id,'adapter'),'MLX + PEFT adapters','download','primary')+'<p>Includes the scoring script and class order. Requires the same SmolLM2 checkpoint.</p>':
      anchor(link(run.id,'app'),'Offline HTML app','download','primary')+anchor(link(run.id,'weights'),'Model weights · JSON'))+
    anchor(link(run.id,'report'),'Run report · JSON')+'<p class="notice">Keep these files private. Models can contain learned vocabulary. The report includes test messages, outputs and correction history.</p>')
}
function report(){
  if(!ready())return toast('Open a completed run to view evaluation.')
  const r=run,m=r.report
  const delta=(m.accuracy-m.baseline)*100
  const previous=lab.runs.filter(v=>v.id!==r.id&&v.status==='ready'&&v.fingerprint===r.fingerprint)
  const rows=m.details.filter(v=>v.label!==v.route)
  show(t('Evaluation')+' · '+r.name,statrow(['Test accuracy',pct(m.accuracy)],['Coverage',pct(m.coverage)],['Correct',m.correct+' / '+m.total])+
    '<p>'+esc(t('{0} scored {1}. Difference from baseline: {2} percentage points.',m.baselineName||'Centroid baseline',pct(m.baseline),(delta>=0?'+':'')+delta.toFixed(1)))+'</p>'+
    '<div class="notice">'+(m.replay?t('Replayed after edits. Use a fresh test split for independent evidence.')+' ':'')+
    t('{0} of {1} unrelated messages were accepted. {2} incorrect routes. Keep a human in the loop.',m.unknownSent,m.unknown,m.wrong)+'</div>'+
    '<p>'+t('Accuracy includes correct holds. Coverage is the share routed automatically. {0} messages fell below the {1} threshold. Scores are uncalibrated.',m.review,pct(r.cut))+'</p>'+
    btn('Test on fresh examples','challenge','test','','primary')+
    '<h3>Validation checkpoints</h3>'+table(['Model','Epoch','Accuracy',isLora()?'Selected':'Score'],m.attempts.map(v=>[(r.mode===v.mode?'✓ ':'')+v.mode,v.epoch,pct(v.accuracy),isLora()?'Yes':v.score.toFixed(3)]))+
    (isLora()?'':r.team?'<p>'+tr('choices')+'</p>':'<p>The highest score wins. It rewards correct routes and penalizes wrong routes and false accepts. A model with higher accuracy can still make more costly mistakes.</p>')+
    '<p>'+date(r.started)+' · '+t('{0} elapsed',ms(r.elapsed))+' · '+t('{0} trainer',ms(r.computeMs))+' · '+t('Seed')+' '+r.config.seed+
      (m.memory?' · '+Math.ceil(m.memory/1048576)+' MiB peak MLX memory':'')+'</p>'+
    (previous.length?'<h3>Compare on the same dataset</h3><select id="compare" class="input">'+option('','Select a run')+previous.map(v=>option(v.id,num(v)+' · '+v.mode+' · '+pct(v.accuracy))).join('')+'</select><div id="comparison"></div>':'')+
    (r.lesson?'<h3>Mentor proposals</h3><p>Each proposal needs to fix at least one case and preserve every correct validation case and prior correction.</p>'+table(['Practice message','Label','Fixed','Lost','Kept'],r.lesson.map(s=>[s.text,s.label,s.gained,s.lost,s.accepted?'Yes':'No'])):'')+
    '<h3>Test cases</h3><select id="showcases" class="input">'+option('miss',t('Missed')+' · '+rows.length)+option('hold',t('Held for review')+' · '+m.review)+option('all',t('All')+' · '+m.total)+'</select><div id="cases"></div>'+btn('Export','export','download'),'wide')
  function cases(){
    const view=$('showcases').value,filtered=view==='all'?m.details:view==='hold'?m.details.filter(x=>x.route==='oos'):rows
    $('cases').innerHTML=filtered.length?table(['Message','Expected','Result','Score'],filtered.map(c=>[c.text,label(c.label),label(c.route),pct(c.score)])):'<p>'+t('No cases here.')+'</p>'
  }
  $('showcases').onchange=cases;cases()
  if($('compare'))$('compare').onchange=async e=>{
    const box=$('comparison')
    try{
      if(!e.target.value){box.innerHTML='';return}
      const v=await api('run?id='+e.target.value)
      let gains=0,losses=0
      const diffs=m.details.flatMap((a,i)=>{
        const b=v.report.details[i]
        if(b.route===a.route)return []
        if(a.route===a.label)gains++
        if(b.route===b.label)losses++
        return [[a.text,label(b.route),label(a.route),label(a.label)]]
      })
      box.innerHTML='<p>'+num(v)+' · '+t('{0} fixed · {1} lost',gains,losses)+'</p>'+table(['Changed case','Other','This run','Expected'],diffs)
    }catch(e){error(e)}
  }
}
function showData(d){
  show(d.custom?d.name:t(d.name),'<p translate="no">'+esc(d.custom?d.description:t(d.description))+'</p>'+statrow(['Train',d.counts.train],['Validation',d.counts.val],['Test',d.counts.test])+
    '<div class="inline wrapline">'+btn('Use dataset','use','play',d.id,'primary')+btn('Export JSONL','dump','download',d.id)+(d.custom&&!d.source?btn('Delete','forget','trash',d.id):'')+'</div>'+
    '<div class="inline wrapline"><select class="input" id="split">'+options(['train','val','test'],x=>({train:'Training',val:'Validation',test:'Test'}[x]))+'</select><input class="input" id="filter" placeholder="Search labels and messages" aria-label="Search examples"></div><div id="data-table">Loading…</div>','wide')
  const host=$('data-table'),find=$('filter'),split=$('split')
  api('data?id='+d.id).then(data=>{
    function showRows(){
      const matches=data[split.value].filter(row=>row.join(' ').toLowerCase().includes(find.value.toLowerCase()))
      host.innerHTML='<p>'+t('{0} examples',matches.length)+'</p>'+table(['Message','Label'],matches.map(r=>[r[0],label(r[1])]))
    }
    find.oninput=split.onchange=showRows;showRows()
  }).catch(error)
}
function importView(){
  show('Add dataset','<p>CSV, TSV, JSON or JSONL. Include text and label fields with at least five distinct messages for each of 2–24 labels. Optionally include two or more unrelated messages labeled oos. The lab makes separate training, validation and test splits.</p>'+
    '<label>Name<input class="input" id="import-name" maxlength="48" value="My dataset"></label><input type="file" id="upload" accept=".csv,.tsv,.json,.jsonl,.txt"><textarea rows="7" placeholder="label,text&#10;docs,How do I install the app?" id="raw" maxlength="750000"></textarea>'+
    '<details><summary>Learn from agent conversations</summary><p>Use one approved tool decision per JSONL line. Only the user message and tool name are kept. Use a unique conversation ID. Exclude private information and review all labels before importing.</p><pre>{"approved":true,"conversation_id":"t1","messages":[{"role":"user","content":"Is the API down?"},{"role":"assistant","tool_calls":[{"type":"function","function":{"name":"status"}}]}]}</pre></details>'+
    '<p class="note">Use consented examples. Imported messages stay on this device, stored in plain text.</p><p id="err" role="alert"></p><div class="inline wrapline">'+btn('Import dataset','saveData','upload','','primary')+btn('Fill sample','fill')+'</div>')
  $('upload').onchange=async e=>{
    const f=e.target.files[0];if(!f)return
    if(f.size>3000000)return toast('File too large.')
    const text=await f.text()
    if($('raw')){$('raw').value=text;$('import-name').value=f.name.split('.')[0].slice(0,48)}
  }
}
function use(id){
  manualLab()
  close();$('ds').value=id;syncSetup();setupDirty=true;jump()
  toast('Dataset selected. Start training when ready.')
}
function saveFile(name,text){
  const a=document.createElement('a'),file=new Blob([text],{type:'application/octet-stream'})
  a.href=URL.createObjectURL(file);a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),4000)
}
function updateAnswer(){
  if(!previewResult)return
  const box=$('answer')
  const p=previewResult[0]
  box.dataset.run=run.id
  box.dataset.note=p.route==='oos'?t('Held for review'):label(p.route)+' · '+pct(p.score)
  box.dataset.review=p.route==='oos'?'yes':'no'
  box.innerHTML=prediction(...previewResult)
  if(previewResult[3])box.querySelector('.prediction .inline')?.insertAdjacentHTML('beforeend',btn(tr('network'),'network','network'))
  translateDialog(box)
}
function prediction(p,text,latency){
  const bars=Object.entries(p.scores).sort((a,b)=>b[1]-a[1]).slice(0,3)
  return '<div class="prediction"><div class="head"><h3 translate="no">'+esc(label(p.route))+'</h3><small>'+t('{0} score',pct(p.score))+' · '+(latency<1?'&lt;1 ms':ms(latency))+'</small></div>'+
    (p.route==='oos'?'<p>Held for review. No tool was called.</p>':'')+
    bars.map(([l,v])=>'<div class="bar"><span translate="no">'+esc(label(l))+'</span><i><b style="width:'+(100*v).toFixed(2)+'%"></b></i><small>'+pct(v)+'</small></div>').join('')+
    (isLora()?'<p>LoRA edits require a new run.</p>':'<div class="inline"><select aria-label="Correct label" class="input" id="truth">'+options(run.labels,label)+'</select>'+btn('Teach','teach','tune')+'</div>')+'</div>'
}
async function classify(text,preview=false){
  if(!ready()||!text.trim())return
  const key=predictKey=Symbol(),id=run.id
  delete $('answer').dataset.run;delete $('answer').dataset.note
  $('send').disabled=true
  $('answer').textContent=t('Running locally…')
  try{
    const out=await api('predict',{id,texts:[text],inspect:true})
    if(run?.id!==id||predictKey!==key)return
    lastPrediction=text;previewResult=[out.predictions[0],text,out.ms,out.network]
    updateAnswer()
    if($('truth'))$('truth').value=selected().correctionSample===text?selected().correctionLabel:out.predictions[0].best==='oos'?run.labels[0]:out.predictions[0].best
    if(!preview){
      const p=out.predictions[0]
      $('answer').scrollIntoView({block:'nearest',behavior:document.body.classList.contains('calm')?'instant':'smooth'})
      document.dispatchEvent(new CustomEvent('echo-visit',{detail:{
        id:'answer',run:id,review:p.route==='oos',prediction:$('answer').firstElementChild
      }}))
    }
  }catch(e){if(predictKey===key)$('answer').textContent=e.message}
  finally{if(predictKey===key)$('send').disabled=!ready()}
}
$('question').oninput=()=>{
  predictKey=lastPrediction=previewResult=null;$('answer').replaceChildren();delete $('answer').dataset.note;delete $('answer').dataset.run;$('send').disabled=!ready()
}
$('test').onsubmit=e=>{e.preventDefault();classify($('question').value)}
function batch(){
  if(!ready())return toast('Select a completed run first.')
  show('Batch test','<p>Up to 100 messages, one per line. Predictions are local suggestions.</p><textarea id="batch-input" rows="6" aria-label="Batch messages">'+esc([selected()?.sample,selected()?.correctionSample].filter(Boolean).join('\n'))+'</textarea>'+btn('Classify messages','classifyAll','play','','primary')+'<div id="batch-result"></div>','wide')
}
function challenge(){
  const r=run
  const others=lab.runs.filter(v=>v.id!==r.id&&v.status==='ready'&&JSON.stringify(v.labels)===JSON.stringify(r.labels))
  const sample=r.dataset==='tools'?[
    'label,text',
    'docs,Point me to a walkthrough of configuring my first webhook.',
    'docs,How do I connect the Python SDK to my own server?',
    'human,Can a real support person get on this ticket with me?',
    'human,I need this escalated to your support manager today.',
    'releases,What fixes shipped with your most recent patch?',
    'releases,Where are the release notes for build 7.4?',
    'status,Are your sign-in servers experiencing an outage right now?',
    'status,Is your API returning errors across all regions?',
    'oos,Please review my guide to making sourdough.',
    'oos,Check the status of shipment GP-99243 for me.',
    'oos,Which albums did she release last year?',
    'oos,What is the uptime of my new home generator?'
  ].join('\n'):''
  show('Test on fresh examples','<p>'+esc(num(r)+' · '+r.name)+' · '+esc(r.mode)+'</p>'+
    '<label>Compare with<select class="input" id="challenger">'+option('','Just this model')+others.map(v=>option(v.id,num(v)+' · '+v.mode+' · '+v.name)).join('')+'</select></label>'+
    '<p>Paste 1–100 labeled messages in CSV or JSONL. Examples already in either dataset or lesson are rejected. Use fresh messages from independent conversations. Results stay in this window until you download them.</p>'+
    '<p class="note">Labels · '+esc([...r.labels,'oos'].join(', '))+'</p>'+
    '<textarea id="fresh" rows="6" aria-label="Fresh labeled examples" placeholder="label,text">'+esc(sample)+'</textarea>'+
    (sample?'<p class="note">The sample above is for practice. Replace it with your own cases for an independent check.</p>':'')+
    btn('Evaluate locally','evaluate','play','','primary')+'<div id="fresh-result"></div>','wide')
  const box=$('fresh-result'),go=body.querySelector('[data-action=evaluate]'),input=$('fresh'),other=$('challenger')
  input.oninput=other.onchange=()=>box.replaceChildren()
  go.onclick=async()=>{
    const ids=[r.id,other.value].filter(Boolean)
    go.disabled=input.disabled=other.disabled=true
    box.textContent=t('Scoring examples locally…')
    try{
      const output=await api('challenge',{ids,raw:input.value})
      const rows=output.results,names=ids.map(id=>num(lab.runs.find(x=>x.id===id)))
      box.innerHTML=table(['Run','Correct','Held','False accepts','Time'],rows.map((v,i)=>[names[i]+' · '+v.mode,v.correct+'/'+v.total,v.review,v.unknown?v.unknownSent+'/'+v.unknown:'—',ms(v.ms)]))+
        '<p class="note">Timing includes model loading. Correct holds count toward accuracy.</p>'+
        table(['Message','Expected',...names],rows[0].details.map((d,i)=>[d.text,label(d.label),...rows.map(v=>(v.details[i].route===d.label?'✓ ':'× ')+label(v.details[i].route))]))+
        btn('Download results','challengeOut','download')
      box.lastElementChild.onclick=()=>saveFile('spyrm-evaluation.json',JSON.stringify(output,null,2))
      box.scrollIntoView({block:'start'})
    }catch(e){box.textContent=e.message}
    finally{go.disabled=input.disabled=other.disabled=false}
  }
}
function planner(){
  if(!ready())return toast('Open a completed run first.')
  const r=run,d=selected()
  show('Plan an experiment','<p>'+esc(t('Echo will propose one run for {0} using the metrics from {1}. The local planner sees your goal and a summary of the run.',d.name,num(r)))+'</p>'+
    '<label>What should Echo try?<textarea rows="3" maxlength="700" id="goal">'+t('Try a different approach to reduce false accepts. Keep this run short.')+'</textarea></label>'+
    btn('Ask for a plan','propose','bubble','','primary')+'<div id="proposal" aria-live="polite"></div>','planner')
  const goal=$('goal'),box=$('proposal'),go=body.querySelector('[data-action=propose]')
  goal.oninput=()=>box.replaceChildren()
  go.onclick=async()=>{
    if(activeChat||busy())return toast('Wait for the local worker to finish.')
    go.disabled=goal.disabled=activeChat=true
    render()
    box.textContent=t('Planning locally with Qwen…')
    try{
      const p=await api('plan',{id:r.id,goal:goal.value})
      box.innerHTML=statrow(['Method',p.mode],['Epochs',p.epochs],['Seed',p.seed])+
        '<p>'+esc(p.reason)+'</p><p class="note">'+esc(d.name)+' · '+(p.mode==='LoRA'?'MLX · Apple GPU':'CPU · '+(p.mentor?'Qwen mentor enabled':'Mentor off'))+' · '+p.epochs*(p.mode==='Auto'?3:1)+' passes. The current model stays saved.</p>'+
        btn('Start this run','runPlan','play','','primary')
      box.lastElementChild.onclick=async()=>{
        if(run?.id!==r.id||run.revision!==p.revision)return toast('The selected run changed. Request a new plan.')
        if(busy()||activeChat)return toast('Wait for the local worker to finish.')
        $('ds').value=p.dataset;$('method').value=p.mode;setEpoch(p.epochs)
        seed=p.seed;mentor=p.mentor;customName='Echo · '+d.name;syncSetup()
        box.lastElementChild.disabled=true
        try{await start()}catch(e){error(e)}finally{if(box.lastElementChild)box.lastElementChild.disabled=false}
      }
      box.scrollIntoView({block:'nearest'})
    }catch(e){box.textContent=e.message}
    finally{go.disabled=goal.disabled=activeChat=false;render()}
  }
}
function chat(){
  const cap=lab.capabilities
  show('Ask Echo','<p class="note">'+(cap.teacher?'Qwen · local mentor':cap.lora?'SmolLM2 · local base model':'No local language model')+'</p><div id="chatlog"></div>'+
    (cap.teacher||cap.lora?'<div class="examples">'+btn('Explain this run','hint','','Explain this run and its limitations in 3 short sentences.','chip')+btn('Improve my model','hint','','What one experiment should I try next?','chip')+'</div><form id="ask" class="message"><input placeholder="Ask about the current run…" maxlength="900" id="ask-input" required aria-label="Ask Echo"><button class="send" aria-label="Send">'+icon('arrow')+'</button></form><p class="note">Local answers can be wrong. Echo sees recent chat and run metrics, and cannot execute actions.</p>':btn('Connect a local model','source','code')),'chat')
  if(cap.teacher||cap.lora)chatlog()
  if(cap.teacher&&ready())body.querySelector('.examples').insertAdjacentHTML('beforeend',btn('Plan a run','plan','lab','','chip inline'))
  if(!$('ask'))return
  $('ask').onsubmit=async e=>{
    e.preventDefault()
    if(activeChat||!$('ask-input').value.trim())return
    const user={role:'user',content:$('ask-input').value.trim()},id=run?.id
    $('ask-input').value=''
    messages.push(user)
    activeChat=true;chatlog();render()
    try{
      const out=await api('ask',{messages:messages.slice(-9),id})
      if(id===run?.id)messages.push({role:'assistant',content:out.answer})
    }catch(e){if(id===run?.id)messages.pop();error(e)}
    finally{activeChat=false;render();chatlog()}
  }
  $('ask-input').focus()
}
function chatlog(){
  if(!modal.open||stage!=='chat'||!$('ask'))return
  const el=$('chatlog')
  el.innerHTML='<div class="bot">'+t('I’m Echo. I can help interpret your scores or plan a new training run.')+'</div>'+messages.map(m=>'<div class="'+(m.role==='user'?'user':'bot')+'">'+esc(m.content)+'</div>').join('')+(activeChat?'<div class="bot">'+t('Thinking locally…')+'</div>':'')
  el.scrollTop=el.scrollHeight
}
function trace(run){
  const values=run.validation
  if(!Array.isArray(values)||values.length<2||!values.every(Number.isFinite))return ''
  const color=palette[run.mode]||'#73e7fb'
  const points=values.map((v,i)=>[2+112*i/(values.length-1),2+32*(1-v)])
  const last=points.at(-1)
  const description=t('Validation accuracy')+' · '+values.map(pct).join(' → ')
  return '<svg class="trace" viewBox="0 0 118 36" role="img" aria-label="'+description+'"><title>'+description+'</title>'+
    '<path d="M2 34H114M2 18H114M2 2H114" stroke="#73c2fa32" stroke-width=".65" stroke-dasharray="2 4"/>'+
    '<path d="M'+points.join('L')+'V34H2Z" fill="'+color+'" fill-opacity=".07"/>'+
    '<polyline points="'+points.join(' ')+'" fill="none" stroke="'+color+'" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>'+
    '<circle cx="'+last[0]+'" cy="'+last[1]+'" fill="'+color+'" r="2.5"/></svg>'
}
function runTitle(r){
  const d=lab.datasets.find(x=>x.id===r.dataset)
  return d&&!d.custom&&d.name===r.name?t(r.name):r.name
}
const methodName=r=>r.config.autonomous?'Echo + 5 · '+t(r.mode):r.config.team?'Echo + 5'+(r.mode?' · '+t(r.mode):''):t(r.mode||(r.config.mode==='Auto'?'Auto-select':r.config.mode))
function runItem(r){
  const state=r.status==='ready'?pct(r.accuracy):t(r.status)
  return '<div class="item record"><div class="rec">'+modelArt(r.mode||r.config.mode)+
    '<div><b translate="no">'+esc(runTitle(r))+'</b><small>'+num(r)+' · '+date(r.started)+' · '+esc(methodName(r))+'</small></div></div>'+
    '<div class="inline"><span class="score">'+esc(state)+'</span>'+btn('Open','load','arrow',r.id)+'</div></div>'
}
function plate(d){
  const parts=[['Train',d.counts.train],['Validation',d.counts.val],['Test',d.counts.test]]
  const note=t('{0} messages',number(d.rows))+' · '+t('{0} labels',d.labels.length)
  return '<article class="dataset" data-perch data-note="'+esc(note)+'">'+datasetArt(d.id)+
    '<h3 translate="no">'+esc(d.custom?d.name:t(d.name))+'</h3><p>'+esc(t(d.description))+'</p>'+
    '<div class="split"><div aria-hidden="true">'+parts.map(([,n])=>'<i style="flex:'+n+'"></i>').join('')+'</div>'+
    parts.map(([key,n])=>'<span>'+esc(t(key))+' <b>'+number(n)+'</b></span>').join('')+'</div>'+
    '<div class="inline">'+btn('Explore','inspect','eye',d.id)+btn('Use','use','arrow',d.id,'plain')+'</div></article>'
}
function modelEntry(r){
  const note=t('Validation')+' · '+t('{0} examples',number(r.counts.val))
  return '<article class="saved" data-perch data-note="'+esc(note)+'"><div class="rec">'+modelArt(r.mode)+
    '<div><small>'+num(r)+' · '+esc(methodName(r))+(r.revision?' · r'+r.revision:'')+'</small>'+
    '<h3 translate="no">'+esc(runTitle(r))+'</h3></div></div>'+
    '<div class="outcomes"><div class="trend">'+trace(r)+'</div>'+stat(t('Test accuracy'),pct(r.accuracy))+stat(t('Coverage'),pct(r.coverage))+'</div>'+
    '<div class="inline">'+btn('Open','load','arrow',r.id)+btn('Export','get','download',r.id,'plain')+'</div></article>'
}
function ledgerEntry(r){
  const working=r.status==='training',mode=methodName(r),ready=r.status==='ready'
  const state=t(ready?'Model ready':r.status)
  const note=ready?t('Test accuracy')+' '+pct(r.accuracy):state
  const trash=working?'':'<button class="small-icon" data-action="delete" title="'+t('Delete')+'" aria-label="'+esc(t('Delete')+' '+num(r))+'" data-value="'+esc(r.id)+'">'+icon('trash')+'</button>'
  return '<article class="record" data-perch data-note="'+esc(note)+'"'+(working?' data-training':'')+'>'+
    '<div class="rec"><span class="signal" data-state="'+r.status+'">'+icon(ready?'check':working?'pulse':'stop')+'</span>'+
    '<div><b translate="no">'+esc(runTitle(r))+'</b><small>'+num(r)+' · '+date(r.started)+'</small></div></div>'+
    '<div class="settings-line"><b>'+esc(mode)+'</b><small>'+t('Epochs')+' '+r.config.epochs+' · '+t('Seed')+' '+r.config.seed+'</small></div>'+
    '<div class="duration"><span class="score" data-state="'+r.status+'">'+esc(state)+'</span><small>'+(Number.isFinite(r.elapsed)?t('{0} elapsed',ms(r.elapsed)):'')+'</small></div>'+
    '<div class="inline">'+btn('Run log','viewLog','terminal',r.id,'plain')+btn('Open','load','arrow',r.id)+trash+'</div></article>'
}
const shelves={
  datasets:{root:$('plates'),limit:6,template:plate},
  models:{root:$('saves'),limit:6,template:modelEntry},
  runs:{root:$('ledger'),limit:8,template:ledgerEntry}
}
function populate(key){
  const shelf=shelves[key]
  const query=$('find-'+key)?.value.trim().toLocaleLowerCase(locale())
  const all=key==='datasets'?lab.datasets:lab.runs.filter(r=>key==='runs'||r.status==='ready')
  const matches=query?all.filter(r=>[runTitle(r),num(r),methodName(r),date(r.started),t(r.status)].join(' ').toLocaleLowerCase(locale()).includes(query)):all
  const empty=query?'No matches.':key==='models'?'Start training to create your first model.':'No runs yet.'
  const rows=shelf.all?matches:matches.slice(0,shelf.limit)
  const html=rows.map(shelf.template).join('')||'<p class="empty" role="status">'+t(empty)+'</p>'
  if(html!==shelf.html){shelf.root.innerHTML=html;shelf.html=html}
  const more=$(key).querySelector('[data-expand]')
  more.hidden=matches.length<=shelf.limit
  more.setAttribute('aria-expanded',String(!!shelf.all))
  more.innerHTML=esc(t(shelf.all?'Show less':'Show more'))+' · '+number(rows.length)+' / '+number(matches.length)+icon('down')
}
for(const key of Object.keys(shelves)){
  const search=$('find-'+key)
  if(search)search.oninput=()=>{
    shelves[key].all=false
    populate(key)
    liveView()
    collectionsReady()
  }
  $(key).querySelector('[data-expand]').onclick=()=>{
    const shelf=shelves[key]
    shelf.all=!shelf.all
    populate(key)
    collectionsReady()
    if(!shelf.all)jump(key)
  }
}
function library(){
  for(const key of Object.keys(shelves))populate(key)
  liveView()
  collectionsReady()
}
function confirmRemove(id,ds){
  show(ds?'Delete dataset?':'Delete run?','<p>This permanently removes '+(ds?'the imported dataset':'the run, local model and all its revisions')+' from this machine. Existing downloads are unaffected.</p>'+btn('Delete permanently',ds?'forgetNow':'deleteNow','trash',id,'primary cancel')+btn('Cancel','close'))
}
async function act(a,val,target){
  switch(a){
    case 'try':{
      const behavior=document.body.classList.contains('calm')?'instant':'smooth'
      $('workbench').scrollIntoView({behavior,block:'start'})
      $('question').focus({preventScroll:true})
      $('question').select()
      return
    }
    case 'start':return start()
    case 'close':return close()
    case 'new':manualLab();jump();if(!$('configure').hidden)$('ds').focus({preventScroll:true});return
    case 'load':case 'get':{
      close()
      if(a==='load')manualLab()
      const selection=pendingSelection=refresh(val,true)
      try{
        if(!await selection||run?.id!==val)return
        if(a==='get')exportsView()
        else jump()
      }finally{if(selection===pendingSelection)pendingSelection=null}
      return
    }
    case 'delete':case 'forget':return confirmRemove(val,a==='forget')
    case 'deleteNow':case 'forgetNow':await api(a==='deleteNow'?'delete':'forget',{id:val});close();return refresh(run?.id)
    case 'settings':return settings()
    case 'source':return sourceView()
    case 'guide':return guide()
    case 'methods':return methods()
    case 'history':return show(t('Run history'),lab.runs.map(runItem).join('')||'<p>No runs yet.</p>','wide')
    case 'curve':metric=metric==='loss'?'accuracy':'loss';render();return
    case 'report':return report()
    case 'challenge':return challenge()
    case 'log':return runLog()
    case 'viewLog':{
      if(val===run?.id)return runLog()
      if(val===lab.busy){await refresh(val);return runLog()}
      return runLog(await api('run?id='+encodeURIComponent(val)))
    }
    case 'follow':if(busy()&&run?.id!==lab.busy)await refresh(lab.busy);jump();return
    case 'export':return exportsView()
    case 'network':
      if(previewResult?.[3]){
        show(tr('network')+' · '+t(previewResult[3].mode),'<p translate="no">'+esc(previewResult[1])+'</p><div id="prediction-network"></div>','wide')
        drawTrace($('prediction-network'),previewResult[3])
      }
      return
    case 'reset':$('ds').value='tools';$('method').value='Team';seed=42;mentor=false;customName='';observation(true);setEpoch(8);syncSetup();setupDirty=true;return toast('Training setup reset')
    case 'advanced':return advanced()
    case 'saveConfig':{
      const n=Number($('seed').value)
      if(!Number.isInteger(n)||n<0||n>4294967295)throw Error('Use a whole number between 0 and 4294967295.')
      seed=n;customName=$('name').value.trim()
      if($('observe')){observation($('observe').checked);mentor=$('mentor').checked}
      setupDirty=true;syncSetup();close();return toast('Settings saved for the next run')
    }
    case 'import':return importView()
    case 'inspect':return showData(lab.datasets.find(d=>d.id===(val||source().id)))
    case 'use':return use(val)
    case 'dump':case 'fill':{
      const data=await api('data?id='+(val||'inbox'))
      const out=Object.values(data).flat().map(([text,label])=>JSON.stringify({text,label})).join('\n')
      if(a==='dump')return saveFile('spyrm-data.jsonl',out)
      $('raw').value=out;$('import-name').value='Inbox copy';return
    }
    case 'saveData':{
      try{
        const d=await api('import',{name:$('import-name').value,raw:$('raw').value})
        await refresh(run?.id);use(d.id)
      }catch(e){$('err').textContent=e.message}
      return
    }
    case 'sample':$('question').value=val;return classify(val)
    case 'teach':{
      const text=lastPrediction
      if($('question').value!==text)throw Error('Test the changed message before teaching.')
      const result=await api('teach',{id:run.id,text,label:$('truth').value,revision:run.revision})
      await refresh(run.id)
      if(result.accepted){await classify(text);toast(result.message)}
      else show('Checkpoint retained','<p>'+esc(result.message)+'</p>'+(result.lost?table(['Case','Before','After'],result.regressions.map(c=>[c.text,c.before,c.after])):'')+btn('Back to playground','close'))
      return
    }
    case 'undo':await api('undo',{id:run.id,revision:run.revision});await refresh(run.id);if(lastPrediction)await classify(lastPrediction);return toast('Previous revision restored')
    case 'batch':return batch()
    case 'classifyAll':{
      const texts=$('batch-input').value.split('\n').map(s=>s.trim()).filter(Boolean)
      const box=$('batch-result')
      target.disabled=true
      try{
        const {predictions}=await api('predict',{id:run.id,texts})
        box.innerHTML=table(['Message','Route','Score'],predictions.map((p,i)=>[texts[i],label(p.route),pct(p.score)]))+btn('Download JSON','batchOut','download')
        box.lastElementChild.onclick=()=>saveFile('predictions.json',JSON.stringify(predictions.map((p,i)=>({text:texts[i],...p}))))
      }finally{target.disabled=false}
      return
    }
    case 'chat':return chat()
    case 'plan':return planner()
    case 'hint':$('ask-input').value=t(val);$('ask').requestSubmit();return
  }
}
document.addEventListener('click',e=>{
  const target=e.target.closest('[data-action]')
  if(target&&!target.disabled)act(target.dataset.action,target.dataset.value,target).catch(error)
})
icons()
preferences(()=>{
  const truth=$('truth')?.value
  for(const option of $('ds').options){
    const d=lab.datasets.find(x=>x.id===option.value)
    if(d)option.textContent=d.custom?d.name:t(d.name)
  }
  syncSetup();render();library();updateAnswer()
  if($('truth')&&truth)$('truth').value=truth
  $('network').innerHTML='<b class="dot"></b> '+t($('network').classList.contains('offline')?'Offline':'Local')
  if(modal.open&&$('lang-option'))settings()
})
document.addEventListener('palettechange',()=>{if(lab.datasets.length)library()})
setupSections(toast)
connectAgents({api,rerender:liveView,error,
  inspect:async id=>{
    try{
      if(!await refresh(id,true)||run?.id!==id)return
      manualLab()
      $('workbench').scrollIntoView({block:'start',behavior:document.body.classList.contains('calm')?'instant':'smooth'})
    }catch(e){error(e)}
  },
  changed:async id=>{
    if(lab.runs.some(r=>r.id===id))return
    try{
      const next=await api('state')
      if(!activeRun&&!next.busy){lab.runs=next.runs;library()}
    }catch(e){error(e)}
  }
})

// Track only finite startup work. The live event stream stays open.
const firstRun=refresh(globalThis.spyrmPrefs?.read('lastRun'),true,true).then(events).catch(e=>{
  document.dispatchEvent(new CustomEvent('spyrm-ready',{detail:{failed:true}}))
  error(e)
})
startPond(firstRun)
