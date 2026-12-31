// SPDX-License-Identifier: MIT
// Only the names and explanations written for the Spyrm catalog belong
// here. Keep model labels, samples, exports and source credits verbatim.
const columns=['en','es','fr','de','pt','ja','ko','zh','id']
const rows=[
  "Words|Palabras|Mots|Wörter|Palavras|単語|단어|词|Kata",
  "Pieces|Subpalabras|Sous-mots|Teilwörter|Subpalavras|サブワード|서브워드|子词|Subkata",
  "Mixed|Híbrido|Hybride|Hybrid|Híbrido|混合|혼합|混合|Gabungan",
  "Travel desk|Consultas de viaje|Bureau de voyages|Reiseanfragen|Central de viagens|旅行案内|여행 안내|旅行咨询|Layanan perjalanan",
  "Route eight travel intents from CLINC150 and flag unrelated requests.|Clasifica ocho tipos de consultas de viaje de CLINC150 y señala las que no estén relacionadas.|Classez les demandes de voyage de CLINC150 selon huit intentions et signalez les demandes hors sujet.|Unterscheide acht Arten von Reiseanfragen aus CLINC150 und markiere themenfremde Nachrichten.|Classifique oito tipos de solicitações de viagem do CLINC150 e sinalize as que fogem do tema.|CLINC150 の旅行関連の依頼を8種類に分類し、対象外の依頼を見分けます。|CLINC150의 여행 관련 요청을 8가지 유형으로 분류하고 관련 없는 요청을 표시합니다.|对 CLINC150 中的八类旅行意图进行分流，标出无关请求。|Kenali delapan jenis permintaan perjalanan dari CLINC150 dan tandai pesan di luar topik.",
  "Support inbox|Buzón de soporte|Demandes d’assistance|Supportanfragen|Central de suporte|サポート窓口|고객 문의|客服工单|Kotak bantuan",
  "Sort customer tickets about deliveries, billing, returns and access.|Clasifica consultas sobre entregas, facturación, devoluciones y acceso a cuentas.|Classez les demandes concernant la livraison, la facturation, les retours et l’accès au compte.|Sortiere Anfragen zu Lieferung, Abrechnung, Rücksendung und Kontozugriff.|Classifique chamados sobre entregas, cobranças, devoluções e acesso à conta.|配送、請求、返品、アカウントへのアクセスに関する問い合わせを分類します。|배송, 청구, 반품 및 계정 접근에 관한 고객 문의를 분류합니다.|按配送、账单、退货和账户访问问题对客服工单分类。|Pilah tiket pelanggan tentang pengiriman, tagihan, pengembalian, dan akses.",
  "Tool router|Selector de herramientas|Sélecteur d’outils|Werkzeugauswahl|Seletor de ferramentas|ツールの振り分け|도구 선택|工具路由|Pemilih alat",
  "Pick a tool for community questions or send uncertain messages for review.|Elige la herramienta adecuada para cada pregunta de la comunidad y envía los casos dudosos a revisión.|Choisissez l’outil adapté à chaque question de la communauté et faites vérifier les cas incertains.|Wähle für Fragen aus der Community ein Werkzeug aus oder gib unklare Fälle zur Prüfung weiter.|Escolha uma ferramenta para as perguntas da comunidade ou encaminhe os casos de dúvida para revisão.|コミュニティからの質問に合うツールを選び、判断に迷う場合は人の確認に回します。|커뮤니티 질문에 맞는 도구를 선택하고 모호한 메시지는 검토를 위해 보류합니다.|为社区提问选择合适的工具，拿不准时交给人工复核。|Pilih alat untuk menjawab pertanyaan komunitas atau teruskan pesan yang meragukan untuk ditinjau.",
  'Places & directions|Lugares y rutas|Lieux et itinéraires|Orte und Wege|Lugares e rotas|場所と経路|장소와 길찾기|地点与路线|Tempat dan rute',
  'Find places, request directions and check the weather.|Busca lugares, pide indicaciones y consulta el tiempo.|Recherchez un lieu, un itinéraire ou la météo.|Orte finden, nach dem Weg fragen und das Wetter prüfen.|Busque lugares, rotas e a previsão do tempo.|場所、経路、天気に関する質問を分類します。|장소, 길찾기, 날씨 질문을 구분합니다.|区分地点搜索、问路和天气查询。|Bedakan permintaan lokasi, petunjuk jalan, dan cuaca.',
  'Card support|Ayuda con tarjetas|Assistance cartes|Kartenservice|Ajuda com cartões|カードのサポート|카드 문의|银行卡服务|Bantuan kartu',
  'Distinguish card arrival, setup, expiration and acceptance questions.|Distingue consultas sobre entrega, configuración, caducidad y aceptación de tarjetas.|Classez les questions sur la livraison, la configuration, la validité et l’acceptation des cartes.|Fragen zu Lieferung, Einrichtung, Ablauf und Akzeptanz von Karten unterscheiden.|Separe dúvidas sobre entrega, configuração, validade e aceitação de cartões.|カードの到着、設定、有効期限、利用可否の質問を区別します。|카드 배송, 설정, 만료, 사용 가능 여부를 구분합니다.|区分到卡、设置、有效期及能否使用的问题。|Bedakan pertanyaan soal pengiriman, pengaturan, masa berlaku, dan penerimaan kartu.',
  'Payment issues|Problemas de pago|Problèmes de paiement|Zahlungsprobleme|Problemas de pagamento|支払いの問題|결제 문제|支付问题|Masalah pembayaran',
  'Route pending, failed or duplicate payments and refund requests.|Clasifica pagos pendientes, fallidos o duplicados y solicitudes de reembolso.|Classez les paiements en attente, refusés ou en double et les demandes de remboursement.|Offene, fehlgeschlagene oder doppelte Zahlungen und Erstattungen zuordnen.|Identifique pagamentos pendentes, recusados ou duplicados e pedidos de reembolso.|保留、失敗、二重払い、返金依頼を分類します。|결제 보류, 실패, 중복, 환불 요청을 분류합니다.|区分待处理、失败和重复付款以及退款申请。|Pilah pembayaran tertunda, gagal, ganda, dan permintaan pengembalian dana.',
  'Kitchen assistant|Ayudante de cocina|Aide en cuisine|Küchenhilfe|Ajuda na cozinha|料理アシスタント|주방 도우미|厨房助手|Asisten dapur',
  'Identify recipes, cooking times, ingredients and substitutions.|Identifica recetas, tiempos de cocción, ingredientes y sustituciones.|Identifiez les recettes, temps de cuisson, ingrédients et substitutions.|Rezepte, Garzeiten, Zutaten und Alternativen erkennen.|Identifique receitas, tempos de preparo, ingredientes e substituições.|レシピ、調理時間、材料、代用品の質問を識別します。|레시피, 조리 시간, 재료와 대체품을 구분합니다.|区分食谱、烹饪时间、配料及替代品。|Kenali resep, waktu memasak, bahan, dan penggantinya.',
  'Calendar desk|Agenda|Agenda|Terminplanung|Agenda|カレンダー|일정 관리|日程安排|Kalender',
  'Separate scheduling requests from calendar and meeting lookups.|Distingue las peticiones de programación de las consultas de agenda y reuniones.|Distinguez la prise de rendez-vous des recherches dans l’agenda.|Terminwünsche von Kalender- und Besprechungsabfragen unterscheiden.|Separe pedidos de agendamento de consultas de calendário e reuniões.|予定の登録とカレンダーや会議の照会を区別します。|일정 등록과 달력 및 회의 조회를 구분합니다.|区分预约安排和日历或会议查询。|Bedakan permintaan penjadwalan dari pencarian agenda dan rapat.',
  'Music controls|Controles de música|Commandes musicales|Musiksteuerung|Controles de música|音楽の操作|음악 제어|音乐控制|Kontrol musik',
  'Recognize playback requests, track names, skips and playlist edits.|Identifica reproducción, nombres de canciones, saltos y cambios en listas.|Identifiez les demandes de lecture, de titres, de changement de piste ou de liste.|Wiedergabe, Titelabfragen, Titelsprünge und Änderungen an Wiedergabelisten erkennen.|Reconheça pedidos de reprodução, nomes de faixas, avanços e edições em listas.|再生、曲名の確認、スキップ、プレイリスト編集を識別します。|재생, 곡명 확인, 건너뛰기, 재생 목록 편집 요청을 구분합니다.|识别播放、查询曲名、切歌和编辑歌单的请求。|Kenali permintaan memutar musik, mencari judul, melewati lagu, dan mengedit daftar putar.',
  'Restaurant desk|Restaurantes|Restaurants|Restaurantservice|Restaurantes|レストラン|식당 안내|餐厅服务|Restoran',
  'Classify restaurant searches, reviews and table bookings.|Clasifica búsquedas de restaurantes, reseñas y reservas.|Classez les recherches de restaurants, les avis et les réservations.|Restaurantsuche, Bewertungen und Tischreservierungen unterscheiden.|Classifique buscas de restaurantes, avaliações e reservas.|レストランの検索、口コミ、席の予約を分類します。|식당 검색, 후기, 테이블 예약을 분류합니다.|区分餐厅搜索、评价和订位。|Pilah pencarian restoran, ulasan, dan pemesanan meja.',
  'Car maintenance|Mantenimiento del coche|Entretien automobile|Autowartung|Manutenção do carro|車の整備|차량 정비|车辆保养|Perawatan mobil',
  'Recognize vehicle service, tire pressure and oil change requests.|Identifica consultas sobre revisión, presión de neumáticos y cambio de aceite.|Identifiez les demandes d’entretien, de pression des pneus et de vidange.|Fragen zu Wartung, Reifendruck und Ölwechsel erkennen.|Identifique pedidos de revisão, pressão dos pneus e troca de óleo.|点検、タイヤの空気圧、オイル交換の依頼を識別します。|차량 정비, 타이어 공기압, 엔진 오일 교환 요청을 구분합니다.|识别车辆保养、胎压和换油请求。|Kenali permintaan servis, tekanan ban, dan penggantian oli.',
  'Language tools|Herramientas de idioma|Outils linguistiques|Sprachwerkzeuge|Ferramentas de idioma|言語ツール|언어 도구|语言工具|Alat bahasa',
  'Route spelling, definition, translation and language requests.|Separa consultas de ortografía, definiciones, traducción e idioma.|Classez les demandes d’orthographe, de définition, de traduction et de langue.|Anfragen zu Rechtschreibung, Definitionen, Übersetzung und Sprache zuordnen.|Classifique pedidos de ortografia, definições, tradução e idioma.|つづり、意味、翻訳、言語設定の依頼を分類します。|맞춤법, 정의, 번역, 언어 설정 요청을 구분합니다.|区分拼写、释义、翻译和语言设置请求。|Pilah permintaan ejaan, definisi, terjemahan, dan pengaturan bahasa.',
  'Daily reminders|Recordatorios diarios|Rappels quotidiens|Tägliche Erinnerungen|Lembretes diários|毎日のリマインダー|일일 알림|日常提醒|Pengingat harian',
  'Tell reminders and timers apart from alarms and reminder edits.|Distingue recordatorios, temporizadores, alarmas y cambios de recordatorio.|Distinguez rappels, minuteurs, alarmes et modifications de rappels.|Erinnerungen und Timer von Weckern und Änderungen an Erinnerungen unterscheiden.|Diferencie lembretes, temporizadores, alarmes e edições de lembretes.|リマインダー、タイマー、アラーム、リマインダーの変更を区別します。|알림, 타이머, 알람, 알림 수정을 구분합니다.|区分提醒、计时器、闹钟和修改提醒。|Bedakan pengingat, penghitung waktu, alarm, dan perubahan pengingat.'
]
const index=new Map(rows.map(text=>{
  const row=text.split('|')
  return [row[0],row]
}))
const extraID={
  'Card requests':'Kendala kartu','Top up requests':'Isi ulang saldo',
  'Transfer requests':'Transfer dana','Time off requests':'Cuti','List requests':'Daftar belanja dan tugas',
  'Compare 4 intents grouped by a shared term in the live catalog.':'Bedakan empat maksud pesan dengan istilah yang serupa.',
  'Compare 5 intents grouped by a shared term in the live catalog.':'Bedakan lima maksud pesan dengan istilah yang serupa.'
}
export function catalogText(lang,key){
  if(lang==='id'&&Object.hasOwn(extraID,key))return extraID[key]
  return index.get(key)?.[columns.indexOf(lang)]||key
}
