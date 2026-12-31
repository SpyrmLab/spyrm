// SPDX-License-Identifier: MIT
// Rebuild the included listings from original data and the credited travel subset.
import { load, train } from '../engine/index.mjs'
import { splitRows } from '../engine/examples.mjs'
import { draft } from '../public/market-core.mjs'

const messages = {
  jadwal: ['Bisa pindah jadwal ke besok?', 'Kapan jadwal kelas berikutnya?', 'Hari apa kelas dimulai?', 'Minta jadwal minggu ini', 'Tanggal berapa sesi pagi?', 'Apakah kelas besok libur?', 'Jam berapa sesi hari Jumat?', 'Tolong ubah jadwal kelas saya', 'Jadwal sesi sore masih tersedia?', 'Apa ada jadwal hari Sabtu?'],
  lokasi: ['Di mana lokasi ruang belajar?', 'Minta alamat gedung utama', 'Ruang kelas ada di lantai berapa?', 'Bagaimana cara ke lokasi acara?', 'Lokasi kelasnya di gedung mana?', 'Kirim peta lokasi ruang kelas', 'Apa alamat lengkap tempat belajar?', 'Boleh minta petunjuk arah ke gedung?', 'Ruang praktik dekat pintu mana?', 'Di mana lokasi pertemuan hari ini?'],
  materi: ['Tolong kirim materi pelajaran', 'Di mana unduh materi kelas?', 'Bisa minta salinan modul?', 'Apakah rekaman pelajaran tersedia?', 'Butuh tautan rekaman kelas', 'Saya mau mengunduh modul', 'Bagaimana cara unduh file materi?', 'Apa modulnya sudah ada?', 'Minta materi latihan minggu lalu', 'Kapan rekaman bisa diunduh?'],
  oos: ['Saya mau pesan dua kopi', 'Apa kabar?', 'Siapa nama kamu?', 'Berapa harga tiket pesawat?']
}
export function trainingData(key) {
  if (key !== 'pesan') return load(key)
  return splitRows(Object.entries(messages).flatMap(([label, rows]) => rows.map(text => [text, label])))
}
const collection = [
  ['inbox','Support inbox','Sort order questions into access, billing, delivery and returns.',
    ['What is my tracking number?', 'How do I unlock my login?', 'Why have you charged my account twice?']],
  ['tools','Community desk','Route questions to documentation, releases, service status or a person.',
    ['Are the servers down?', 'Get me a human agent.', 'How can I export the current model?']],
  ['travel','Travel desk','Recognize eight travel requests, from booking a flight to reporting a missing bag.',
    ['Is my luggage lost?', 'How do I get downtown by foot?', 'What restrictions do they have for carry-on?']],
  ['pesan','Ruang kelas','Sort Indonesian student questions by schedule, classroom location or learning materials.',
    ['Bisa minta jadwal kelas?', 'Di mana lokasi gedung utama?', 'Minta tautan rekaman pelajaran']]
]
export async function curated() {
  const catalog = []
  for (const [dataset,title,summary,examples] of collection) {
    const {model,report} = train(trainingData(dataset))
    const license = dataset === 'travel' ? 'CC-BY-3.0' : 'MIT'
    const credit = dataset === 'travel'
      ? 'Eight-intent subset of CLINC150 by Larson et al. (2019), filtered and fitted with Spyrm. https://github.com/clinc/oos-eval • https://creativecommons.org/licenses/by/3.0/'
      : 'Spyrm contributors (2026). Original examples in ' + (dataset === 'pesan' ? 'market/curated.mjs' : 'datasets/' + dataset + '.json')
    const item = await draft(model, {title, author:'Spyrm', summary, license, credit, examples})
    catalog.push({...item, benchmark:{correct:report.correct, total:report.total, dataset}})
  }
  return catalog
}
