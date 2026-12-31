// SPDX-License-Identifier: MIT
// Only localize authored descriptions. Keep predictions and samples verbatim.
import {catalogText} from './lang/catalog.mjs'
export const languages=['en','es','fr','de','pt','ja','ko','zh','id']
const copy={
  teach:'Train your own|Entrena tu modelo|Entraîner un modèle|Selbst trainieren|Treine seu modelo|自分で学習|직접 학습|自己训练|Latih sendiri',
 runField:'Run 24 checks|Probar 24 casos|Tester 24 cas|24 Fälle testen|Testar 24 casos|24件をテスト|24개 테스트|测试 24 条|Uji 24 kasus',
 fieldHint:'Authored English examples, separate from training. These results do not change the models.|Ejemplos escritos en inglés, separados del entrenamiento. Los resultados no alteran los modelos.|Exemples rédigés en anglais hors entraînement. Les modèles restent inchangés.|Eigene englische Beispiele außerhalb des Trainings. Die Modelle bleiben unverändert.|Exemplos em inglês fora do treino. Os resultados não alteram os modelos.|学習とは別に作成した英語の例です。モデルは変更されません。|학습과 별개로 작성한 영어 예문입니다. 모델은 변경되지 않습니다.|专为测试编写的英语示例。结果不会改变模型。|Contoh bahasa Inggris yang ditulis terpisah dari latihan. Hasilnya tidak mengubah model.',
 correctCount:'Correct decisions|Decisiones correctas|Décisions correctes|Richtige Entscheidungen|Decisões corretas|正しい判断|올바른 판정|正确决策|Keputusan benar',
 known:'Routed correctly|Bien dirigidos|Bien orientés|Richtig zugeordnet|Encaminhados corretamente|正しい振り分け|올바른 분류|正确分流|Rute benar',
 falseForwards:'Unrelated messages sent through|Mensajes ajenos aceptados|Messages hors sujet acceptés|Fremde Anfragen weitergeleitet|Mensagens alheias aceitas|対象外の誤転送|무관한 메시지 오전송|误放行的无关消息|Pesan di luar tugas yang lolos',
 cases:'Inspect all cases|Ver todos los casos|Voir tous les cas|Alle Fälle prüfen|Ver todos os casos|全件を確認|모든 사례 확인|查看所有样例|Periksa semua kasus',
 expected:'Expected|Esperado|Attendu|Erwartet|Esperado|正解|정답|预期|Target',
 saveField:'Save results|Guardar resultados|Enregistrer les résultats|Ergebnisse speichern|Salvar resultados|結果を保存|결과 저장|保存结果|Simpan hasil',
 title:'Playground|Pruebas|Banc d’essai|Testlabor|Teste livre|プレイグラウンド|플레이그라운드|试验场|Playground',
 lab:'Lab|Laboratorio|Labo|Labor|Laboratório|ラボ|연구실|实验室|Lab',
 private:'Prediction in this tab|Tu texto se queda en este navegador|Votre texte reste dans ce navigateur|Dein Text bleibt im Browser|Seu texto fica neste navegador|入力はブラウザ内だけで処理|입력은 브라우저 안에서만 처리됩니다|输入内容仅在浏览器中处理|Prediksi di tab ini',
 intro:'A classifier sorts messages by intent. Try a request and check the suggested label. No replies, searches or bookings.|Escribe un mensaje para ver cómo lo clasifican dos modelos.|Comparez deux modèles en saisissant un message.|Gib eine Nachricht ein und vergleiche die Ergebnisse zweier Modelle.|Digite uma mensagem e veja como dois modelos a classificam.|メッセージを入力して、2つのモデルの分類を比較できます。|메시지를 입력해 두 모델의 분류 결과를 비교하세요.|输入一条消息，比较两个模型的分类结果。|Model memilah pesan berdasarkan maksudnya. Periksa saran kategori di bawah. Demo ini tidak membalas, mencari tempat, atau memesan apa pun.',
 dataset:'Dataset|Datos|Données|Datensatz|Dados|データセット|데이터셋|数据集|Dataset',
 message:'Type a message…|Escribe un mensaje…|Entrez un message…|Nachricht eingeben…|Digite uma mensagem…|メッセージを入力…|메시지 입력…|输入消息…|Ketik pesan…',
 clear:'Clear|Borrar|Effacer|Leeren|Limpar|消去|지우기|清空|Hapus',
 sample:'Try an example|Probar ejemplo|Essayer un exemple|Beispiel testen|Usar exemplo|例文を試す|예시 보기|试用示例|Coba contoh',
 model:'Model|Modelo|Modèle|Modell|Modelo|モデル|모델|模型|Model',
 cycle:'Cycle|Ciclo|Cycle|Zyklus|Ciclo|サイクル|주기|周期|Siklus',
 selected:'Selected|Elegido|Retenu|Ausgewählt|Escolhido|採用|선택됨|已选中|Terpilih',
 validation:'Validation|Validación|Validation|Validierung|Validação|検証|검증|验证|Validasi',
 review:'Review|Revisar|À vérifier|Prüfen|Revisar|要確認|검토|需审核|Perlu ditinjau',
 unseen:'No matches|Sin coincidencias|Aucune correspondance|Keine Treffer|Sem correspondências|一致なし|일치 없음|无匹配|Tidak ada kecocokan',
 score:'top score|máximo|score maximal|Höchstwert|máximo|最高スコア|최고 점수|最高分|skor tertinggi',
 cut:'Threshold|Umbral|Seuil|Schwelle|Limiar|しきい値|기준점|阈值|Ambang',
 agree:'Same decision|Misma decisión|Même décision|Gleiche Entscheidung|Mesma decisão|判定が一致|일치|结果相同|Keputusan sama',
 differ:'Different decisions|Decisiones distintas|Décisions différentes|Abweichende Entscheidungen|Decisões diferentes|判定が異なります|결과 다름|结果不同|Keputusan berbeda',
 one:'One model available|Un modelo disponible|Un modèle disponible|Ein Modell verfügbar|Um modelo disponível|利用できるモデルは1つです|모델 한 개|仅一个可用模型|Satu model tersedia',
 scores:'Label scores|Puntuaciones|Scores par classe|Klassenwerte|Notas por classe|ラベル別スコア|레이블별 점수|标签分数|Skor tiap label',
 hint:'Below the threshold, the model asks for review. Scores do not guarantee accuracy.|Por debajo del umbral se pide revisión. La puntuación no garantiza un acierto.|Sous le seuil, le modèle demande une vérification. Le score ne garantit pas la justesse.|Unter der Schwelle ist eine Prüfung nötig. Der Wert garantiert keine richtige Entscheidung.|Abaixo do limiar, o modelo pede revisão. A nota não garante acerto.|しきい値を下回る場合は要確認です。スコアは正解を保証しません。|기준점에 못 미치면 검토를 요청합니다. 점수가 정확도를 보장하지는 않습니다.|低于阈值时需要审核。分数不保证分类准确。|Di bawah ambang, model meminta peninjauan. Skor tinggi belum tentu benar.',
 more:'Show all labels|Ver todas|Tout afficher|Alle anzeigen|Mostrar todas|すべて表示|모두 보기|显示全部|Tampilkan semua label',
 less:'Show fewer|Ver menos|Réduire|Weniger anzeigen|Mostrar menos|折りたたむ|접기|收起|Ringkas',
 source:'Source|Fuente|Source|Quelle|Fonte|出典|출처|来源|Sumber',
 download:'Download|Descargar|Télécharger|Download|Baixar|ダウンロード|다운로드|下载|Unduh',
 preparing:'Waiting for the first models. This page will refresh automatically.|Esperando los primeros modelos. La página se actualizará sola.|En attente des premiers modèles. La page se mettra à jour toute seule.|Die ersten Modelle werden erwartet. Die Seite aktualisiert sich automatisch.|Aguardando os primeiros modelos. A página será atualizada automaticamente.|最初のモデルを待っています。準備ができると自動で表示されます。|첫 모델을 기다리고 있어요. 준비되면 자동으로 표시됩니다.|正在等待首批模型。就绪后本页将自动更新。|Menunggu model pertama. Halaman ini akan diperbarui otomatis.',
 loading:'Loading models…|Cargando modelos…|Chargement des modèles…|Modelle werden geladen…|Carregando modelos…|読み込み中…|모델 불러오는 중…|加载模型中…|Memuat model…',
 failed:'Couldn’t load the models.|Error al cargar los modelos.|Échec du chargement des modèles.|Modelle konnten nicht geladen werden.|Erro ao carregar os modelos.|モデルを読み込めませんでした。|모델을 불러올 수 없습니다.|无法加载模型。|Gagal memuat model.',
 empty:'No models are available yet.|Todavía no hay modelos.|Aucun modèle disponible pour le moment.|Noch keine Modelle verfügbar.|Nenhum modelo disponível.|まだモデルがありません。|아직 모델이 없습니다.|暂无可用模型。|Belum ada model yang tersedia.',
 retry:'Refresh|Actualizar|Actualiser|Aktualisieren|Atualizar|更新|새로고침|刷新|Muat ulang',
 theme:'Appearance|Apariencia|Apparence|Darstellung|Aparência|表示|테마|外观|Tampilan',
 language:'Language|Idioma|Langue|Sprache|Idioma|言語|언어|语言|Bahasa',
 system:'System|Sistema|Système|System|Sistema|システム|시스템|系统|Sistem',
 light:'Light|Claro|Clair|Hell|Claro|ライト|라이트|浅色|Terang',
 dark:'Dark|Oscuro|Sombre|Dunkel|Escuro|ダーク|다크|深色|Gelap'
}
const strings=new Map(Object.entries(copy).map(([key,row])=>[key,row.split('|')]))
export function translate(language,key){
  const row=strings.get(key)
  return row?.[languages.indexOf(language)]||row?.[0]||catalogText(language,key)
}
