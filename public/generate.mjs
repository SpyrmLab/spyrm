// SPDX-License-Identifier: MIT
import {lessonWords} from './lang/lessons.mjs'
import {draftWords} from './lang/draft.mjs'
import {icons,icon} from './icons.mjs'
import {languages,translate} from './play-text.mjs'

const $=id=>document.getElementById(id)
const lang=$('language'),theme=$('theme'),dark=matchMedia('(prefers-color-scheme: dark)')
const {writing,brief,math,dialogue,lists,own,backbone}=draftWords
const words={reading:draftWords.reading,member:draftWords.member,writing,brief,math,dialogue,lists,own,backbone,...lessonWords,
 preset:'Training preset|Ajuste de entrenamiento|Préréglage|Trainingsprofil|Perfil de treino|学習プリセット|학습 프리셋|训练预设|Preset latihan',
 promptFormat:'Prompt format|Formato de entrada|Format des consignes|Eingabeformat|Formato de entrada|入力形式|입력 형식|提示格式|Format prompt',
 plainPrompts:'No chat template|Sin plantilla de chat|Sans modèle de chat|Ohne Chatvorlage|Sem modelo de chat|チャット形式なし|채팅 템플릿 없음|无聊天模板|Tanpa templat chat',
 labelMode:'Limit to training labels|Limitar a etiquetas de entrenamiento|Limiter aux étiquettes d’entraînement|Auf Trainingslabels begrenzen|Limitar aos rótulos de treino|学習ラベルに限定|학습 라벨로 제한|仅限训练标签|Batasi ke label latihan',
 labelWarning:'Forces one of {n} training labels here and for both models in the comparison, even for unrelated inputs. Review the result yourself. Available until the lab restarts.|Obliga a elegir una de {n} etiquetas aquí y en ambos modelos al comparar, incluso en mensajes ajenos. Revisa el resultado. Disponible hasta reiniciar el laboratorio.|Impose une des {n} étiquettes ici et aux deux modèles comparés, même hors sujet. Vérifiez le résultat. Disponible jusqu’au redémarrage du labo.|Erzwingt hier und für beide Modelle im Vergleich eines von {n} Labels, auch bei fremden Themen. Prüfe das Ergebnis selbst. Verfügbar bis zum Neustart des Labors.|Força um dos {n} rótulos aqui e nos dois modelos comparados, mesmo fora do assunto. Confira o resultado. Disponível até reiniciar o laboratório.|ここでも比較する両モデルでも、無関係な入力にも必ず{n}個のラベルから1つを選びます。結果は人が確認してください。ラボの再起動まで利用できます。|여기와 비교할 두 모델 모두 관련 없는 입력에도 라벨 {n}개 중 하나를 선택합니다. 결과를 직접 검토하세요. 실험실을 다시 시작할 때까지 사용할 수 있습니다.|当前预测与对比中的两个模型都必须从 {n} 个标签中选一个，即使输入无关。请人工复核结果。重启实验室前可用。|Di sini dan saat dibandingkan, kedua model wajib memilih satu dari {n} label meski pesan di luar topik. Periksa sendiri hasilnya. Tersedia hingga lab dimulai ulang.',
 standard:'Standard|Estándar|Standard|Standard|Padrão|標準|기본|标准|Standar',
 structured:'Structured|Estructurado|Structuré|Strukturiert|Estruturado|構造化|구조화|结构化|Terstruktur',
 structuredHint:'For labels and short, fixed formats. Try 4 epochs. Uses more memory.|Para etiquetas y formatos fijos breves. Prueba 4 épocas. Requiere más memoria.|Pour les étiquettes et formats courts fixes. Essayez 4 époques. Consomme plus de mémoire.|Für Labels und kurze feste Formate. Probiere 4 Epochen. Benötigt mehr Speicher.|Para rótulos e formatos curtos fixos. Tente 4 épocas. Requer mais memória.|ラベルや短い定型文向けです。まずは4エポックをお試しください。メモリ消費が増えます。|라벨과 짧은 고정 형식에 적합합니다. 4에포크로 시작하세요. 메모리를 더 사용합니다.|适合标签和简短的固定格式。建议从 4 轮开始。需要更多内存。|Untuk label dan jawaban singkat berformat tetap. Coba 4 putaran. Perlu lebih banyak memori.',
 structuredPrivate:'Local MLX only. Export and Library are unavailable.|Solo para MLX local. Sin exportación ni biblioteca.|MLX local uniquement. Export et bibliothèque indisponibles.|Nur lokales MLX. Export und Bibliothek sind nicht verfügbar.|Só para MLX local. Exportação e biblioteca indisponíveis.|ローカル MLX 専用です。エクスポートやライブラリには対応していません。|로컬 MLX 전용입니다. 내보내기와 라이브러리는 지원하지 않습니다.|仅限本地 MLX。无法导出或在模型库中使用。|Khusus MLX lokal. Ekspor dan akses lewat Library belum tersedia.',
 structuredUnavailable:'Restore the original model and MLX device to use this adapter.|Restaura el modelo y el dispositivo MLX originales para usar el adaptador.|Restaurez le modèle et l’appareil MLX d’origine pour utiliser cet adaptateur.|Stelle Modell und MLX-Gerät für diesen Adapter wieder her.|Restaure o modelo e o dispositivo MLX originais para usar este adaptador.|このアダプターには元のモデルと MLX デバイスが必要です。|이 어댑터를 사용하려면 원래 모델과 MLX 장치를 복원하세요.|请恢复原有的模型和 MLX 设备以使用此适配器。|Pulihkan model dan perangkat MLX semula untuk memakai adaptor ini.',
 recovery:'Training history is unavailable. Restore a backup and restart the lab.|No se puede leer el historial de entrenamiento. Restaura una copia de seguridad y reinicia el laboratorio.|Historique d’entraînement illisible. Restaurez une sauvegarde et relancez le labo.|Trainingsverlauf nicht lesbar. Sicherung wiederherstellen und Labor neu starten.|Histórico de treino indisponível. Restaure um backup e reinicie o laboratório.|学習履歴を読み込めません。バックアップを復元してラボを再起動してください。|학습 기록을 읽을 수 없습니다. 백업을 복원한 후 실험실을 다시 시작하세요.|无法读取训练历史记录。请恢复备份并重启实验室。|Riwayat latihan tidak terbaca. Pulihkan cadangan lalu mulai ulang lab.',
 autoPause:'Pause agents|Pausar agentes|Suspendre les agents|Agenten pausieren|Pausar agentes|エージェントを一時停止|에이전트 일시 정지|暂停智能体|Jeda agen',
 autoEnable:'Enable agents|Activar agentes|Activer les agents|Agenten aktivieren|Ativar agentes|エージェントを有効化|에이전트 활성화|启用智能体|Aktifkan agen',
 autoMissing:'Set up Qwen and MLX locally to enable automatic training.|Configura Qwen y MLX en este equipo para el entrenamiento automático.|Installez Qwen et MLX en local pour activer l’entraînement automatique.|Richte Qwen und MLX vor Ort für automatisches Training ein.|Configure Qwen e MLX localmente para ativar o treino automático.|自動学習にはローカルの Qwen と MLX が必要です。|자동 학습에는 로컬 Qwen과 MLX가 필요합니다.|请在本地设置 Qwen 和 MLX 以开启自动训练。|Siapkan Qwen dan MLX secara lokal untuk pelatihan otomatis.',
 tokenLimit:'Output limit|Límite de salida|Limite de sortie|Ausgabelimit|Limite da resposta|出力上限|출력 한도|输出上限|Batas jawaban',
 tokens:'tokens|tokens|tokens|Token|tokens|トークン|토큰|个词元|token',
 budget:'3,072 tokens per model split across the test cases.|3072 tokens por modelo repartidos entre las pruebas.|3 072 tokens par modèle répartis entre les cas.|3.072 Token pro Modell, auf alle Testfälle verteilt.|3.072 tokens por modelo divididos entre os casos.|各モデルの合計 3,072 トークンをテスト数で分けます。|모델당 3,072토큰을 테스트 수로 나눕니다.|将每个模型的 3,072 个词元分配到各测试样例。|Jatah 3.072 token per model dibagi ke semua contoh uji.',
 compare:'Base vs. adapter|Base y adaptador|Base et adaptateur|Basis und Adapter|Base e adaptador|ベースとアダプター|기본 모델과 어댑터|基础模型与适配器|Model awal dan adaptor',
 evaluate:'Compare answers|Comparar respuestas|Comparer les réponses|Antworten vergleichen|Comparar respostas|回答を比較|답변 비교|比较答案|Bandingkan jawaban',
 cases:'Test cases|Casos de prueba|Cas de test|Testfälle|Casos de teste|テストケース|테스트 사례|测试用例|Contoh uji',
 compareHint:'Count exact matches on 1–24 fresh prompts. Replace the boat examples for your own task.|Compara 1–24 respuestas exactas. Sustituye los ejemplos de barcos por los tuyos.|Comparez 1–24 réponses exactes. Remplacez les exemples de bateaux par les vôtres.|1–24 neue Antworten exakt prüfen. Ersetze die Bootsbeispiele durch eigene.|Compare 1–24 respostas exatas. Troque os exemplos de barcos pelos seus.|新しい1～24件の完全一致を比較。船の例を自分の課題に変更できます。|새 질문 1~24개의 일치 수를 비교합니다. 배 예시를 바꿔 보세요.|比较 1–24 个新提示的完全匹配数。请按任务更换船只示例。|Hitung jawaban yang persis cocok untuk 1–24 prompt baru. Ganti contoh perahu sesuai tugasmu.',
 baseline:'Base|Base|Base|Basis|Base|ベース|기본|基础|Awal',
 expected:'Expected|Esperado|Attendu|Erwartet|Esperado|正解|정답|预期|Target',
 privateLab:'Private lab|Lab privado|Labo privé|Privates Labor|Lab privado|プライベートラボ|비공개 실험실|私有实验室|Lab privat',
 headline:'Generative training|Entrenamiento generativo|Entraînement génératif|Generatives Training|Treino generativo|生成モデルの学習|생성 모델 학습|生成式训练|Latihan generatif',
 guide:'Use different prompts for training and validation. Keep spaces in answers.|Usa preguntas distintas para entrenar y validar. Conserva los espacios de las respuestas.|Utilisez des consignes distinctes pour la validation. Gardez les espaces des réponses.|Verwende eigene Eingaben für die Validierung. Leerzeichen in Antworten bleiben erhalten.|Use perguntas diferentes para treino e validação. Mantenha os espaços nas respostas.|学習用と検証用で異なる入力を使い、回答の空白は残してください。|학습과 검증에 서로 다른 입력을 사용하고 답변의 공백을 유지하세요.|训练与验证使用不同提示。请保留答案中的空格。|Gunakan prompt berbeda untuk latihan dan validasi. Pertahankan spasi dalam jawaban.',
 privacy:'Examples go to this lab server. Keep sensitive data out of adapters.|El servidor del laboratorio recibe los ejemplos. Evita los datos sensibles.|Les exemples sont envoyés au serveur du labo. Évitez les données sensibles.|Beispiele gehen an den Laborserver. Keine sensiblen Daten eingeben.|O servidor do laboratório recebe os exemplos. Evite dados sensíveis.|例文はラボのサーバーに送られます。機密情報は入力しないでください。|예시는 실험실 서버로 전송됩니다. 민감한 정보는 제외하세요.|样例会发送到实验室服务器。请勿输入敏感信息。|Contoh dikirim ke server lab ini. Hindari data sensitif.',
 prompt:'Prompt|Entrada|Consigne|Eingabe|Entrada|入力|입력|提示|Prompt',
 completion:'Answer|Respuesta|Réponse|Antwort|Resposta|回答|답변|回答|Jawaban',
 add:'Add pair|Añadir par|Ajouter une paire|Paar hinzufügen|Adicionar par|ペアを追加|쌍 추가|添加样例|Tambah pasangan',
 remove:'Remove|Eliminar|Supprimer|Löschen|Remover|削除|삭제|删除|Hapus',
 train:'Train adapter|Entrenar adaptador|Entraîner l’adaptateur|Adapter trainieren|Treinar adaptador|アダプターを学習|어댑터 학습|训练适配器|Latih adapter',
 runs:'Runs|Ejecuciones|Sessions|Durchläufe|Execuções|実行履歴|실행 기록|训练记录|Riwayat',
 lossLabel:'Training loss|Pérdida de entrenamiento|Perte en entraînement|Trainingsverlust|Perda no treino|学習損失|학습 손실|训练损失|Loss latihan',
 hintLoss:'Lower loss means the model predicted these answers better. Check new prompts separately.|Una pérdida menor indica mejores predicciones en estos ejemplos. Prueba otras preguntas.|Une perte plus faible indique de meilleures prédictions sur ces exemples. Testez d’autres consignes.|Kleinere Werte bedeuten bessere Vorhersagen für diese Beispiele. Teste neue Eingaben separat.|Uma perda menor indica previsões melhores nestes exemplos. Teste outras entradas.|損失が小さいほど、この回答への予測が正確です。新しい入力でも確認してください。|손실이 작을수록 이 예시의 예측이 좋습니다. 새 입력도 테스트하세요.|损失越低，模型对这些回答的预测越好。请另行测试新提示。|Loss lebih rendah berarti prediksi pada contoh ini lebih baik. Uji juga prompt baru.',
 stop:'Stop training|Detener|Arrêter|Training beenden|Parar treino|学習を停止|학습 중지|停止训练|Hentikan latihan',
 try:'Try your adapter|Prueba tu adaptador|Tester l’adaptateur|Adapter testen|Teste o adaptador|試しに生成|어댑터 테스트|试用适配器|Coba adapter',
 generate:'Generate|Generar|Générer|Generieren|Gerar|生成|생성|生成|Buat teks',
 running:'Generating…|Generando…|Génération…|Generierung…|Gerando…|生成中…|생성 중…|生成中…|Membuat teks…',
 emptyText:'No text generated.|Sin texto.|Aucun texte généré.|Kein Text generiert.|Sem texto gerado.|出力なし|생성된 텍스트 없음|未生成文本|Tidak ada teks yang dihasilkan.',
 choose:'Train or select a ready adapter.|Entrena o selecciona un adaptador listo.|Entraînez ou choisissez un adaptateur prêt.|Trainiere oder wähle einen fertigen Adapter.|Treine ou selecione um adaptador pronto.|学習済みアダプターを選択するか学習を開始してください。|학습을 시작하거나 준비된 어댑터를 선택하세요.|请训练或选择已就绪的适配器。|Latih atau pilih adapter yang siap.',
 ready:'Ready|Listo|Prêt|Bereit|Pronto|準備完了|준비됨|已就绪|Siap',
 stopped:'Stopped|Detenido|Arrêté|Angehalten|Parado|停止|중지됨|已停止|Dihentikan',
 failed:'Failed|Falló|Échec|Fehler|Falhou|失敗|실패|失败|Gagal',
 decisionTimeout:'Decision timed out|Se agotó el tiempo de decisión|Délai de décision dépassé|Zeit für die Entscheidung abgelaufen|Tempo de decisão esgotado|判断がタイムアウトしました|결정 시간 초과|决策超时|Waktu pengambilan keputusan habis',
 waiting:'Lab busy|Laboratorio ocupado|Labo occupé|Labor belegt|Lab ocupado|ラボ使用中|실험실 사용 중|实验室忙碌|Lab sibuk',
 offline:'Lab unreachable. Refresh to reconnect.|Sin conexión al laboratorio. Actualiza.|Labo inaccessible. Actualisez la page.|Labor nicht erreichbar. Aktualisieren.|Lab indisponível. Atualize.|接続できません。更新してください。|실험실 연결 실패. 새로고침하세요.|无法连接。请刷新。|Lab tidak terhubung. Muat ulang.',
 missing:'Set up MLX or PyTorch and local SmolLM2 weights.|Instala MLX o PyTorch y los pesos de SmolLM2.|Installez MLX ou PyTorch et les poids de SmolLM2.|MLX oder PyTorch und lokale SmolLM2-Gewichte einrichten.|Instale MLX ou PyTorch e os pesos do SmolLM2.|MLX または PyTorch と SmolLM2 の重みが必要です。|MLX 또는 PyTorch와 SmolLM2 가중치가 필요합니다.|请配置 MLX 或 PyTorch 和本地 SmolLM2 权重。|Siapkan MLX atau PyTorch dan bobot SmolLM2 lokal.',
 none:'Your first run will appear here.|Aquí verás tu primer entrenamiento.|Votre première session apparaîtra ici.|Hier erscheint dein erster Durchlauf.|Seu primeiro treino aparecerá aqui.|最初の学習結果をここに表示します。|첫 실행 결과가 여기에 표시됩니다.|首次训练记录将显示在此处。|Latihan pertamamu akan muncul di sini.',
 invalid:'Check the prompt and answer.|Comprueba la entrada y la respuesta.|Vérifiez la consigne et la réponse.|Prüfe Eingabe und Antwort.|Verifique a entrada e a resposta.|入力と回答を確認してください。|입력과 답변을 확인하세요.|请检查提示和回答。|Periksa prompt dan jawaban.',
 duplicate:'Repeated prompt|Entrada repetida|Consigne en double|Doppelte Eingabe|Entrada repetida|入力が重複|중복 입력|提示重复|Prompt sama'
}
const t=key=>words[key]?.split('|')[languages.indexOf(lang.value)]??translate(lang.value,key)
const limits={training:[8,128],validation:[2,32]}
const fields=['prompt','completion']
const prompt=$('prompt'),run=$('run'),epochs=$('epochs')
let tab='training',json=false,chosen,latest=null,online=null,pending='',timer,refreshId=0
let formatter,decimal,time
function palette(){
  const night=theme.value==='dark'||theme.value==='system'&&dark.matches
  document.documentElement.dataset.theme=night?'dark':'light'
  document.querySelector('meta[name="theme-color"]').content=night?'#060d18':'#f4fafb'
  $('home').querySelector('img').src=night?'/art/spyrm.svg':'/art/spyrm-ink.svg'
}
function localize(){
  const code=lang.value
  const locale=document.documentElement.lang=code==='zh'?'zh-CN':code==='pt'?'pt-BR':code
  time=new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
  configureBudget('max-tokens',1024)
  testBudget()
  formatter=new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'})
  decimal=new Intl.NumberFormat(locale,{minimumFractionDigits:3,maximumFractionDigits:3})
  document.title='Spyrm · '+t('headline')
  $('short').textContent=code==='zh'?'简中':code.toUpperCase()
  for(const el of document.querySelectorAll('[data-text]'))el.textContent=t(el.dataset.text)
  for(const id of ['language','theme','lab','training','validation','epochs','prompt','cases'])$(id).setAttribute('aria-label',t(id))
  $('progress').setAttribute('aria-label',t('epochs'))
  run.setAttribute('aria-label',t('runs'))
  guide()
  labelRows()
  render()
}

const write=(id,list)=>{$(id).value=list.map(item=>JSON.stringify(item)).join('\n')}
const lines=id=>$(id).value.split('\n').filter(line=>line.trim())
function list(id){
  return lines(id).map((line,index)=>{
    let item
    try{item=JSON.parse(line)}catch{}
    if(!item||!fields.every(f=>typeof item[f]==='string')||Object.keys(item).length!==2)
      throw Error(t(id)+' #'+(index+1)+' · '+t('invalid'))
    return item
  })
}
function guide(){
  const [min,max]=limits[tab]
  $('guide').textContent=t('guide')+' · '+t(tab)+' '+min+'–'+max
}
function counts(){
  $('train-count').textContent=lines('training').length
  $('validation-count').textContent=lines('validation').length
  $('add').disabled=lines(tab).length>=limits[tab][1]
}
function labelRows(){
  const rows=[...$('examples').children]
  for(const [index,row] of rows.entries()){
    for(const [i,f] of fields.entries())row.children[i].setAttribute('aria-label',t(tab)+' · '+t(f)+' '+(index+1))
    row.lastElementChild.setAttribute('aria-label',t('remove')+' '+(index+1))
  }
}
function problem(msg){
  $('issue').hidden=!msg
  $('issue').textContent=msg||''
}
function commit(){
  const rows=[...$('examples').children]
  write(tab,rows.map(row=>({prompt:row.children[0].value,completion:row.children[1].value})))
  counts()
  problem('')
}
function insert({prompt='',completion=''}={}){
  const row=$('pair').content.firstElementChild.cloneNode(true)
  row.children[0].value=prompt
  row.children[1].value=completion
  row.lastElementChild.innerHTML=icon('x')
  row.lastElementChild.onclick=()=>{
    const next=row.nextElementSibling||row.previousElementSibling
    row.remove();labelRows();commit()
    ;(next?.firstElementChild||$('add')).focus()
  }
  $('examples').append(row)
  return row
}
function editor(next,raw){
  let rows
  if(!raw){
    try{rows=list(next)}
    catch(error){problem(error.message);return}
  }
  tab=next;json=raw
  $('format').setAttribute('aria-pressed',String(json))
  $('train-tab').setAttribute('aria-pressed',String(tab==='training'))
  $('validation-tab').setAttribute('aria-pressed',String(tab==='validation'))
  $('paired').hidden=json
  $('raw').hidden=!json
  guide()
  $('training').hidden=tab!=='training'
  $('validation').hidden=tab!=='validation'
  $('examples').replaceChildren()
  if(!json){
    for(const pair of rows)insert(pair)
    labelRows()
  }
  problem('')
  counts()
}
function payload(){
  const seen=new Set(),data={epochs:Number(epochs.value)}
  if($('train-device').value)data.device=$('train-device').value
  if($('personal-model').value)data.personalTask=$('personal-model').value
  if($('preset').value)data.preset=$('preset').value
  for(const [id,[min,max]] of Object.entries(limits)){
    try{
      const rows=list(id)
      if(rows.length<min||rows.length>max)throw Error(t(id)+' · '+min+'–'+max)
      for(const [i,pair] of rows.entries()){
        const key=pair.prompt.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim()
        const where=t(id)+' #'+(i+1)+' · '
        if(!key||!pair.completion.trim())throw Error(where+t('invalid'))
        if(pair.prompt.length>4096||pair.completion.length>4096)throw Error(where+' > 4096')
        if(seen.has(key))throw Error(where+t('duplicate'))
        seen.add(key)
      }
      data[id==='training'?'train':id]=rows
    }catch(error){
      if(id!==tab)editor(id,json)
      throw error
    }
  }
  return data
}
$('examples').oninput=commit
$('raw').oninput=()=>{counts();problem('')}
$('add').onclick=()=>{
  const row=insert()
  labelRows()
  commit()
  row.firstElementChild.focus()
}
$('format').onclick=()=>editor(tab,!json)
$('train-tab').onclick=()=>editor('training',json)
$('validation-tab').onclick=()=>editor('validation',json)
for(let i=1;i<=8;i++)epochs.add(new Option(i,i))
epochs.value='4'
epochs.onchange=()=>{$('epoch-value').textContent=epochs.value}
const current=()=>latest?.runs.find(r=>r.id===chosen)
const active=()=>latest?.runs.find(r=>r.status==='training')
const busy=()=>!!(pending||latest?.busy||active())
const enabled=()=>online&&latest?.available&&!busy()
const loss=x=>Number.isFinite(x)?x>0&&x<.0005?'<0.001':decimal.format(x):'—'
function show(id,text){
  const node=$(id),content=String(text??'')
  if(node.textContent!==content)node.textContent=content
}
function clearOutput(){
  $('output').hidden=true
  show('output','')
}
// Keep inference and test budgets separate. A smaller test set makes
// larger per-answer limits available without changing the editing pane.
const budgets=[32,128,384,768,1024]
function configureBudget(id,cap){
  const picker=$(id),value=Math.min(Number(picker.value)||128,cap)
  const choices=[...new Set([...budgets.filter(n=>n<cap),cap,value])].sort((a,b)=>a-b)
  picker.replaceChildren(...choices.map(n=>new Option(n+' '+t('tokens'),n)))
  picker.value=String(value)
  picker.setAttribute('aria-label',t('tokenLimit'))
  budgetLabel(id)
}
function budgetLabel(id){
  show(id==='max-tokens'?'max-label':'test-label',$(id).selectedOptions[0]?.text)
}
function testBudget(){
  const count=Math.max(1,Math.min(24,lines('cases').length))
  const cap=Math.min(1024,Math.floor(3072/count))
  configureBudget('test-tokens',cap)
  show('test-budget',t('budget')+' '+t('tokenLimit')+' ≤ '+cap+'.')
}
$('max-tokens').onchange=()=>budgetLabel('max-tokens')
$('test-tokens').onchange=()=>{budgetLabel('test-tokens');clearReport()}

const crew=['Echo','Pip','Mist','Zip','Drift','Kip']
const working=phase=>['planning','preparing','training','evaluating','reviewing'].includes(phase)
const prettyPhase=phase=>phase?t(phase==='waiting'?'standby':phase):''
const progressText=run=>run.status==='training'&&run.totalSteps?join(t('steps')+' '+(run.step??0)+' / '+run.totalSteps):''
const subjects={writing:'Databricks Dolly',brief:'MoMA',math:'GSM8K',dialogue:'OpenAssistant',lists:'Databricks Dolly',reading:'TyDi QA'}
const taskName=task=>task==='instruct'?'0.5B Instruct':crew.includes(task)?task+' · '+t('member'):['long','multi','logic',...Object.keys(subjects)].includes(task)?t(task):''
const metric=h=>h.metric?t(h.metric):t('exact')
const measured=h=>h.numeric?join(t('numeric'),exact(h.numeric)):join(metric(h),exact(h))
const series=n=>n?t('cycle')+' '+n:''
const join=(...items)=>items.filter(Boolean).join(' · ')
const clock=ms=>Number.isFinite(ms)&&ms>0?time.format(ms):''
const selectedRun=id=>latest?.runs?.find(r=>r.id===id)
const accepted=entry=>t(entry.accepted?'autoAccepted':'autoHeld')
const exact=entry=>[entry.before,entry.after,entry.total].every(Number.isFinite)&&entry.total>0?
  entry.before+' → '+entry.after+' / '+entry.total:''
const runTask=r=>r?.personalTask||r?.auto?.focus||r?.auto?.task
const autoExample=()=>latest?.auto?.examples?.[runTask(current())]
function options(chooser,items){
  if(chooser.options.length!==items.length||items.some(([key,label],i)=>chooser.options[i]?.value!==key||chooser.options[i]?.text!==label)){
    const previous=chooser.value
    chooser.replaceChildren(...items.map(([key,label])=>new Option(label,key)))
    chooser.value=items.some(([key])=>key===previous)?previous:''
  }
}
const supportsStructured=device=>!!latest?.structuredDevices?.includes(device)
const isStructured=r=>r?.preset==='structured'||r?.preset==='structured-qwen'||r?.recipe?.targets==='all'
const compatible=r=>!isStructured(r)||supportsStructured(r.device)&&(r.preset!=='structured-qwen'||latest.structuredQwen)
const presetName=preset=>join(t(preset?'structured':'standard'),preset==='structured-qwen'?'Qwen 0.5B':'SmolLM2 135M')
function backbonePicker(){
  const chooser=$('personal-model'),pick=$('preset')
  const tasks=latest?.personalTasks||[]
  const mlx=supportsStructured($('train-device').value||'mlx-default')
  const both=mlx&&latest.structuredQwen
  $('personal-row').hidden=!tasks.length
  const title=t(both?'promptFormat':'backbone')
  show('personal-title',title)
  chooser.setAttribute('aria-label',title)
  options(chooser,[['',both?t('plainPrompts'):'SmolLM2 · 135M'],...tasks.map(key=>[key,'Qwen2.5 · '+taskName(key)])])
  show('personal-label',chooser.selectedOptions[0].text)
  const available=!chooser.value&&mlx
  const choices=both?['','structured','structured-qwen']:['','structured']
  options(pick,choices.map(key=>[key,both?presetName(key):t(key||'standard')]))
  $('preset-row').hidden=!available
  if(!available)pick.value=''
  pick.disabled=!available||!!pending||!online
  show('preset-label',pick.selectedOptions[0]?.text)
  show('personal-name',chooser.value||pick.value==='structured-qwen'?'Qwen2.5-0.5B-Instruct':'SmolLM2-135M-Instruct')
  $('preset-note').hidden=!pick.value
  show('preset-note',pick.value?t('structuredHint')+' '+t('structuredPrivate'):'')
}
$('preset').onchange=$('personal-model').onchange=()=>{backbonePicker();problem('')}
function add(parent,tag,value,cls){
  const node=document.createElement(tag)
  if(cls)node.className=cls
  if(value!=null)node.textContent=value
  parent.append(node)
  return node
}
const members=crew.map(name=>{
  const el=add($('auto-crew'),'div',null,'swimmer')
  const title=add(el,'div')
  add(title,'i')
  add(title,'strong',name)
  return {el,name,title,phase:add(el,'span'),action:add(el,'small'),link:add(el,'a',null,'agent-model')}
})
function chooseRun(id,scroll=false){
  if(pending||!selectedRun(id))return
  chosen=id
  clearOutput()
  clearReport()
  render()
  if(scroll){
    run.focus({preventScroll:true})
    $('measure').scrollIntoView({block:'nearest'})
  }
}
let tapeKey='',scoresKey='',autoError=''
function details(auto){
  if($('auto-details').hidden)return
  const events=auto.events||[],history=auto.history||[]
  const revision=lang.value+' '+JSON.stringify(events)
  if(tapeKey!==revision){
    tapeKey=revision
    const tape=$('auto-log')
    tape.replaceChildren()
    if(!events.length)add(tape,'p',t('noEvents'),'note')
    for(const e of events){
      const line=add(tape,'div',null,'auto-event')
      add(line,'time',clock(e.time))
      add(line,'b',e.actor)
      add(line,'span',join(prettyPhase(e.phase),e.action==='decision timeout'?t('decisionTimeout'):e.action))
    }
  }
  const scoreKey=lang.value+' '+JSON.stringify([history,auto.champions,history.map(e=>!!selectedRun(e.id))])
  const list=$('auto-outcomes')
  if(scoresKey!==scoreKey){
    scoresKey=scoreKey
    list.replaceChildren()
    if(!history.length)add(list,'p',t('noResults'),'note')
    for(const h of history){
      const item=add(list,'div',null,'auto-result')
      const title=add(item,'div')
      add(title,'b',taskName(h.task))
      add(title,'small',join(series(h.cycle),clock(h.time)))
      const score=add(item,'div')
      add(score,'strong',exact(h))
      const lead=!!h.id&&auto.champions?.[h.task]===h.id
      add(score,'small',lead?t('selected'):accepted(h))
      if(h.transfer&&h.stress){
        add(item,'small',join(t('newNames')+' '+exact(h.transfer),t('whitespace')+' '+exact(h.stress)),'probes')
      }
      if(h.track==='field'||h.track==='member'){
        const reason=h.accepted?'':t(h.reason==='validation'?'validationFail':h.reason)
        const extras=[h.focus&&t(h.focus),metric(h),h.extracted&&join(t('extracted'),exact(h.extracted)),h.formatted&&join(t('formatted'),exact(h.formatted)),h.numeric&&join(t('numeric'),exact(h.numeric)),h.source,'NLL '+loss(h.nll?.before)+' → '+loss(h.nll?.after),
          t('probeCases')+' '+exact(h.stress),h.bank&&h.trainCount&&t('trainingPool')+' '+h.trainCount+' / '+h.bank,reason]
        if(h.parentCycle)extras.push(t('fromCycle')+' '+h.parentCycle,t('freshExamples')+' '+h.newExamples)
        for(const [code,values] of Object.entries(h.byLanguage||{}))extras.push(code.toUpperCase()+' · '+exact(values))
        if(h.notebookCount)extras.push(t('writingBriefs')+' × '+h.notebookCount)
        if(h.workshopCount)extras.push(t('workshop')+' × '+h.workshopCount)
        if(h.articleCount)extras.push('HotpotQA × '+h.articleCount)
        if(h.reading)extras.push(t('wideMix'),(h.reading.total===4?'TyDi QA + HotpotQA':'TyDi QA')+' · '+t('fromPassage')+' '+exact(h.reading))
        if(h.capped)extras.push(t('capped')+(h.capped.limit?' ('+h.capped.limit+')':'')+' '+exact(h.capped))
        const delta=h.numeric||h
        if(Number.isInteger(delta.gained)&&Number.isInteger(delta.lost))
          extras.push(t('gains')+' '+delta.gained,t('losses')+' '+delta.lost)
        const extra=add(item,'small',join(...extras),'probes')
        for(const [topic,pair] of Object.entries(h.parts||{}))
          add(extra,'span',join(t(topic)+' × '+h.counts[topic],exact(pair),'NLL '+loss(pair.nll.before)+' → '+loss(pair.nll.after)),'lang-pair')
        for(const [code,pair] of Object.entries(h.languages||{}))
          add(extra,'span',code.toUpperCase()+' × '+pair.cases+' · NLL '+loss(pair.before)+' → '+loss(pair.after),'lang-pair')
      }
      if(lead)item.classList.add('champion')
      if(selectedRun(h.id)){
        const open=add(item,'button',t('autoOpen'))
        open.setAttribute('aria-label',join(t('autoOpen'),series(h.cycle),taskName(h.task)))
        open.insertAdjacentHTML('beforeend',icon('arrow'))
        open.onclick=()=>chooseRun(h.id,true)
      }
    }
  }
  for(const button of list.querySelectorAll('button'))button.disabled=!!pending
}
let lessonKey=''
function lessonProgress(a){
  $('nll-info').hidden=$('lessons').hidden=!a.field
  if(!a.field)return
  const active=online&&a.enabled&&working(a.phase)
  const revision=[lang.value,a.task,active,a.phase,a.history?.[0]?.id].join('/')
  if(lessonKey===revision)return
  lessonKey=revision
  const box=$('lessons')
  box.replaceChildren()
  box.classList.toggle('four',!!a.examples?.dialogue)
  box.classList.toggle('five',!!a.examples?.lists)
  box.classList.toggle('six',!!a.examples?.reading)
  for(const [key,source] of Object.entries(subjects)){
    if(!a.examples?.[key])continue
    const h=a.history?.find(v=>v.task===key)
    const focus=active&&a.task===key
    const item=add(box,'a',null,focus?'active':'')
    item.href='/compose.html#'+key
    add(item,'b',taskName(key)).insertAdjacentHTML('beforeend',icon('forward'))
    add(item,'small',(key==='reading'&&a.articles?'TyDi QA + HotpotQA':source)+' · '+(focus?prettyPhase(a.phase):h?accepted(h):t('waitingField')))
    if(h)add(item,'span',measured(h))
  }
}
function monitor(){
  const a=latest?.auto
  $('automatic').hidden=!!latest&&!a
  if(!a){
    show('auto-phase',t(online===false?'offline':'loading'))
    return
  }
  const live=online&&a.enabled&&working(a.phase)
  const activeActor=live?a.actor:null
  const cycleRun=latest.runs.find(r=>r.auto?.cycle===a.cycle)
  const toggle=$('auto-toggle')
  lessonProgress(a)
  $('cycle-next').hidden=!a.enabled||!a.available
  $('cycle-next').disabled=!online||busy()||!!live
  const label=t(a.enabled?'autoPause':'autoEnable')
  toggle.disabled=!!pending||!online||a.needsRecovery||(!a.available&&!a.enabled)
  if(toggle.textContent!==label){
    toggle.innerHTML=icon(a.enabled?'pause':'play')
    add(toggle,'span',label)
  }
  $('auto-phase').classList.toggle('on',!!live)
  show('auto-phase',online?prettyPhase(a.phase):t('offline'))
  const epoch=a.phase==='training'&&cycleRun?join(t('epochs')+' '+(cycleRun.epoch??0)+' / '+cycleRun.epochs,progressText(cycleRun),cycleRun.auto?.expanded&&t('wideMix'),cycleRun.auto?.notebookCount&&t('writingBriefs')+' × '+cycleRun.auto.notebookCount,cycleRun.auto?.workshopCount&&t('workshop')+' × '+cycleRun.auto.workshopCount):''
  const focus=join(series(a.cycle),taskName(a.task),subjects[a.task],activeActor===a.task?'':activeActor,live&&epoch)
  show('auto-now',a.needsRecovery?'':!a.available?t('autoMissing'):focus||t('autoIdle'))
  show('auto-next',online&&a.enabled&&a.next&&!live?join(t('autoNext'),formatter.format(a.next)):'')
  const error=a.needsRecovery?t('recovery'):autoError||a.error
  $('auto-error').hidden=!error
  show('auto-error',error)
  for(const {el,name,phase,action,link} of members){
    const current=activeActor===name
    el.classList.toggle('engaged',current)
    const saved=a.activities?.[name]
    const event=saved?.cycle===a.cycle?saved:a.events?.find(e=>e.actor===name&&e.cycle===a.cycle)
    const recent=event&&event.phase!==a.phase?null:event
    const status=current?prettyPhase(a.phase):online?(a.enabled?t('standby'):t('paused')):'—'
    const info=current?recent?.action:event?.action||event&&prettyPhase(event.phase)
    if(phase.textContent!==status)phase.textContent=status
    if(action.textContent!==(info||''))action.textContent=info||''
    action.title=join(clock(event?.time),info)
    const model=selectedRun(a.champions?.[name]||a.history?.find(h=>h.track==='member'&&h.task===name)?.id)
    link.hidden=!model
    if(model?.auto){
      const label=(a.champions?.[name]===model.id?t('selected'):t('autoOpen'))+' #'+model.auto.cycle
      if(link.textContent!==label)link.textContent=label
      link.href='/compose.html?agent='+name+'#'+model.auto.focus
      link.setAttribute('aria-label',join(name,t('member'),label,t(model.auto.focus)))
    }
  }
  const last=a.history?.[0]
  show('auto-last',last?join(taskName(last.task),measured(last),accepted(last)):'')
  details(a)
}
$('auto-expand').onclick=()=>{
  const area=$('auto-details')
  area.hidden=!area.hidden
  $('auto-expand').setAttribute('aria-expanded',String(!area.hidden))
  if(latest?.auto)details(latest.auto)
}
$('cycle-next').onclick=()=>{if(latest?.auto?.enabled)submit('auto/next',{})}
$('auto-toggle').onclick=()=>{
  if(latest?.auto)submit('auto',{enabled:!latest.auto.enabled})
}
$('auto-sample').onclick=()=>{
  const sample=autoExample()
  if(!sample||pending)return
  prompt.value=sample
  $('max-tokens').value=['long','writing','math','dialogue','lists'].includes(runTask(current()))?'384':'128'
  budgetLabel('max-tokens')
  clearOutput()
  controls()
  prompt.focus()
}

function controls(){
  $('max-tokens').disabled=!!pending
  $('test-tokens').disabled=!!pending
  $('auto-sample').hidden=!autoExample()
  $('auto-sample').disabled=!!pending
  const canUse=enabled()&&current()?.status==='ready'&&compatible(current())
  $('closed-labels').disabled=!canUse||$('labels-panel').hidden
  $('evaluate').disabled=!canUse
  $('cases').readOnly=pending==='evaluate'
  $('personal-model').disabled=!!pending||!online
  $('train-device').disabled=!!pending||!online
  $('train').disabled=!enabled()
  $('stop').disabled=!!pending||!online
  $('predict').disabled=!canUse||!prompt.value.trim()
  run.disabled=!!pending
  prompt.readOnly=pending==='predict'
  $('refresh').disabled=!!pending
}
function trend(record){
  const curve=record.curve||[]
  $('trend').hidden=curve.length<1
  if(!curve.length)return
  const baseline=Number.isFinite(record.baseLoss)?[record.baseLoss]:[]
  const max=Math.max(...baseline,...curve.flatMap(p=>[p.loss,p.validationLoss]),1e-9)
  const point=(i,n)=>(4+292*i/record.epochs).toFixed(1)+','+(61-56*n/max).toFixed(1)
  for(const [id,k] of [['train-line','loss'],['val-line','validationLoss']]){
    const line=curve.map(p=>point(p.epoch,p[k]))
    if(k==='validationLoss'&&baseline.length)line.unshift(point(0,baseline[0]))
    $(id).setAttribute('points',line.join(' '))
  }
  show('curve-values',t('validationLabel')+'  '+[...baseline,...curve.map(p=>p.validationLoss)].map(loss).join(' → '))
}
function render(){
  monitor()
  backbonePicker()
  const records=latest?.runs||[]
  const selected=current()||active()||records[0]
  if(selected?.id!==chosen){chosen=selected?.id;clearOutput();clearReport()}
  const ready=selected?.status==='ready'
  const toggle=$('closed-labels')
  const count=ready&&isStructured(selected)&&compatible(selected)&&selected.labelCount
  $('labels-panel').hidden=!count
  if(!count||toggle.dataset.run!==chosen)toggle.checked=false
  toggle.dataset.run=chosen||''
  show('labels-hint',count?t('labelWarning').replace('{n}',count):'')
  $('compare-labels').hidden=!toggle.checked
  show('compare-labels',toggle.checked?join(t('labelMode'),count):'')
  const notice=online===null?'loading':!online?'offline':!latest.available?'missing':
    busy()&&selected!==active()?'waiting':!selected?'none':''
  show('notice',notice?t(notice):'')
  show('base-name',selected?.preset==='structured-qwen'||selected?.personalTask||['field','member'].includes(selected?.auto?.track)?'Qwen2.5-0.5B-Instruct':'SmolLM2-135M-Instruct')
  $('metrics').hidden=!selected
  if(selected){
    const labels=records.map(r=>{
      const d=new Date(r.created)
      const prefix=r.auto?join(taskName(r.auto.task),series(r.auto.cycle))+' · ':
        r.personalTask?join(t('own'),taskName(r.personalTask))+' · ':isStructured(r)?presetName(r.preset)+' · ':''
      return prefix+(Number.isFinite(d.getTime())?formatter.format(d)+' · ':'')+String(r.id).slice(0,6)+' · '+t(r.status)
    })
    if(run.options.length!==records.length||records.some((r,i)=>run.options[i].value!==r.id||run.options[i].text!==labels[i]))
      run.replaceChildren(...records.map((r,i)=>new Option(labels[i],r.id)))
    run.value=chosen
    show('run-label',run.selectedOptions[0]?.text)
    show('status',t(selected.status))
    show('epoch',t('epochs')+' '+(selected.epoch??0)+' / '+selected.epochs+(ready&&selected.bestEpoch?' · ✓ #'+selected.bestEpoch:''))
    const steps=progressText(selected)
    const details=join(steps,selected.device==='mlx-default'?'MLX':selected.device?Array.from($('train-device').options).find(o=>o.value===selected.device)?.text||selected.device:'')
    if(steps&&Number.isFinite(selected.totalSteps)&&selected.totalSteps>0){
      $('progress').max=selected.totalSteps
      $('progress').value=selected.step??0
    }else{
      $('progress').max=selected.epochs
      $('progress').value=selected.epoch??0
    }
    $('progress').setAttribute('aria-label',t(steps?'steps':'epochs'))
    trend(selected)
    show('loss',loss(selected.loss))
    show('validation-loss',loss(selected.validationLoss))
    show('split',join(selected.auto?.parentCycle&&t('fromCycle')+' '+selected.auto.parentCycle,t('training')+' '+(selected.trainCount??'—')+(selected.auto?.bank?' / '+selected.auto.bank:''),t('validation')+' '+(selected.validationCount??'—'),details))
    $('fault').hidden=!selected.error
    show('fault',selected.error)
    $('run-preset').hidden=!isStructured(selected)
    show('run-preset',isStructured(selected)?join(t('structured'),t(compatible(selected)?'structuredPrivate':'structuredUnavailable')):'')
    $('stop').hidden=!!selected.auto||selected.status!=='training'
    $('export').hidden=!ready||isStructured(selected)
    if(!$('export').hidden)$('export').href='/api/generative/export?id='+encodeURIComponent(chosen)
    else $('export').removeAttribute('href')
  }
  show('reply-state',pending==='predict'?t('running'):ready?'':t('choose'))
  controls()
}
async function api(route='',body){
  const options={cache:'no-store',signal:AbortSignal.timeout(route==='/evaluate'?360000:route==='/predict'?180000:15000)}
  if(body)Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const response=await fetch('/api/generative'+route,options)
  const result=await response.json()
  if(!response.ok||result.error)throw Error(result.error||t('offline'))
  return result
}
async function refresh(){
  clearTimeout(timer)
  if(document.hidden||pending)return
  const token=++refreshId
  try{
    const data=await api()
    if(token!==refreshId)return
    if(!Array.isArray(data.runs))throw Error()
    latest=data
    online=true
  }catch{
    if(token!==refreshId)return
    online=false
  }
  render()
  if(document.hidden)return
  const a=latest?.auto
  if(!online)timer=setTimeout(refresh,5000)
  else if(active()||latest.busy||working(a?.phase))timer=setTimeout(refresh,1300)
  else if(a?.enabled)timer=setTimeout(refresh,a.next?Math.min(10000,Math.max(1500,a.next-Date.now())):10000)
  else if(a?.available)timer=setTimeout(refresh,20000)
}
async function submit(job,body){
  if(pending)return
  if((job==='predict'||job==='evaluate')&&$('closed-labels').checked)body.closedLabels=true
  clearTimeout(timer)
  refreshId++
  pending=job
  if(job.startsWith('auto'))autoError=''
  else problem('')
  if(job==='predict')clearOutput()
  if(job==='evaluate'){clearReport();show('result',t('running'))}
  render()
  try{
    const result=await api('/'+job,body)
    if(job==='train'){
      clearReport()
      chosen=result.id
      clearOutput()
      $('measure').scrollIntoView({block:'nearest'})
    }
    if(job==='evaluate')report(result,body.examples)
    if(job==='predict'){
      show('output',result.text||t('emptyText'))
      $('output').hidden=false
    }
  }catch(error){
    if(job==='predict'){
      show('output',error.message)
      $('output').hidden=false
    }else if(job.startsWith('auto'))autoError=error.message
    else if(job==='evaluate')show('result',error.message)
    else problem(error.message)
  }finally{
    pending=''
    if(document.hidden)render()
    else await refresh()
  }
}
function clearReport(){
  show('result','')
  $('breakdown').replaceChildren()
}
function report(result,examples){
  clearReport()
  const {before,after,total}=result
  show('result',t('baseline')+'   '+before.exact+' / '+total+'     →     LoRA   '+after.exact+' / '+total)
  for(const [i,pair] of examples.entries()){
    const row=document.createElement('details')
    const summary=document.createElement('summary')
    const ok=after.predictions[i].trim()===pair.completion.trim()
    summary.textContent=(ok?'✓':'×')+'  '+pair.prompt.replace(/\s+/gu,' ')
    row.append(summary)
    for(const [label,value] of [[t('expected'),pair.completion],[t('baseline'),before.predictions[i]],['LoRA',after.predictions[i]]]){
      const p=document.createElement('pre')
      p.textContent=label+'   '+(value||t('emptyText'))
      row.append(p)
    }
    $('breakdown').append(row)
  }
}
$('evaluate').onclick=()=>{
  try{
    const examples=list('cases')
    if(!examples.length||examples.length>24)throw Error(t('cases')+' · 1–24')
    for(const [i,pair] of examples.entries()){
      const where=t('cases')+' #'+(i+1)+' · '
      if(!pair.prompt.trim()||!pair.completion.trim())throw Error(where+t('invalid'))
      if(pair.prompt.length>4096||pair.completion.length>4096)throw Error(where+' > 4096')
    }
    submit('evaluate',{id:chosen,examples,maxTokens:Number($('test-tokens').value)})
  }
  catch(error){clearReport();show('result',error.message)}
}
$('cases').oninput=()=>{clearReport();testBudget()}
$('closed-labels').onchange=()=>{clearOutput();clearReport();render()}
run.onchange=()=>chooseRun(run.value)
$('train').onclick=()=>{
  try{submit('train',payload())}
  catch(error){problem(error.message)}
}
$('stop').onclick=()=>submit('stop',{id:chosen})
$('predict').onclick=()=>submit('predict',{id:chosen,prompt:prompt.value,maxTokens:Number($('max-tokens').value)})
prompt.oninput=()=>{clearOutput();controls()}
$('refresh').onclick=refresh
document.addEventListener('visibilitychange',refresh)
window.addEventListener('pagehide',()=>{clearTimeout(timer);refreshId++})
window.addEventListener('pageshow',e=>{if(e.persisted)refresh()})

// Each boat appears at several docks. Hold back two combinations per
// boat for the visitor to try after fitting. No answer is filled in.
const colors='blue red gold green silver yellow pink orange black white purple brown'.split(' ')
const sample=(i,j)=>{
  const color=colors[i],dock=1+(i+j)%7
  return {prompt:'Boat: '+color+'\nDock: '+dock+'\nNotice:',completion:' The '+color+' boat is at dock '+dock+'.'}
}
write('training',Array.from({length:48},(_,i)=>sample(i%12,Math.floor(i/12))))
write('validation',colors.map((_,i)=>sample(i,4)))
write('cases',colors.flatMap((_,i)=>[sample(i,5),sample(i,6)]))
prompt.value=sample(2,5).prompt
theme.value=globalThis.spyrmPrefs?.read('theme')||'dark'
lang.value=globalThis.spyrmPrefs?.read('language')||'en'
if(!lang.value)lang.value='en'
if(!theme.value)theme.value='dark'
lang.onchange=()=>{globalThis.spyrmPrefs?.write('language',lang.value);localize()}
theme.onchange=()=>{globalThis.spyrmPrefs?.write('theme',theme.value);palette()}
dark.addEventListener('change',palette)
icons()
editor('training',false)
async function trainingDevices(){
  const response=await fetch('/api/library',{cache:'no-store',signal:AbortSignal.timeout(39000)})
  if(!response.ok)return
  const {devices,preferred}=await response.json()
  if(!devices?.length)return
  const pick=$('train-device')
  for(const item of devices)pick.add(new Option(item.name,item.id))
  if(devices.some(d=>d.id===preferred))pick.value=preferred
  pick.onchange=()=>{show('device-name',pick.selectedOptions[0].text);backbonePicker()}
  pick.onchange()
  $('device-row').hidden=false
}
trainingDevices().catch(()=>{})
palette()
localize()
refresh()
const calm=globalThis.spyrmPrefs?.read('calm')==='1'
document.body.classList.toggle('calm',calm)
document.dispatchEvent(new Event('spyrm-ready'))
if(!calm)
  import('./play-echo.mjs').then(m=>m.mount($('echo'))).catch(()=>{})
