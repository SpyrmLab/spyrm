// SPDX-License-Identifier: MIT
// Only language and theme persist. Examples, the fitted model and the test
// report stay in memory until the visitor chooses to download the model.
import {predict,core} from './predictor.mjs'
import {icons,icon} from './icons.mjs'
import {languages,translate} from './play-text.mjs'

const $=id=>document.getElementById(id)
const lang=$('language'),theme=$('theme'),groups=$('groups'),message=$('message')
const dark=matchMedia('(prefers-color-scheme: dark)')
const words={
 device:'Training device|Dispositivo de entrenamiento|Processeur d’entraînement|Trainingsgerät|Dispositivo de treino|学習デバイス|학습 장치|训练设备|Perangkat latihan',
 cancelFit:'Stop training|Detener|Arrêter|Stoppen|Parar|停止|중지|停止|Hentikan',
 gpuFailed:'WebGPU could not finish this run. Choose CPU and retry.|WebGPU no completó el entrenamiento. Selecciona CPU y vuelve a intentarlo.|Échec du calcul WebGPU. Sélectionnez CPU et réessayez.|WebGPU konnte das Training nicht abschließen. Mit CPU erneut versuchen.|O WebGPU falhou. Selecione CPU e tente novamente.|WebGPUでは完了できませんでした。CPUで再試行してください。|WebGPU가 완료되지 않았습니다. CPU로 다시 시도하세요.|WebGPU 未能完成训练。请改用 CPU 重试。|WebGPU gagal menyelesaikan latihan. Pilih CPU dan coba lagi.',
 teach:'Train a classifier|Entrena un clasificador|Entraîner un classifieur|Klassifikator trainieren|Treine um classificador|分類器を訓練|분류기 학습|训练分类器|Latih model klasifikasi',
 sub:'Teach a small model to sort messages by label. It runs only in this tab.|Enseña a un modelo pequeño a clasificar mensajes por etiqueta en esta pestaña.|Apprenez à un petit modèle à trier les messages par catégorie dans cet onglet.|Trainiere in diesem Tab ein kleines Modell, das Nachrichten nach Kategorien sortiert.|Ensine um modelo pequeno a classificar mensagens por rótulo nesta aba.|このタブ内でメッセージをラベルごとに振り分ける小さなモデルを訓練します。|이 탭에서 메시지를 라벨별로 분류하는 작은 모델을 학습시킵니다.|在此标签页内训练一个按标签分类消息的小模型。|Ajari model kecil mengelompokkan pesan berdasarkan label. Model hanya berjalan di tab ini.',
 examples:'Examples|Ejemplos|Exemples|Beispiele|Exemplos|例文|예시|示例|Contoh',
 guide:'Edit the labels and examples below. Use 2–6 labels and 5–30 different messages per label, one per line.|Edita las etiquetas y ejemplos. Usa 2–6 etiquetas y 5–30 mensajes distintos por etiqueta, uno por línea.|Modifiez les libellés et les exemples. Utilisez 2 à 6 libellés avec 5 à 30 messages distincts chacun, un par ligne.|Ändere die Beispiele und Kategorien. Verwende 2–6 Kategorien mit je 5–30 verschiedenen Nachrichten, eine pro Zeile.|Edite os rótulos e exemplos. Use 2 a 6 rótulos e 5 a 30 mensagens diferentes por rótulo, uma por linha.|ラベルと例文を編集できます。ラベルは2～6個、各ラベルに異なる例文を5～30件、1行に1件ずつ入力します。|라벨과 예시를 수정하세요. 라벨 2~6개에 각각 다른 메시지 5~30개를 한 줄에 하나씩 입력하세요.|编辑下方标签和示例。使用 2–6 个标签，每个标签 5–30 条不同消息，每行一条。|Edit label dan contoh di bawah. Gunakan 2–6 label dengan 5–30 pesan berbeda per label, satu per baris.',
 label:'Label|Etiqueta|Libellé|Kategorie|Rótulo|ラベル|라벨|标签|Label',
 add:'Add label|Añadir etiqueta|Ajouter un libellé|Kategorie hinzufügen|Adicionar rótulo|ラベル追加|라벨 추가|添加标签|Tambah label',
 remove:'Remove label|Quitar etiqueta|Retirer le libellé|Kategorie entfernen|Remover rótulo|ラベルを削除|라벨 삭제|删除标签|Hapus label',
 outside:'Unrelated messages to hold for review (optional)|Mensajes ajenos para revisar (opcional)|Messages hors sujet à vérifier (facultatif)|Themenfremde Nachrichten zur Prüfung (optional)|Mensagens fora do escopo para revisar (opcional)|対象外として保留する例文（任意）|검토할 범위 밖 메시지 (선택)|需审核的无关消息（可选）|Pesan di luar topik untuk ditinjau (opsional)',
 train:'Train model|Entrenar modelo|Entraîner le modèle|Modell trainieren|Treinar modelo|モデルを訓練|모델 학습|训练模型|Latih model',
 training:'Training|Entrenamiento|Entraînement|Training|Treino|訓練|학습|训练|Latihan',
 test:'Held-out test|Prueba reservada|Test indépendant|Separater Test|Teste separado|未学習データでのテスト|별도 평가|留出测试|Uji data terpisah',
 errors:'Wrong routes|Rutas erróneas|Erreurs de routage|Falsch zugeordnet|Rotas incorretas|誤分類|잘못 분류됨|错误分类|Salah rute',
 scope:'These messages were reserved for testing. Holding unrelated text for review counts as correct. Small tests give rough estimates.|Estos mensajes se reservaron para la prueba. Retener texto ajeno es correcto. Las pruebas pequeñas son orientativas.|Ces messages ont été réservés au test. Retenir un message hors sujet est correct. Un petit test donne une estimation approximative.|Diese Nachrichten waren für den Test reserviert. Fremde Themen zur Prüfung zu halten ist korrekt. Kleine Tests liefern nur Schätzwerte.|Mensagens reservadas para teste. Reter mensagens fora do escopo é correto. Testes pequenos dão estimativas aproximadas.|テスト用に取り分けた例文です。対象外の保留は正解です。小規模な結果は目安です。|평가용으로 분리한 메시지입니다. 범위 밖 메시지 보류는 정답입니다. 소규모 평가는 참고용입니다.|这些消息已留作测试。无关消息交由审核视为正确。小样本结果仅供参考。|Pesan ini disisihkan untuk pengujian. Menahan pesan di luar topik untuk ditinjau dihitung benar. Hasil tes kecil hanya perkiraan.',
 try:'Try your model|Prueba tu modelo|Tester le modèle|Modell testen|Teste seu modelo|モデルを試す|모델 테스트|试用模型|Coba modelmu',
 privacy:'The JSON contains vocabulary learned from your examples. Keep private models private.|El JSON contiene vocabulario de tus ejemplos. No compartas modelos privados.|Le JSON contient des mots tirés de vos exemples. Gardez les modèles privés pour vous.|Die JSON-Datei enthält Wörter aus deinen Beispielen. Teile keine privaten Modelle.|O JSON contém palavras dos exemplos. Não compartilhe modelos privados.|JSON には例文の語彙が含まれます。非公開モデルを共有しないでください。|JSON에는 예시의 단어가 포함됩니다. 비공개 모델을 공유하지 마세요.|JSON 包含示例中的词汇，请勿分享私有模型。|JSON memuat kosakata dari contohmu. Jangan bagikan model pribadi.',
 duplicate:'Duplicate message|Mensaje repetido|Message en double|Doppelte Nachricht|Mensagem repetida|重複する例文|중복 메시지|消息重复|Pesan duplikat',
 badName:'Use distinct label names. The name “oos” is reserved.|Usa nombres distintos. «oos» está reservado.|Choisissez des noms distincts. « oos » est réservé.|Wähle verschiedene Namen. „oos“ ist reserviert.|Use nomes diferentes. “oos” é reservado.|別々の名前を指定してください。「oos」は予約語です。|서로 다른 이름을 사용하세요. “oos”는 예약어입니다.|标签名不能重复。“oos”为保留字。|Gunakan nama label berbeda. Nama “oos” dicadangkan.',
 fault:'Training unavailable. Please reload this page.|No se puede entrenar. Recarga la página.|Entraînement indisponible. Rechargez la page.|Training nicht verfügbar. Seite neu laden.|Treino indisponível. Recarregue a página.|訓練できません。再読み込みしてください。|학습할 수 없습니다. 페이지를 새로고침하세요.|无法训练，请重新加载页面。|Latihan tidak tersedia. Muat ulang halaman.'
}
const t=key=>words[key]?.split('|')[languages.indexOf(lang.value)]??translate(lang.value,key)
const name=label=>label==='oos'?t('review'):label
let worker,result,percent,attempt=0
function trainer(){
  if(worker)return worker
  const active=worker=new Worker('/teach-worker.mjs',{type:'module'})
  active.onerror=active.onmessageerror=()=>{
    if(active!==worker)return
    active.terminate()
    worker=null
    if($('train').disabled)fail(t('fault'))
  }
  return active
}
try{trainer()}catch{/* Show a localized message if a training attempt fails. */}
function palette(){
  const night=theme.value==='dark'||theme.value==='system'&&dark.matches
  document.documentElement.dataset.theme=night?'dark':'light'
  document.querySelector('[name="theme-color"]').content=night?'#060d18':'#f4fafb'
  $('home').querySelector('img').src=night?'/art/spyrm.svg':'/art/spyrm-ink.svg'
}
function localize(){
  const code=lang.value
  document.documentElement.lang=code==='zh'?'zh-CN':code==='pt'?'pt-BR':code
  percent=new Intl.NumberFormat(document.documentElement.lang,{style:'percent',maximumFractionDigits:1}).format
  document.title='Spyrm · '+t('teach')
  $('short').textContent=code==='zh'?'简中':code.toUpperCase()
  for(const e of document.querySelectorAll('[data-text]'))e.textContent=t(e.dataset.text)
  for(const id of ['language','theme','lab'])$(id).setAttribute('aria-label',t(id))
  $('progress').setAttribute('aria-label',t('training'))
  $('oos').setAttribute('aria-label',t('outside'))
  message.placeholder=t('message')
  updateGroups()
  if(result)renderReport()
}
const lines=field=>field.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
function updateGroups(){
  $('add').hidden=groups.childElementCount>=6
  for(const [i,group] of [...groups.children].entries()){
    const field=group.querySelector('textarea'),input=group.querySelector('input'),button=group.querySelector('button')
    input.placeholder=t('label')+' '+(i+1)
    input.setAttribute('aria-label',input.placeholder)
    button.hidden=groups.childElementCount===2
    button.setAttribute('aria-label',t('remove')+' '+(input.value.trim()||i+1))
    field.setAttribute('aria-label',t('examples')+' · '+(input.value.trim()||i+1))
    group.querySelector('.label-head span').textContent=lines(field).length+' / 30'
  }
}
function add(label='',texts=[]){
  const group=$('group').content.firstElementChild.cloneNode(true)
  const input=group.querySelector('input'),remove=group.querySelector('button')
  input.value=label
  group.querySelector('textarea').value=texts.join('\n')
  remove.innerHTML=icon('x')
  remove.onclick=()=>{
    group.remove()
    reset()
    $('add').focus()
  }
  groups.append(group)
  return input
}
function stop(){
  attempt++
  if(worker)worker.onmessage=null
  $('progress').hidden=true
  $('train').disabled=false
  $('fit-device').disabled=false
  $('cancel-fit').hidden=true
  $('state').textContent=''
}
function reset(){
  if($('train').disabled&&worker){worker.terminate();worker=null}
  stop()
  result=null
  $('results').hidden=true
  $('issue').hidden=true
  updateGroups()
}
function fail(reason,field){
  stop()
  $('issue').textContent=reason
  $('issue').hidden=false
  if(field===$('oos'))$('outsiders').open=true
  field?.focus()
}
function rows(){
  const labels=new Set(['oos']),seen=new Set(),out=[]
  const fields=[...groups.querySelectorAll('textarea'),$('oos')]
  for(const field of fields){
    const other=field===$('oos'),input=field.closest('article')?.querySelector('input')
    const label=other?'oos':input.value.trim(),key=label.normalize('NFKC').toLowerCase()
    const messages=lines(field)
    if(other&&!messages.length)continue
    if(!other){
      if(!key||labels.has(key))return fail(t('badName'),input)
      labels.add(key)
    }
    if(messages.length<(other?2:5)||messages.length>30)
      return fail(name(label)+' · '+t('examples')+(other?' 2–30':' 5–30'),field)
    for(const text of messages){
      const norm=core.words(text).join(' ')
      if(seen.has(norm))return fail(t('duplicate')+' · '+name(label)+' · '+text.slice(0,80),field)
      seen.add(norm)
      out.push([text,label])
    }
  }
  return out
}
$('fit-device').options[1].disabled=!navigator.gpu
$('cancel-fit').onclick=()=>{reset();$('train').focus()}
$('train').onclick=()=>{
  reset()
  const data=rows()
  if(!data)return
  try{
    const active=trainer(),id=attempt
    const gpu=$('fit-device').value==='gpu'
    $('train').disabled=true
    $('fit-device').disabled=true
    $('cancel-fit').hidden=false
    $('progress').removeAttribute('value')
    $('progress').hidden=false
    $('state').textContent=t('training')+'…'
    active.onmessage=({data})=>{
      if(active!==worker||id!==attempt||data.id!==id)return
      if(data.error)return fail(data.error==='gpuFailed'?t('gpuFailed'):data.error)
      if(data.progress){
        const {step,total,mode,accuracy}=data.progress
        $('progress').max=total
        $('progress').value=step
        $('state').textContent=mode+' · '+step+' / '+total+' · '+t('validation')+' '+percent(accuracy)
        return
      }
      stop()
      result={model:data.model,report:data.report}
      $('field-details').open=result.report.correct!==result.report.total
      renderReport()
      $('results').focus({preventScroll:true})
      $('results').scrollIntoView({block:'start',behavior:document.body.classList.contains('calm')||matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
    }
    active.postMessage({id,rows:data,progress:true,gpu})
  }catch{fail(t('fault'))}
}
function renderReport(){
  const {report:r}=result
  $('results').hidden=false
  $('split').textContent=[r.backend||'CPU',r.mode,t('training')+' '+r.counts.train,t('validation')+' '+r.counts.val,t('test')+' '+r.counts.test].join(' · ')
  $('accuracy').textContent=r.correct+' / '+r.total+' · '+percent(r.accuracy)
  $('held').textContent=r.review
  $('errors').textContent=r.wrong+r.unknownSent
  const table=$('test-cases')
  table.replaceChildren()
  for(const item of r.details){
    const row=document.createElement('div')
    if(item.route!==item.label)row.className='miss'
    const cells=[item.text,t('expected')+' · '+name(item.label),(item.route===item.label?'✓ ':'✕ ')+name(item.route)]
    for(const value of cells){
      const span=document.createElement('span')
      span.dir='auto'
      span.textContent=value
      row.append(span)
    }
    table.append(row)
  }
  classify()
}
function classify(){
  const text=message.value.trim()
  $('length').textContent=message.value.length+' / 512'
  $('reply').hidden=!result||!text
  if($('reply').hidden)return
  const p=predict(text,result.model)
  $('route').textContent=name(p.route)
  $('confidence').textContent=(p.features?t('score')+' '+percent(p.score):t('unseen'))+' · '+t('cut')+' '+percent(result.model.cut)
}
$('save').onclick=()=>{
  if(!result)return
  const a=document.createElement('a')
  a.download='spyrm-classifier.json'
  a.href=URL.createObjectURL(new Blob([JSON.stringify(result.model)],{type:'application/json'}))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),15000)
}
groups.oninput=$('oos').oninput=reset
$('add').onclick=()=>{const input=add();reset();input.focus()}
message.oninput=e=>{if(!e.isComposing)classify()}
$('clear').onclick=()=>{message.value='';classify();message.focus()}

add('Delivery',[
  'Where is my parcel now?', 'Track my delivery please', 'My package has not arrived yet',
  'Is the delivery still on schedule?', 'Please track this parcel', 'My order is running late',
  'Can I change the delivery date?', 'Where is my order?', 'Has my package shipped?',
  'I need a tracking link for my parcel', 'My delivery is a week late', 'When will my package arrive?'
])
add('Returns',[
  'Can I return these shoes?', 'Please refund this order', 'I want to return my jacket',
  'Can I exchange this shirt?', 'I need a return label', 'Please start a refund',
  'How do I exchange my jeans?', 'I want a refund for these shoes', 'Please send me the return form',
  'Can I send this back?', 'How do I return a gift?', 'Do you accept returns?'
])
theme.value=globalThis.spyrmPrefs?.read('theme')||'dark'
lang.value=globalThis.spyrmPrefs?.read('language')||'en'
if(!lang.value)lang.value='en'
if(!theme.value)theme.value='dark'
lang.onchange=()=>{globalThis.spyrmPrefs?.write('language',lang.value);localize()}
theme.onchange=()=>{globalThis.spyrmPrefs?.write('theme',theme.value);palette()}
dark.addEventListener('change',palette)
icons()
palette()
localize()
const calm=globalThis.spyrmPrefs?.read('calm')==='1'
document.body.classList.toggle('calm',calm)
document.dispatchEvent(new Event('spyrm-ready'))
if(!calm)
  import('./play-echo.mjs').then(m=>m.mount($('echo'))).catch(()=>{})
