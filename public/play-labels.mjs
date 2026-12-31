// SPDX-License-Identifier: MIT
// Display only. Comparisons, predictions and downloads use the original IDs.
const indonesia={
  oos:'Perlu ditinjau',BookRestaurant:'Pesan meja',GetDirections:'Petunjuk jalan',
  GetPlaceDetails:'Detail tempat',GetWeather:'Cuaca',SearchPlace:'Cari tempat',
  docs:'Dokumentasi',human:'Bantuan petugas',status:'Status layanan',releases:'Rilis',
  access:'Akses akun',billing:'Tagihan',delivery:'Pengiriman',returns:'Pengembalian',
  change_language:'Ganti bahasa',definition:'Arti kata',spelling:'Ejaan',translate:'Terjemahan',
  book_flight:'Pesan penerbangan',book_hotel:'Pesan hotel',car_rental:'Sewa mobil',
  carry_on:'Bagasi kabin',directions:'Petunjuk jalan',distance:'Jarak',flight_status:'Status penerbangan',
  lost_luggage:'Bagasi hilang',accept_reservations:'Menerima reservasi',
  restaurant_reservation:'Pesan meja',restaurant_reviews:'Ulasan restoran',restaurant_suggestion:'Saran restoran',
  card_delivery_estimate:'Perkiraan kartu tiba',card_not_working:'Kartu bermasalah',
  card_payment_fee_charged:'Biaya pembayaran kartu',card_payment_not_recognised:'Transaksi tak dikenal',
  card_payment_wrong_exchange_rate:'Kesalahan kurs',automatic_top_up:'Isi ulang otomatis',
  pending_top_up:'Isi ulang tertunda',top_up_by_card_charge:'Biaya isi ulang lewat kartu',
  top_up_failed:'Isi ulang gagal',top_up_limits:'Batas isi ulang',declined_card_payment:'Pembayaran ditolak',
  pending_card_payment:'Pembayaran tertunda',request_refund:'Minta pengembalian dana',
  transaction_charged_twice:'Tagihan ganda',calendar:'Lihat kalender',calendar_update:'Ubah kalender',
  meeting_schedule:'Lihat jadwal rapat',schedule_meeting:'Jadwalkan rapat',cancel_transfer:'Batalkan transfer',
  declined_transfer:'Transfer ditolak',failed_transfer:'Transfer gagal',pending_transfer:'Transfer tertunda',
  top_up_by_bank_transfer_charge:'Biaya isi ulang lewat bank',card_about_to_expire:'Kartu akan kedaluwarsa',
  card_acceptance:'Penerimaan kartu',card_arrival:'Kedatangan kartu',card_linking:'Tautkan kartu',
  cook_time:'Waktu memasak',ingredient_substitution:'Bahan pengganti',ingredients_list:'Daftar bahan',recipe:'Resep',
  pto_balance:'Sisa cuti',pto_request:'Ajukan cuti',pto_request_status:'Status pengajuan cuti',pto_used:'Cuti terpakai',
  shopping_list:'Daftar belanja',shopping_list_update:'Ubah daftar belanja',todo_list:'Daftar tugas',todo_list_update:'Ubah daftar tugas'
}
export const localLabel=(raw,lang)=>lang==='id'&&Object.hasOwn(indonesia,raw)?indonesia[raw]:raw.replaceAll('_',' ')

// Handwritten probes, never translations of a visitor's text or original records.
const prompts={
  places:['Di mana restoran terdekat?','Bagaimana cara ke stasiun dari sini?','Tolong pesan meja untuk dua orang.'],
  language:['Apa arti kata lestari?','Bagaimana mengeja kata apotek?'],
  travel:['Berapa jauh bandara dari sini?','Koper saya belum tiba.'],
  dining:['Ada rekomendasi tempat makan?','Bisa pesan meja untuk besok?'],
  bank_card:['Kartu saya tidak bisa dipakai.','Kenapa ada biaya saat membayar dengan kartu?'],
  bank_top:['Kenapa isi ulang saya gagal?','Berapa batas isi ulang?'],
  payments:['Tagihan saya masuk dua kali.','Bagaimana cara meminta uang kembali?'],
  calendar:['Kapan rapat kita berikutnya?','Buat jadwal rapat untuk besok.'],
  bank_transfer:['Tolong batalkan transfer saya.','Transfer saya belum sampai.'],
  cards:['Kapan kartu saya tiba?','Kartu saya hampir kedaluwarsa.'],
  kitchen:['Berapa lama merebus telur?','Bisa ganti mentega dengan apa?'],
  tools:['Di mana panduan pemasangannya?','Apa yang baru di rilis terakhir?'],
  desk_pto:['Sisa cuti saya berapa hari?','Saya mau cuti hari Jumat.'],
  inbox:['Paket saya belum sampai.','Saya mau mengembalikan pesanan saya.'],
  desk_list:['Tolong tambahkan beras ke daftar belanja.','Apa saja tugas saya hari ini?']
}
export function sampleTexts(group,lang){
  const key=Object.hasOwn(prompts,group.source?.key)?group.source.key:group.id
  if(lang==='id'&&Object.hasOwn(prompts,key))return prompts[key]
  if(key==='places'&&lang==='en')return ['Where is the nearest restaurant?','How do I get to the train station?']
  if(key==='places'&&lang==='es')return ['¿Dónde encuentro un café cerca de mí?', '¿Cómo llego al centro en metro?']
  if(key==='places'&&lang==='fr')return ['Comment aller au port à pied ?', 'Où trouver un café près de moi ?']
  return []
}
