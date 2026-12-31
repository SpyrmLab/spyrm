// SPDX-License-Identifier: MIT
// Only preferences persist. The trainer exports the model only on request.
import {predict,core} from './predictor.mjs'
import {icons,icon} from './icons.mjs'
import {languages,translate} from './play-text.mjs'

const $=id=>document.getElementById(id)
const lang=$('language'),theme=$('theme'),groups=$('groups'),message=$('message')
const dark=matchMedia('(prefers-color-scheme: dark)')
const words={
 pauseEcho:'Pause animation|Pausar animación|Mettre en pause|Animation anhalten|Pausar animação|アニメーションを一時停止|애니메이션 일시 정지|暂停动画|Jeda animasi',
 offline:'Offline|Sin conexión|Hors ligne|Offline|Offline|オフライン|오프라인|离线|Luring',
 originalData:'Examples and labels stay in their original language for this run.|Se conservan el idioma de los ejemplos y las etiquetas de este entrenamiento.|Les exemples et libellés restent dans leur langue d’origine pour cet essai.|Beispiele und Kategorien bleiben für diesen Lauf in ihrer Originalsprache.|Os exemplos e rótulos deste treino mantêm o idioma original.|この実行では例文とラベルを元の言語のまま表示します。|이 학습의 예시와 라벨은 원래 언어로 표시됩니다.|此轮示例和标签保留原语言。|Contoh dan label untuk latihan ini tetap dalam bahasa aslinya.',
 localFit:'Trained in this tab|Entrenamiento en esta pestaña|Entraînement dans cet onglet|Training in diesem Tab|Treino nesta aba|このタブで訓練|이 탭에서 학습|在此标签页训练|Dilatih di tab ini',
 library:'Library|Biblioteca|Bibliothèque|Bibliothek|Biblioteca|ライブラリ|라이브러리|资料库|Pustaka',
 addOutside:'Use 8 off-topic examples|Usar 8 ejemplos ajenos|Utiliser 8 exemples hors sujet|8 fremde Beispiele einsetzen|Usar 8 exemplos fora do tema|対象外の例を8件追加|관련 없는 예시 8개 사용|使用 8 条无关示例|Pakai 8 contoh di luar topik',
 outsideHelp:'Add unrelated messages to check when the model should ask for help. These are used for validation and testing only.|Añade mensajes ajenos para la validación y la prueba. Así verás si el modelo pide ayuda.|Ajoutez des messages hors sujet pour vérifier les demandes de relecture. Ils servent seulement à la validation et au test.|Füge fremde Nachrichten hinzu, um die Übergabe zur Prüfung zu testen. Sie dienen nur zur Validierung und zum Test.|Use mensagens fora do assunto para verificar os pedidos de revisão. Elas só entram na validação e no teste.|対象外のメッセージを追加して、保留になるか確認できます。検証とテストにのみ使います。|관련 없는 메시지로 검토를 요청하는지 확인하세요. 검증과 평가에만 씁니다.|加入无关消息以检查模型是否请求人工审核。它们仅用于验证和测试。|Tambahkan pesan di luar kategori untuk menguji kapan model perlu meminta bantuan. Pesan ini hanya dipakai untuk validasi dan pengujian.',
 splitHelp:'Training finds patterns. Validation uses separate examples to choose the model and its minimum score. A third set measures accuracy.|El entrenamiento detecta patrones. La validación elige el modelo y su puntuación mínima con otros ejemplos. Un tercer grupo mide el acierto.|L’entraînement repère des motifs. La validation choisit le modèle et son seuil sur d’autres exemples. Un troisième lot mesure la réussite.|Das Training erkennt Muster. Die Validierung wählt mit anderen Beispielen Modell und Schwelle. Eine dritte Gruppe misst die Trefferquote.|O treino identifica padrões. A validação escolhe o modelo e a nota mínima com outros exemplos. Um terceiro grupo mede os acertos.|訓練でパターンを学び、別の検証例でモデルとしきい値を選びます。さらに別の例で正解率を測ります。|학습으로 패턴을 찾고 별도의 검증 예시로 모델과 기준점을 고릅니다. 세 번째 묶음으로 정확도를 잽니다.|训练发现规律。验证用另一组消息选择模型和最低分。第三组用于测试准确率。|Model belajar pola dari data latihan. Validasi memakai contoh terpisah untuk memilih model dan skor minimum. Kelompok ketiga dipakai untuk mengukur akurasi.',
 outsideCount:'Off-topic messages held for review|Mensajes ajenos retenidos|Hors sujet à vérifier|Fremde Anfragen zur Prüfung|Fora do tema em revisão|対象外で保留|검토로 보낸 무관한 메시지|转人工审核的无关消息|Pesan di luar topik yang ditandai untuk ditinjau',
 noOutside:'No off-topic messages in this test|Sin mensajes ajenos en la prueba|Aucun message hors sujet dans ce test|Keine fremden Anfragen im Test|Sem mensagens fora do tema neste teste|対象外のテスト例なし|관련 없는 평가 메시지 없음|测试不含无关消息|Tes ini belum mencakup pesan di luar topik',
 scoreHelp:'The score shows how well this one message fits a label. The threshold is the minimum score to suggest it. A high score can still be wrong.|La puntuación indica cuánto encaja el mensaje con una etiqueta. El umbral es el mínimo para sugerirla. Una puntuación alta puede fallar.|Le score indique à quel point ce message correspond au libellé. Le seuil est le minimum pour le proposer. Même un score élevé peut être trompeur.|Der Wert zeigt, wie gut diese Nachricht zur Kategorie passt. Die Schwelle ist der Mindestwert für einen Vorschlag. Auch hohe Werte können täuschen.|A nota indica o quanto a mensagem combina com um rótulo. O limiar é o mínimo para sugeri-lo. Mesmo notas altas podem errar.|スコアはこのメッセージとラベルの一致度です。提案に必要な最低値がしきい値です。高得点でも誤る場合があります。|점수는 이 메시지와 라벨이 맞는 정도입니다. 기준점은 제안에 필요한 최저 점수입니다. 높아도 틀릴 수 있습니다.|分数表示这条消息与标签的匹配程度。阈值是给出建议所需的最低分。高分也可能出错。|Skor menunjukkan seberapa cocok satu pesan dengan label. Ambang adalah skor minimum untuk menyarankan label. Skor tinggi pun bisa keliru.',
 reviewHelp:'No clear match. Ask a person to read the message or request more detail.|Sin coincidencia clara. Pide una revisión humana o más detalles.|Aucun choix clair. Demandez une relecture humaine ou des précisions.|Unklarer Treffer. Lass die Nachricht prüfen oder frage nach Details.|Sem correspondência clara. Peça uma revisão humana ou mais detalhes.|一致が不明です。人に確認を頼むか、詳細を聞いてください。|일치 여부가 모호합니다. 사람이 검토하거나 내용을 더 물어보세요.|匹配不明确。请人工审核或追问详情。|Belum ada kecocokan yang jelas. Minta seseorang memeriksa pesan atau tanyakan maksudnya kepada pengirim.',
 routeHelp:'Suggested label only. Check it before acting, especially if the message is ambiguous.|Solo es una sugerencia. Revísala antes de actuar, sobre todo si hay dudas.|Vérifiez le libellé proposé avant d’agir, surtout en cas de doute.|Prüfe den Vorschlag vor dem Handeln, besonders bei unklaren Nachrichten.|Revise o rótulo sugerido antes de agir, principalmente em caso de dúvida.|提案のみです。特に曖昧な場合、行動の前に確認してください。|제안한 라벨을 사용하기 전에 확인하세요. 모호한 메시지는 특히 주의하세요.|仅为建议标签。采取行动前请核对，尤其是含义不明时。|Model hanya menyarankan label. Periksa sebelum bertindak, terutama jika maksud pesan kurang jelas.',
 reuse:'Use the JSON in your app|Usa el JSON en tu aplicación|Utiliser le JSON dans votre application|JSON in deiner App nutzen|Use o JSON no seu aplicativo|アプリで JSON を使う|앱에서 JSON 사용|在应用中使用 JSON|Gunakan JSON di aplikasi sendiri',
 reuseHelp:'Put the JSON in the Spyrm source folder. Save this code there as check.mjs. Run node check.mjs "your message" with Node.js.|Guarda el JSON y este código como check.mjs en la carpeta del código fuente de Spyrm. Ejecuta node check.mjs "tu mensaje" con Node.js.|Placez le JSON à la racine de Spyrm. Enregistrez ce code dans check.mjs au même endroit. Lancez node check.mjs "votre message" avec Node.js.|Lege die JSON-Datei und diesen Code als check.mjs im Spyrm-Quellordner ab. Starte node check.mjs "deine Nachricht" mit Node.js.|Na pasta do código do Spyrm, salve o JSON e este código como check.mjs. Execute node check.mjs "sua mensagem" com Node.js.|Spyrm のソース直下に JSON を置き、コードを check.mjs に保存します。Node.js で node check.mjs "メッセージ" を実行します。|Spyrm 소스 폴더에 JSON을 놓고 코드를 check.mjs로 저장하세요. Node.js로 node check.mjs "메시지"를 실행하세요.|把 JSON 放在 Spyrm 源码根目录，把代码保存为 check.mjs。用 Node.js 运行 node check.mjs "你的消息"。|Letakkan JSON di folder utama kode sumber Spyrm. Simpan kode ini di sana sebagai check.mjs. Jalankan node check.mjs "pesanmu" dengan Node.js.',
 next:'Treat oos as a request for human review. Check the suggested labels on fresh, varied messages before connecting them to a queue.|Envía oos a revisión humana. Comprueba las etiquetas con mensajes nuevos y variados antes de conectarlas a una cola.|Faites vérifier oos par une personne. Testez les libellés sur des messages variés et inédits avant tout routage.|Gib oos zur Prüfung an eine Person. Teste die Vorschläge mit neuen, vielfältigen Nachrichten vor der Weiterleitung.|Encaminhe oos para revisão humana. Teste os rótulos com mensagens novas e variadas antes de encaminhar pedidos.|oos は人が確認してください。振り分け前に多様な新しいメッセージで試してください。|oos는 사람이 검토하세요. 전달 전에 다양한 새 메시지로 확인하세요.|oos 表示需要人工审核。接入队列前请用多种新消息核对建议标签。|Jika keluar oos, minta orang memeriksa pesannya. Uji label dengan pesan baru yang beragam sebelum menghubungkannya ke antrean layanan.',
 device:'Training device|Dispositivo de entrenamiento|Processeur d’entraînement|Trainingsgerät|Dispositivo de treino|学習デバイス|학습 장치|训练设备|Perangkat pelatihan',
 cancelFit:'Stop training|Detener|Arrêter|Stoppen|Parar|停止|중지|停止|Hentikan',
 gpuFailed:'WebGPU could not finish this run. Choose CPU and retry.|WebGPU no completó el entrenamiento. Selecciona CPU y vuelve a intentarlo.|Échec du calcul WebGPU. Sélectionnez CPU et réessayez.|WebGPU konnte das Training nicht abschließen. Mit CPU erneut versuchen.|O WebGPU falhou. Selecione CPU e tente novamente.|WebGPUでは完了できませんでした。CPUで再試行してください。|WebGPU가 완료되지 않았습니다. CPU로 다시 시도하세요.|WebGPU 未能完成训练。请改用 CPU 重试。|WebGPU gagal menyelesaikan latihan. Pilih CPU dan coba lagi.',
 teach:'Train a classifier|Entrena un clasificador|Entraîner un classifieur|Klassifikator trainieren|Treine um classificador|分類器を訓練|분류기 학습|训练分类器|Latih model sendiri',
 sub:'Teach a small model to sort messages by label. It runs only in this tab.|Enseña a un modelo pequeño a clasificar mensajes por etiqueta en esta pestaña.|Apprenez à un petit modèle à trier les messages par catégorie dans cet onglet.|Trainiere in diesem Tab ein kleines Modell, das Nachrichten nach Kategorien sortiert.|Ensine um modelo pequeno a classificar mensagens por rótulo nesta aba.|このタブ内でメッセージをラベルごとに振り分ける小さなモデルを訓練します。|이 탭에서 메시지를 라벨별로 분류하는 작은 모델을 학습시킵니다.|在此标签页内训练一个按标签分类消息的小模型。|Ajari model memilah pesan pelanggan berdasarkan topik. Model hanya berjalan di tab ini.',
 examples:'Examples|Ejemplos|Exemples|Beispiele|Exemplos|例文|예시|示例|Contoh',
 guide:'Start with the examples below and select Train model. To use your own messages, edit the labels and examples. Use 2–6 labels and 5–30 different messages per label, one per line.|Edita las etiquetas y ejemplos. Usa 2–6 etiquetas y 5–30 mensajes distintos por etiqueta, uno por línea.|Modifiez les libellés et les exemples. Utilisez 2 à 6 libellés avec 5 à 30 messages distincts chacun, un par ligne.|Ändere die Beispiele und Kategorien. Verwende 2–6 Kategorien mit je 5–30 verschiedenen Nachrichten, eine pro Zeile.|Edite os rótulos e exemplos. Use 2 a 6 rótulos e 5 a 30 mensagens diferentes por rótulo, uma por linha.|ラベルと例文を編集できます。ラベルは2～6個、各ラベルに異なる例文を5～30件、1行に1件ずつ入力します。|라벨과 예시를 수정하세요. 라벨 2~6개에 각각 다른 메시지 5~30개를 한 줄에 하나씩 입력하세요.|编辑下方标签和示例。使用 2–6 个标签，每个标签 5–30 条不同消息，每行一条。|Tekan Latih model untuk mencoba contoh bawaan. Untuk memakai pesan sendiri, edit 2–6 label dan isi 5–30 pesan berbeda per label, satu per baris.',
 label:'Label|Etiqueta|Libellé|Kategorie|Rótulo|ラベル|라벨|标签|Label',
 add:'Add label|Añadir etiqueta|Ajouter un libellé|Kategorie hinzufügen|Adicionar rótulo|ラベル追加|라벨 추가|添加标签|Tambah label',
 remove:'Remove label|Quitar etiqueta|Retirer le libellé|Kategorie entfernen|Remover rótulo|ラベルを削除|라벨 삭제|删除标签|Hapus label',
 outside:'Unrelated messages to hold for review (optional)|Mensajes ajenos para revisar (opcional)|Messages hors sujet à vérifier (facultatif)|Themenfremde Nachrichten zur Prüfung (optional)|Mensagens fora do escopo para revisar (opcional)|対象外として保留する例文（任意）|검토할 범위 밖 메시지 (선택)|需审核的无关消息（可选）|Pesan di luar topik untuk ditinjau (opsional)',
 train:'Train model|Entrenar modelo|Entraîner le modèle|Modell trainieren|Treinar modelo|モデルを訓練|모델 학습|训练模型|Latih model',
 training:'Training|Entrenamiento|Entraînement|Training|Treino|訓練|학습|训练|Latihan',
 test:'Held-out test|Prueba reservada|Test indépendant|Separater Test|Teste separado|未学習データでのテスト|별도 평가|留出测试|Uji data terpisah',
 errors:'Wrong routes|Rutas erróneas|Erreurs de routage|Falsch zugeordnet|Rotas incorretas|誤分類|잘못 분류됨|错误分类|Salah rute',
 scope:'Accuracy is the share of correct decisions on these reserved messages. Review counts as correct only for unrelated messages. Even a perfect score on a small test can miss real errors.|Estos mensajes se reservaron para la prueba. Retener texto ajeno es correcto. Las pruebas pequeñas son orientativas.|Ces messages ont été réservés au test. Retenir un message hors sujet est correct. Un petit test donne une estimation approximative.|Diese Nachrichten waren für den Test reserviert. Fremde Themen zur Prüfung zu halten ist korrekt. Kleine Tests liefern nur Schätzwerte.|Mensagens reservadas para teste. Reter mensagens fora do escopo é correto. Testes pequenos dão estimativas aproximadas.|テスト用に取り分けた例文です。対象外の保留は正解です。小規模な結果は目安です。|평가용으로 분리한 메시지입니다. 범위 밖 메시지 보류는 정답입니다. 소규모 평가는 참고용입니다.|这些消息已留作测试。无关消息交由审核视为正确。小样本结果仅供参考。|Akurasi adalah persentase keputusan benar pada pesan uji yang disisihkan. “Perlu ditinjau” hanya dihitung benar untuk pesan di luar topik. Hasil sempurna pada tes kecil pun belum menjamin hasil di lapangan.',
 try:'Try your model|Prueba tu modelo|Tester le modèle|Modell testen|Teste seu modelo|モデルを試す|모델 테스트|试用模型|Coba modelmu',
 privacy:'Editing examples or reloading clears your model. JSON and other exports can reveal your labels and vocabulary, including names or IDs. Check before sharing.|El JSON contiene vocabulario de tus ejemplos. No compartas modelos privados.|Le JSON contient des mots tirés de vos exemples. Gardez les modèles privés pour vous.|Die JSON-Datei enthält Wörter aus deinen Beispielen. Teile keine privaten Modelle.|O JSON contém palavras dos exemplos. Não compartilhe modelos privados.|JSON には例文の語彙が含まれます。非公開モデルを共有しないでください。|JSON에는 예시의 단어가 포함됩니다. 비공개 모델을 공유하지 마세요.|JSON 包含示例中的词汇，请勿分享私有模型。|Mengubah contoh atau memuat ulang halaman menghapus model. JSON dan ekspor lain bisa memuat label dan kosakata contoh, termasuk nama atau nomor identitas. Periksa sebelum dibagikan.',
 duplicate:'Duplicate message|Mensaje repetido|Message en double|Doppelte Nachricht|Mensagem repetida|重複する例文|중복 메시지|消息重复|Pesan duplikat',
 badName:'Use distinct label names. The name “oos” is reserved.|Usa nombres distintos. «oos» está reservado.|Choisissez des noms distincts. « oos » est réservé.|Wähle verschiedene Namen. „oos“ ist reserviert.|Use nomes diferentes. “oos” é reservado.|別々の名前を指定してください。「oos」は予約語です。|서로 다른 이름을 사용하세요. “oos”는 예약어입니다.|标签名不能重复。“oos”为保留字。|Gunakan nama label berbeda. Nama “oos” dicadangkan.',
 fault:'Training unavailable. Please reload this page.|No se puede entrenar. Recarga la página.|Entraînement indisponible. Rechargez la page.|Training nicht verfügbar. Seite neu laden.|Treino indisponível. Recarregue a página.|訓練できません。再読み込みしてください。|학습할 수 없습니다. 페이지를 새로고침하세요.|无法训练，请重新加载页面。|Latihan tidak tersedia. Muat ulang halaman.'
}
const t=key=>words[key]?.split('|')[languages.indexOf(lang.value)]??translate(lang.value,key)
const name=label=>label==='oos'?t('review'):label
let worker,result,percent,starter,attempt=0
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
  for(const id of ['language','theme'])$(id).setAttribute('aria-label',t(id))
  const back=$('lab')
  back.setAttribute('aria-label',back.getAttribute('href')==='./studio.html'?'Studio':t('lab'))
  const pause=$('pause-school')
  if(pause&&$('save-tool')){
    pause.title=t('pauseEcho')
    pause.setAttribute('aria-label',pause.title)
  }
  $('progress').setAttribute('aria-label',t('training'))
  $('oos').setAttribute('aria-label',t('outside'))
  const library=document.querySelector('.book-entry')
  if(library){
    library.title=library.querySelector('span').textContent=t('library')
    library.setAttribute('aria-label',library.title)
  }
  const language=code==='id'?'id':'en'
  const canSwitch=starter&&starter!==language&&!result&&!$('train').disabled&&!$('oos').value
  if(!groups.childElementCount||canSwitch){
    starter=language
    groups.replaceChildren()
    for(const [label,texts] of Object.entries(examples[starter].groups))add(label,texts)
  }
  updateGroups()
  if(result)renderReport()
}
const lines=field=>field.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
function updateGroups(){
  $('data-language').hidden=!starter||starter===lang.value
  $('outside-sample').hidden=!starter||!!$('oos').value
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
    edit()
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
function edit(){
  starter=null
  reset()
}
function reset(){
  if($('train').disabled&&worker){worker.terminate();worker=null}
  stop()
  result=null
  $('results').hidden=true
  $('issue').hidden=true
  for(const el of document.querySelectorAll('[aria-invalid]')){
    el.removeAttribute('aria-invalid')
    el.removeAttribute('aria-errormessage')
  }
  updateGroups()
}
function fail(reason,field){
  stop()
  $('issue').textContent=reason
  $('issue').hidden=false
  if(field===$('oos'))$('outsiders').open=true
  field?.setAttribute('aria-invalid','true')
  field?.setAttribute('aria-errormessage','issue')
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
      if(lang.value==='id'&&(!/^[\p{L}\p{N}][\p{L}\p{N}_ -]{0,39}$/u.test(label)||['constructor','prototype'].includes(label)))
        return fail('Awali label dengan huruf atau angka. Hanya huruf, angka, spasi, tanda hubung dan garis bawah yang diizinkan. Nama constructor dan prototype dicadangkan.',input)
      labels.add(key)
    }
    if(messages.length<(other?2:5)||messages.length>30)
      return fail(name(label)+' · '+t('examples')+(other?' 2–30':' 5–30'),field)
    for(const text of messages){
      const norm=core.words(text).join(' ')
      if(lang.value==='id'&&(!norm||text.length>512||/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text)))
        return fail(name(label)+' · Gunakan satu baris per pesan, maksimal 512 karakter dengan setidaknya satu kata atau angka.',field)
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
      if(data.error){
        if(data.error==='gpuFailed')return fail(t('gpuFailed'))
        if(lang.value==='id'&&/^(Too many distinct|The vocabulary is too)/.test(data.error))
          return fail('Terlalu banyak kosakata. Kurangi jumlah atau panjang contoh.')
        return fail(lang.value==='id'?t('fault'):data.error)
      }
      if(data.progress){
        const {step,total,mode,accuracy,correct,validationRows}=data.progress
        $('progress').max=total
        $('progress').value=step
        $('state').textContent=t(mode)+' · '+step+' / '+total+' · '+t('validation')+' '+correct+' / '+validationRows+' · '+percent(accuracy)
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
  $('split').textContent=[r.backend||'CPU',t(r.mode),t('training')+' '+r.counts.train,t('validation')+' '+r.counts.val,t('test')+' '+r.counts.test].join(' · ')
  $('accuracy').textContent=r.correct+' / '+r.total+' · '+percent(r.accuracy)
  const scope=r.unknown?t('outsideCount')+' '+(r.unknown-r.unknownSent)+' / '+r.unknown:t('noOutside')
  $('coverage').textContent=t('known')+' '+r.knownCorrect+' / '+r.known+' · '+scope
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
  message.placeholder=starter?examples[starter].probe:t('message')
  classify()
}
function classify(){
  const text=message.value.trim()
  $('sample').hidden=!starter||!!message.value
  $('length').textContent=message.value.length+' / 512'
  $('reply').hidden=!result||!text
  if($('reply').hidden)return
  const p=predict(text,result.model)
  $('route').textContent=name(p.route)
  $('decision').textContent=t(p.route==='oos'?'reviewHelp':'routeHelp')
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
groups.oninput=edit
$('oos').oninput=reset
$('outside-sample').onclick=()=>{
  if(!starter||$('oos').value)return
  $('oos').value=examples[starter].outside.join('\n')
  reset()
  $('oos').focus()
}
$('add').onclick=()=>{const input=add();edit();input.focus()}
$('sample').onclick=()=>{
  if(!starter||message.value)return
  message.value=examples[starter].probe
  classify()
  message.focus()
}
message.oninput=e=>{if(!e.isComposing)classify()}
$('clear').onclick=()=>{message.value='';classify();message.focus()}

// Only a pristine, untrained starter changes with the interface language.
// Never translate the user's data, a running experiment or its test report.
const examples={
  en:{
    probe:'I would like a refund for my order',
    outside:[
      'Can you reset my password?', 'Which way is the station?', 'Is the shop open today?',
      'Where do I change my email address?', 'Could you help me?', 'Do you have a size chart?',
      'Do you take cash?', 'Where is the closest restaurant?'
    ],
    groups:{
      Delivery:[
        'Where is my parcel now?', 'Track my delivery please', 'My package has not arrived yet',
        'Is the delivery still on schedule?', 'Please track this parcel', 'My order is running late',
        'Can I change the delivery date?', 'Where is my order?', 'Has my package shipped?',
        'I need a tracking link for my parcel', 'My delivery is a week late', 'When will my package arrive?'
      ],
      Returns:[
        'Can I return these shoes?', 'Please refund this order', 'I want to return my jacket',
        'Can I exchange this shirt?', 'I need a return label', 'Please start a refund',
        'How do I exchange my jeans?', 'I want a refund for these shoes', 'Please send me the return form',
        'Can I send this back?', 'How do I return a gift?', 'Do you accept returns?'
      ]
    }
  },
  id:{
    probe:'Saya ingin mengajukan pengembalian dana untuk pesanan saya.',
    outside:[
      'Gimana cara ganti kata sandi?', 'Ke stasiun lewat mana ya?', 'Hari ini tokonya buka?',
      'Di mana saya bisa mengubah alamat surel?', 'Boleh minta bantuan?', 'Ada panduan ukuran?',
      'Bisa bayar tunai?', 'Warung makan paling dekat di mana, ya?'
    ],
    groups:{
      Pengiriman:[
        'Paket saya sudah sampai mana?', 'Bisa bantu lacak kiriman saya?', 'Barangnya belum sampai juga',
        'Kapan pesanan saya dikirim?', 'Nomor resinya sudah ada belum?', 'Paket saya terlambat dua hari',
        'Bisa ganti jadwal pengiriman?', 'Tolong lacak pesanan saya', 'Kurirnya sudah berangkat belum?',
        'Minta nomor resi untuk melacak paket', 'Pengiriman kok lama banget?', 'Kira-kira paketnya tiba kapan?'
      ],
      Pengembalian:[
        'Bisa tukar sepatu ini?', 'Bagaimana cara mengajukan pengembalian dana?', 'Saya mau mengembalikan jaket',
        'Bajunya kekecilan, bisa tukar ukuran?', 'Minta formulir pengembalian barang', 'Tolong kembalikan dana saya',
        'Celananya bisa ditukar?', 'Saya mau uang kembali', 'Ke alamat mana saya harus mengembalikan barang?',
        'Barang rusak, bisa minta pengembalian dana?', 'Boleh retur tanpa struk?', 'Berapa lama batas waktu retur?'
      ]
    }
  }
}
theme.value=globalThis.spyrmPrefs?.read('theme')||'dark'
lang.value=globalThis.spyrmPrefs?.read('language')||'en'
if(!lang.value)lang.value='en'
if(!theme.value)theme.value='dark'
lang.onchange=()=>{globalThis.spyrmPrefs?.write('language',lang.value);localize()}
theme.onchange=()=>{globalThis.spyrmPrefs?.write('theme',theme.value);palette()}
dark.addEventListener('change',palette)
for(const button of document.querySelectorAll('#save,#save-tool'))button.setAttribute('aria-describedby','export-notice')
icons()
palette()
localize()
const calm=globalThis.spyrmPrefs?.read('calm')==='1'
document.body.classList.toggle('calm',calm)
document.dispatchEvent(new Event('spyrm-ready'))
if(!calm)
  import('./play-echo.mjs').then(m=>m.mount($('echo'))).catch(()=>{})
