// SPDX-License-Identifier: MIT
// Paired, authored diagnostics only. Keep out of training and threshold selection.
// The opening pair reproduces the reported example. See docs/places-check.md.
const pairs = {
  SearchPlace: [
    ['Di mana restoran terdekat?', 'Where is the nearest restaurant?'],
    ['Ada bengkel motor yang masih buka dekat sini nggak?', 'Any motorbike repair shops still open nearby?'],
    ['Cariin warung soto di sekitar kampus dong.', 'Find me a soto stall around campus, please.'],
    ['atm 24 jam terdekat', 'closest 24 hour ATM'],
    ['Di Bandung ada kafe yang boleh bawa anjing?', 'Are there any dog-friendly cafés in Bandung?'],
    ['Apotek mana aja yang buka hari Minggu di Cikini?', 'Which pharmacies in Cikini open on Sundays?'],
    ['Bisa carikan musala di dalam mal ini?', 'Could you find a prayer room in this mall?'],
    ['Pengen ngopi. Ada coffee shop yang sepi di sekitar stasiun?', 'I need coffee. Is there a quiet coffee shop near the station?'],
    ['dmn pom bensin yg paling deket?', "where's the nearest gas stn?"],
    ['Kasih beberapa pilihan toko buku bekas dekat alun-alun.', 'Show me a few used bookshops near the town square.']
  ],
  GetDirections: [
    ['Dari Stasiun Gambir ke Monas jalan kakinya lewat mana?', 'How do I walk from Gambir Station to Monas?'],
    ['Naik bus apa kalau dari kampus mau ke terminal?', 'Which bus should I take from campus to the terminal?'],
    ['Rute ke bandara yang nggak lewat tol dong.', 'Give me a route to the airport that avoids toll roads.'],
    ['Kalau mau ke pasar malam, habis jembatan belok kiri atau kanan?', 'For the night market, do I turn left or right after the bridge?'],
    ['arah ke pintu timur stadion', 'directions to the east gate of the stadium'],
    ['Gimana caranya ke Museum Angkut dari sini naik angkot?', 'How do I get to Museum Angkut from here by minibus?'],
    ['Tolong pandu saya ke lobi hotel lewat jalur kursi roda.', 'Please guide me to the hotel lobby along a wheelchair-accessible path.'],
    ['dr halte ini ke blok m naik apa ya?', 'how do i get to blok m from this stop by public transit?'],
    ['Bisa tunjukin jalur sepeda dari taman ke pantai?', 'Can you show me a bike route from the park to the beach?'],
    ['Aku mau ke kantor pos pusat. Turun di stasiun mana?', 'I need the main post office. Which station should I get off at?']
  ],
  GetPlaceDetails: [
    ['Kebun Raya Bogor tutup jam berapa hari ini?', 'What time does Bogor Botanical Gardens close today?'],
    ['Ada nomor telepon Restoran Melati cabang Depok?', 'Do you have the phone number for the Depok branch of Melati Restaurant?'],
    ['Tiket masuk Museum Bahari berapa?', 'How much is admission to the Maritime Museum?'],
    ['Perpustakaan Nasional punya tempat parkir sepeda nggak?', 'Does the National Library have a bike rack?'],
    ['Kopi Senja yang di Jalan Mawar itu ada Wi-Fi gratisnya?', 'Is there free Wi-Fi at Kopi Senja on Mawar Street?'],
    ['alamat lengkap hotel bintang laut bali', 'full address of Bintang Laut Hotel in Bali'],
    ['Boleh bawa makanan sendiri ke Taman Ria?', 'Can I bring my own food into Taman Ria?'],
    ['Di Warung Bu Nani bisa bayar pakai kartu?', 'Does Warung Bu Nani accept cards?'],
    ['Jam buka klinik gigi Pelita pas hari libur?', 'Holiday opening hours for Pelita Dental Clinic?'],
    ['Gimana ulasan pengunjung soal kamar di Hotel Cemara?', 'What do guests say about the rooms at Hotel Cemara?']
  ],
  GetWeather: [
    ['Nanti sore hujan nggak di Surabaya?', 'Will it rain in Surabaya this afternoon?'],
    ['Suhu di sini sekarang berapa derajat?', 'How many degrees is it here right now?'],
    ['Besok pagi ke kantor perlu bawa payung?', 'Will I need an umbrella on my way to work tomorrow morning?'],
    ['prakiraan cuaca jogja akhir pekan ini', 'weather forecast for Jogja this weekend'],
    ['Angin di pantai bakal kencang malam ini?', 'Is it going to be windy at the beach tonight?'],
    ['Mau jemur baju nih, sampai siang masih cerah kan?', "I'm hanging out the laundry. Will it stay sunny till noon?"],
    ['Cek kelembapan udara di Medan sekarang dong.', 'Check the humidity in Medan right now, please.'],
    ['Akan turun salju di Tokyo minggu depan?', 'Is it going to snow in Tokyo next week?'],
    ['bsk di puncak berkabut ga?', 'foggy in Puncak tmrw?'],
    ['Kapan hujannya reda di Malang?', 'When will the rain stop in Malang?']
  ],
  BookRestaurant: [
    ['Tolong pesan meja buat berdua di Restoran Kenanga malam ini.', 'Please reserve a table for two at Kenanga Restaurant tonight.'],
    ['Mau reservasi makan siang untuk lima orang besok.', "I'd like a lunch reservation for five tomorrow."],
    ['Bisa booking tempat di Sushi Maju jam tujuh nanti?', 'Could you book a table at Sushi Maju for seven this evening?'],
    ['Pesankan meja dekat jendela di kafe itu untuk Sabtu pagi.', 'Reserve a window table at that café for Saturday morning.'],
    ['reservasi meja 4 org di kedai bambu', 'table booking for 4 ppl at Kedai Bambu'],
    ['Tolong carikan dan pesan meja di restoran Padang untuk buka puasa.', 'Please get us a table at a Padang restaurant for iftar.'],
    ['Aku mau booking satu meja di bistro sebelah buat nanti malam.', 'Can you save me a table at the bistro next door for tonight?'],
    ['Buatkan reservasi makan malam di restoran hotel, tiga dewasa satu anak.', 'Book dinner at the hotel restaurant for three adults and one child.'],
    ['Meja untuk satu orang di Resto Samudra, atas nama Dita, jam 18.30 ya.', 'Table for one at Samudra Restaurant under Dita at 6:30, please.'],
    ['Tolong reservasi ruang privat di restoran Jepang itu buat makan siang kantor.', 'Please reserve a private room at that Japanese restaurant for our team lunch.']
  ],
  ambiguous: [
    ['Yang dekat stasiun itu gimana?', 'What about the one by the station?'],
    ['Bisa bantu soal restoran kemarin?', 'Can you help with that restaurant from yesterday?'],
    ['Ke sana lagi kali ya?', 'Maybe go there again?'],
    ['Kalau besok pagi?', 'How about tomorrow morning?'],
    ['Dua orang jam tujuh ya.', 'Two people at seven, please.'],
    ['Tolong cek yang tadi.', 'Please check the one from earlier.'],
    ['Bandara atau stasiun?', 'Airport or station?'],
    ['Makan di luar nanti enak nggak ya?', 'Would it be nice to eat outside later?'],
    ['Tunjukin dong.', 'Show me, please.'],
    ['Yg satunya masih bisa?', 'Is the other one still an option?'],
    ['Carikan hotel di Solo dan cek cuaca besok.', 'Find a hotel in Solo and check the weather for tomorrow.'],
    ['Kafe Kenari buka jam berapa dan naik apa ke sana dari sini?', 'When does Kenari Café open and how do I get there from here?'],
    ['Pesankan meja di Resto Rasa dan carikan toko bunga terdekat.', 'Book a table at Resto Rasa and find the nearest florist.'],
    ['Minta petunjuk ke pelabuhan sekalian ramalan hujan sore ini.', 'Give me directions to the port and a rain forecast for this afternoon.'],
    ['Cari restoran terdekat atau pesan meja di tempat biasa aja ya?', 'Should we look for the nearest restaurant or book our usual table?']
  ],
  outside: [
    ['Pesan nasi goreng dua porsi dari restoran itu, antar ke rumah.', 'Order two portions of fried rice from that restaurant for home delivery.'],
    ['Belikan tiket kereta ke Bandung untuk hari Jumat.', 'Buy me a train ticket to Bandung for Friday.'],
    ['Tolong batalkan reservasi hotel saya.', 'Please cancel my hotel reservation.'],
    ['Putar lagu tentang hujan.', 'Play a song about rain.'],
    ['Tulis ulasan restoran ini dalam bahasa Inggris.', 'Write a review of this restaurant in English.'],
    ['Mau komplain, pesanan makan malam saya belum datang.', 'I need to complain. My dinner order never arrived.'],
    ['Aplikasi peta di HP saya kok sering keluar sendiri?', 'Why does the map app on my phone keep crashing?'],
    ['Tolong terjemahkan kata arah ke bahasa Jepang.', 'Please translate the word directions into Japanese.'],
    ['Kirim lokasi saya ke grup keluarga.', 'Share my location with the family group.'],
    ['Besok jam delapan ingatkan aku buat pesan meja.', 'Remind me at eight tomorrow to book a table.'],
    ['Gimana cara bikin es kopi susu ala kafe?', 'How do I make café-style iced milk coffee?'],
    ['Panggil taksi buat jemput saya di bandara.', 'Call a cab to pick me up at the airport.'],
    ['Saldo kartu bus saya tinggal berapa?', 'How much credit do I have left on my bus card?'],
    ['Bikinin logo buat toko buku baru gue dong.', 'Can you make a logo for my new bookshop?'],
    ['Pindahkan rapat tim ke hari Senin.', 'Move the team meeting to Monday.']
  ]
}

const labels = Object.keys(pairs).filter(key => key !== 'ambiguous' && key !== 'outside')
function makeCase(group, text, id) {
  const inScope = labels.includes(group)
  if (!inScope && group !== 'ambiguous' && group !== 'outside') throw Error('Invalid Places group')
  return {id, text, kind: inScope ? 'inScope' : group, expected: inScope ? group : 'oos'}
}

function casesFor(language) {
  return Object.entries(pairs).flatMap(([group, rows]) => rows.map(([id, en], i) => {
    return makeCase(group, language === 'id' ? id : en, group + '-' + (i + 1))
  }))
}

async function fingerprint(value) {
  if (!globalThis.crypto?.subtle) return null
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), v => v.toString(16).padStart(2, '0')).join('')
}

async function score(rows, models, predict, includeCases) {
  if (!Array.isArray(models) || !models.length || models.length > 2)
    throw Error('Choose one or two Places models.')
  const checkpoints = await Promise.all(models.map(async model => {
    if (model?.format !== 'spyrm-router-v1' || !Array.isArray(model.labels) ||
      model.labels.length !== labels.length || !labels.every(label => model.labels.includes(label)) ||
      !['Mixed', 'Pieces', 'Words'].includes(model.mode) || !Number.isFinite(model.cut) || model.cut < 0 || model.cut > 1)
      throw Error('Incompatible Places checkpoint')
    return {
      sha256: await fingerprint(model), mode: model.mode, cut: model.cut,
      correct: 0, routed: 0, wrong: 0, held: 0, falseForwards: 0, directionsCorrect: 0, ambiguousHeld: 0
    }
  }))
  const cases = []
  for (const row of rows) {
    const routes = models.map((model, i) => {
      const {route} = predict(row.text, model)
      const c = checkpoints[i]
      if (route === row.expected) c.correct++
      if (row.kind === 'ambiguous') {
        if (route === 'oos') c.ambiguousHeld++
      } else if (row.kind === 'outside') {
        if (route !== 'oos') c.falseForwards++
      } else if (route === row.expected) {
        c.routed++
        if (route === 'GetDirections') c.directionsCorrect++
      } else if (route === 'oos') c.held++
      else c.wrong++
      return route
    })
    if (includeCases) cases.push({...row, routes})
  }
  return {
    total: rows.length, inScope: rows.filter(r => r.kind === 'inScope').length,
    directions: rows.filter(r => r.expected === 'GetDirections').length,
    ambiguous: rows.filter(r => r.kind === 'ambiguous').length,
    outside: rows.filter(r => r.kind === 'outside').length,
    checkpoints, ...(includeCases ? {cases} : {})
  }
}

export async function examinePlaces(language, models, predict) {
  if (!['id', 'en'].includes(language)) throw Error('Choose id or en.')
  const rows = casesFor(language)
  return {
    edition: 'places-01', key: 'places-' + language, language, packSha256: await fingerprint(rows),
    ...await score(rows, models, predict, true)
  }
}

// The local CLI validates the rows with checkRows before calling this function.
// Never include case details, input paths or an input digest in this report.
export async function summarizeLocalPlaces(examples, models, predict) {
  const rows = examples.map(([text, group]) => makeCase(group, text))
  return {key: 'places-local', ...await score(rows, models, predict, false)}
}
