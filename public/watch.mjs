// SPDX-License-Identifier: MIT
// A read-only entry point. All six actors and the gallery are driven by
// observations from the lab, independently of the animation clock.
import {sampleTexts} from './play-labels.mjs'
import {icons,icon} from './icons.mjs'
import {preferences,locale,t,number} from './i18n.mjs'
import {agentView,connectView,select} from './agents-view.mjs'
import {word,actors} from './agents-observe.mjs'
import './pond.mjs'
import {startPond} from './pond-start.mjs'
import {family} from './relay.mjs'
import {lessonWords} from './lang/lessons.mjs'
import {draftWords} from './lang/draft.mjs'

const $=id=>document.getElementById(id)
const languages=['en','es','fr','de','pt','ja','ko','zh','id']
const guidance={
  intro:['Spyrm is a research lab for teams sorting customer messages. Watch Echo and five agents train small models. Playground suggests a category. It can’t reply, look up restaurants or make bookings.','Spyrm adalah lab riset untuk tim layanan pelanggan. Echo dan lima agen belajar memilah pesan. Di Playground, model menyarankan kategori tanpa membalas, mencari restoran, atau memesan meja.'],
  offlineIntro:['Test how small models sort customer messages. This research demo suggests categories without replying, searching or booking.','Coba pilah pesan pelanggan dengan model kecil. Demo riset ini hanya menyarankan kategori. Ia tidak membalas, mencari tempat, atau memesan apa pun.'],
  start:['Try one message','Coba satu pesan'],books:['Echo Library','Pustaka Echo'],openSource:['Open source','Kode sumber terbuka'],
  arena:['Model Arena','Arena model'],
  private:['Pick a task to try an example in your browser. Validation counts correct decisions on data used to choose a model. Test on fresh messages before using it with customers.','Pilih tugas untuk mencoba contoh di peramban. Validasi menghitung keputusan benar pada data untuk memilih model. Uji lagi dengan pesan baru sebelum dipakai untuk pelanggan.'],
  passHelp:['Lab Pass shows which experiments met their targets and which fell short.','Lab Pass mencatat eksperimen yang mencapai sasaran dan yang gagal.']
}
const phrases={
  classification:'Classification|Clasificación|Classification|Klassifizierung|Classificação|テキスト分類|텍스트 분류|文本分类|Klasifikasi',
  research:'Language lab|Lab de idioma|Labo de langues|Sprachlabor|Lab de idiomas|言語ラボ|언어 연구실|语言实验室|Lab bahasa',
  teach:'Train your own|Entrena tu modelo|Entraîner un modèle|Selbst trainieren|Treine seu modelo|自分で学習|직접 학습|自己训练|Latih sendiri',
  lab:'Live lab|En vivo|En direct|Live-Labor|Ao vivo|ライブ|라이브|直播|Lab live',
  headline:'Echo’s lab|El lab de Echo|Le labo d’Echo|Echos Labor|Lab do Echo|Echo のラボ|Echo의 실험실|Echo 实验室|Lab Echo',
  samples:'Read their answers|Lee sus respuestas|Lire leurs réponses|Antworten ansehen|Leia as respostas|回答を見る|답변 보기|查看回答|Baca jawaban mereka',
  beforeAfter:'Before and after training|Antes y después del entrenamiento|Avant et après entraînement|Vor und nach dem Training|Antes e depois do treino|学習前と学習後|학습 전과 후|训练前后|Sebelum dan sesudah latihan',
  intro:'Echo and five agents find data, train text classifiers and learn to write. Choose an agent to see its work.|Echo y cinco agentes buscan datos, entrenan clasificadores y aprenden a escribir. Elige un agente para ver su trabajo.|Echo et cinq agents cherchent des données, entraînent des classificateurs et apprennent à écrire. Suivez le travail de chacun.|Echo und fünf Agenten suchen Daten, trainieren Textklassifikatoren und lernen zu schreiben. Wähle einen Agenten aus.|Echo e cinco agentes buscam dados, treinam classificadores e aprendem a escrever. Escolha um agente para ver seu trabalho.|Echo と5つのエージェントがデータを探し、文章の分類と執筆を学びます。エージェントを選んで作業を追いましょう。|Echo와 다섯 에이전트가 데이터를 찾고 글을 분류하고 쓰는 법을 배웁니다. 에이전트를 골라 작업을 살펴보세요.|Echo 和五位智能体搜集数据、训练文本分类器并学习写作。选择智能体查看它的工作。|Echo dan lima agen mencari data, melatih model klasifikasi teks, dan belajar menulis. Pilih agen untuk melihat aktivitasnya.',
  offlineIntro:'Echo and five agents learn from public datasets. Try a text classifier or compare their writing before and after training.|Echo y cinco agentes aprenden con datos públicos. Prueba un clasificador de texto o compara sus escritos antes y después del entrenamiento.|Echo et cinq agents apprennent sur des données publiques. Testez un classificateur de texte ou comparez leurs écrits avant et après entraînement.|Echo und fünf Agenten lernen mit öffentlichen Daten. Teste einen Textklassifikator oder vergleiche ihre Texte vor und nach dem Training.|Echo e cinco agentes aprendem com dados públicos. Teste um classificador de texto ou compare a escrita antes e depois do treino.|Echo と5つのエージェントが公開データで学習します。文章分類を試したり、学習前後の文章を比べたりできます。|Echo와 다섯 에이전트는 공개 데이터로 학습합니다. 텍스트 분류기를 사용하거나 학습 전후의 글을 비교해 보세요.|Echo 和五位智能体利用公开数据学习。试用文本分类器，或对比训练前后的作品。|Echo dan lima agen belajar dari data publik. Coba klasifikasi teks atau bandingkan tulisan mereka sebelum dan sesudah latihan.',
  connecting:'Connecting to the lab…|Conectando al laboratorio…|Connexion au labo…|Verbindung zum Labor…|Conectando ao laboratório…|ラボに接続中…|실험실 연결 중…|正在连接实验室…|Menghubungkan ke lab…',
  retrying:'Reconnecting…|Reconectando…|Reconnexion…|Neuer Verbindungsversuch…|Reconectando…|再接続中…|다시 연결하는 중…|正在重新连接…|Menyambungkan ulang…',
  getApp:'Download|Descargar|Télécharger|Download|Baixar|ダウンロード|다운로드|下载|Unduh',
  archive:'Source ZIP|Código ZIP|Code ZIP|Quellcode ZIP|Código ZIP|ソース ZIP|소스 ZIP|源码 ZIP|Kode ZIP',
  browse:'All models|Todos los modelos|Tous les modèles|Alle Modelle|Todos os modelos|全モデル|모든 모델|全部模型|Semua model',
  private:'Pick a task and try your own text. Predictions run in your browser.|Elige una tarea y prueba tu texto. Las predicciones se ejecutan en tu navegador.|Choisissez une tâche et testez votre texte. Les prédictions sont faites dans votre navigateur.|Wähle eine Aufgabe und teste deinen Text. Dein Browser berechnet die Vorhersagen.|Escolha uma tarefa e teste seu texto. As previsões rodam no navegador.|タスクを選び、自分の文章で試せます。予測はブラウザ内で行われます。|작업을 선택하고 직접 텍스트를 입력하세요. 예측은 브라우저에서 실행됩니다.|选择任务并输入自己的文本。预测在浏览器中运行。|Pilih tugas dan coba teksmu sendiri. Prediksi dijalankan di browser.'
}
function copy(key){
  const lang=locale().slice(0,2)
  const original=phrases[key]?.split('|')[languages.indexOf(lang)]
  if(Object.hasOwn(guidance,key)){
    if(lang==='id')return guidance[key][1]
    if(!original||lang==='en')return guidance[key][0]
  }
  return original??word(key)
}
const header=document.querySelector('.top'),nav=header.querySelector('nav')
const links=[...nav.querySelectorAll('a[href^="#"]')]
let queued=false,tab='events',first=true,failed=false,catalog=[],galleryKey,galleryRetry,request=0

async function api(path){
  const response=await fetch('/api/'+path,{signal:AbortSignal.timeout(18000)})
  if(!response.ok)throw Error(word('notLoaded'))
  return response.json()
}

let meter,tick,lastSeen,expiry
function showLesson(){
  const el=$('live-lesson')
  const p=lastSeen?.pulse
  const remaining=p&&45000-(Date.now()-lastSeen.updated)
  const active=!document.hidden&&remaining>0&&remaining<=50000&&actors.includes(p.actor)
  // The opening keeps its own choreography. Only a fresh lesson supplies
  // a name, and the relay handles the dive after the swimmer arrives.
  clearTimeout(expiry)
  if(active)expiry=setTimeout(showLesson,remaining)
  family.follow(active?p.actor:null)
  el.hidden=false
  document.querySelector('.language-lab').classList.toggle('running',active)
  el.href=active?'/research.html':'/research.html#samples'
  el.classList.toggle('recorded',!active)
  if(!active){
    $('live-task').textContent=copy('samples')
    $('live-progress').textContent=copy('beforeAfter')
    return
  }
  const index=languages.indexOf(locale().slice(0,2))
  const title=key=>actors.includes(key)?key+' · '+draftWords.member.split('|')[index]:(lessonWords[key]||draftWords[key])?.split('|')[index]||''
  const details=p.phase==='training'&&p.total?(p.step||0)+' / '+p.total:
    p.phase==='evaluating'&&p.decode?p.decode.row+' / '+p.decode.total:''
  $('live-task').textContent=copy('research')+(p.task?' · '+title(p.task):'')
  $('live-progress').textContent=[p.actor!==p.task?p.actor:null,title(p.phase),details].filter(Boolean).join(' · ')
}
// Prefer the small progress event on the existing connection. The HTTP
// endpoint still works with older relays and proxies that buffer events.
function onLesson(packet){
  clearTimeout(tick)
  meter?.abort()
  if(document.hidden)return
  lastSeen=packet
  showLesson()
  tick=setTimeout(nextLesson,packet.pulse?8000:15000)
}
async function nextLesson(){
  clearTimeout(tick)
  meter?.abort()
  if(document.hidden)return
  const req=meter=new AbortController()
  try{
    const res=await fetch('/api/research?view=pulse',{cache:'no-store',signal:AbortSignal.any([req.signal,AbortSignal.timeout(6000)])})
    if(!res.ok)throw Error()
    const packet=await res.json()
    if(req.signal.aborted)return
    lastSeen=packet
  }catch{
    if(req.signal.aborted)return
    lastSeen=null
  }
  showLesson()
  tick=setTimeout(nextLesson,lastSeen?.pulse?4000:15000)
}
function stopLesson(){
  meter?.abort()
  clearTimeout(tick)
  lastSeen=null
  showLesson()
}
document.addEventListener('visibilitychange',()=>document.hidden?stopLesson():nextLesson())
window.addEventListener('pagehide',stopLesson)
window.addEventListener('pageshow',e=>{if(e.persisted)nextLesson()})
if(!document.hidden)tick=setTimeout(nextLesson,typeof EventSource==='undefined'?0:1400)

// On a cold history traversal the browser restores the scroll offset while
// the live table and gallery are still empty. Save a public row, never input.
let shelf
try{
  const saved=history.state?.spyrmShelf
  if(performance.getEntriesByType('navigation')[0]?.type==='back_forward'&&
    typeof saved?.href==='string'&&Number.isFinite(saved.top))shelf=saved
}catch{/* Native restoration remains available. */}
if(shelf){
  document.documentElement.setAttribute('data-quiet','')
  const cancel=()=>{shelf=null}
  for(const event of ['wheel','touchstart','pointerdown','keydown'])
    window.addEventListener(event,cancel,{once:true,passive:true})
}
$('examples').addEventListener('click',event=>{
  const row=event.target.closest('a')
  if(!row||event.defaultPrevented||event.button||event.metaKey||event.altKey||event.ctrlKey||event.shiftKey)return
  const spyrmShelf={href:row.getAttribute('href'),top:row.getBoundingClientRect().top,focus:event.detail===0||row.matches(':focus-visible')}
  try{history.replaceState({...history.state,spyrmShelf},'')}catch{/* Private browsing. */}
})
const findRow=href=>Array.from($('examples').children).find(row=>row.getAttribute('href')===href)
async function restoreShelf(){
  if(!shelf)return
  if(document.readyState!=='complete')await new Promise(done=>window.addEventListener('load',done,{once:true}))
  await document.fonts.ready
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(!shelf)return
    const {href,top,focus}=shelf
    shelf=null
    const row=findRow(href)??$('examples').firstElementChild
    if(!row)return
    const rect=row.getBoundingClientRect()
    const edge=Math.max(header.offsetHeight+8,Math.min(top,innerHeight-rect.height-8))
    window.scrollBy({top:rect.top-edge,behavior:'instant'})
    if(focus)row.focus({preventScroll:true})
    measure()
  }))
}
function examples(){
  const el=$('examples')
  const focused=el.contains(document.activeElement)&&document.activeElement.getAttribute('href')
  el.replaceChildren()
  for(const dataset of catalog){
    const best=dataset.models.find(model=>model.champion)??dataset.models[0]
    if(!best)continue
    const a=document.createElement('a')
    a.href='/playground.html?dataset='+encodeURIComponent(dataset.id)
    a.dataset.actor=actors.includes(best.actor)?best.actor:'Echo'
    a.innerHTML='<strong></strong><span translate="no"></span><small></small>'+icon('forward')
    a.children[0].textContent=t(dataset.name)
    const prompts=sampleTexts(dataset,locale().slice(0,2))
    a.children[1].textContent=prompts[0]||dataset.sample
    a.children[2].textContent=t('Validation')+'  '+number(best.correct)+' / '+number(best.total)
    el.append(a)
  }
  if(focused)findRow(focused)?.focus({preventScroll:true})
}
async function gallery(cycle,attempt=0){
  if(!attempt&&galleryKey===cycle)return
  clearTimeout(galleryRetry)
  galleryKey=cycle
  const id=++request
  try{
    const result=await api('playground')
    if(request!==id)return
    if(result.pending)throw Error('Catalog not ready.')
    catalog=result.datasets
    examples()
    restoreShelf()
  }catch{
    // A newly connected relay may still be preparing the first models.
    // Keep the previous cards and retry even during a long standby.
    if(request!==id)return
    galleryRetry=setTimeout(()=>gallery(cycle,attempt+1),Math.min(60000,5000*2**attempt))
  }
}
window.addEventListener('pagehide',()=>{
  clearTimeout(galleryRetry)
  request++
  galleryKey=undefined
})

function position(){
  queued=false
  const base=header.offsetHeight
  if(document.documentElement.style.getPropertyValue('--mast')!==base+'px')
    document.documentElement.style.setProperty('--mast',base+'px')
  header.classList.toggle('scrolled',scrollY>12)
  // The list is transparent. Move the school visually behind the text
  // even when a visitor skipped the Observatory or froze the motion.
  header.classList.toggle('reading',scrollY>innerHeight*.36)
  const inside=!$('observations').hidden&&$('observations').getBoundingClientRect().top<=base+125
  const section=inside?(['daily','sources'].includes(tab)?tab:'observations'):'lab'
  if(document.body.dataset.page!==section)document.body.dataset.page=section
  for(const link of links){
    const on=link.hash==='#'+section
    link.classList.toggle('selected',on)
    if(on){
      link.setAttribute('aria-current','location')
      nav.style.setProperty('--marker','translateX('+link.offsetLeft+'px) scaleX('+link.offsetWidth+')')
    }else link.removeAttribute('aria-current')
  }
}
function measure(){
  if(!queued){queued=true;requestAnimationFrame(position)}
}
function navigate(){
  const page=location.hash.slice(1)
  if(!page||page==='lab'){
    window.scrollTo({top:0,behavior:document.body.classList.contains('calm')?'instant':'smooth'})
  }else if(['observations','daily','sources'].includes(page)){
    if(first)return
    select(page==='observations'?'events':page,'All',true)
  }
}
function placeLesson(connected){
  const slot=$(connected?'autopilot':'await')
  const lesson=$('live-lesson')
  if(lesson.parentElement===slot)return
  const focused=document.activeElement===lesson
  slot.querySelector('.first-actions,.auto-actions').after(lesson)
  if(focused)lesson.focus({preventScroll:true})
}
function status(snapshot,online){
  failed=!online
  placeLesson(!!snapshot)
  $('await').hidden=!!snapshot
  $('connection').hidden=online||!snapshot
  if(!online)$('connection').textContent=t('Offline')+' · '+copy('retrying')
  if(!snapshot){
    if(galleryKey==null)gallery('offline')
    $('connecting').textContent=t('Offline')+' · '+copy('retrying')
    return
  }
  if(first){
    first=false
    const restore=!!shelf
    document.fonts.ready.then(()=>requestAnimationFrame(()=>{
      if(location.hash&&!restore)navigate()
      measure()
    }))
  }
  const newest=snapshot.galleryCycle??snapshot.history[0]?.cycle
  if(online)gallery(newest??'empty')
}
function translate(){
  for(const el of document.querySelectorAll('[data-copy]'))el.textContent=copy(el.dataset.copy)
  const library=document.querySelector('.library-entry')
  library.title=library.ariaLabel=copy('books')
  library.querySelector('span').textContent=locale()==='id-ID'?'Pustaka':'Library'
  const download=document.querySelector('.download-entry')
  if(download)download.title=download.ariaLabel=copy('getApp')+' Spyrm'
  document.title='Spyrm · '+copy('lab')
  $('connecting').textContent=failed?t('Offline')+' · '+copy('retrying'):copy('connecting')
  examples();measure();showLesson()
}
placeLesson(false)
icons()
preferences(()=>{agentView();translate()})
translate()
position()
for(const link of document.querySelectorAll('a[href^="#"]')){
  link.addEventListener('click',e=>{
    if(e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return
    e.preventDefault()
    if(link.hash!==location.hash)history.pushState(null,'',link.hash)
    navigate()
  })
}
window.addEventListener('hashchange',navigate)
window.addEventListener('scroll',measure,{passive:true})
new ResizeObserver(measure).observe(header)
connectView({api,status,pulses:true,lesson:onLesson,heading:()=>copy('headline'),selected:view=>{tab=view;measure()}})

// Allow the pond to appear even if the stream or archive is offline.
startPond()
$('specimen').addEventListener('click',()=>{
  if(!first&&!$('specimen').classList.contains('ready3d'))select('events','Echo',true)
})
