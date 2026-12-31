// SPDX-License-Identifier: MIT
// Run the installed teacher in a new temporary lab, with fixed prompts and seed.
// No training, private checkpoints or network access. Run both arms for a comparison.
import {mkdtempSync,rmSync,createReadStream} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {teacher} from '../local.mjs'
import {Generation} from '../generative.mjs'
import {Composer} from '../compose.mjs'
import {wholeAnswer} from '../public/independent.mjs'

const math=[
  ['en','A theatre sold 237 adult tickets at 18 dollars each and 164 child tickets at 9 dollars each. It paid 745 dollars in fees. How many dollars did it keep?',4997],
  ['id','Ada 43 kotak pensil dengan isi 24 pensil per kotak. Sebanyak 187 pensil dibagikan. Berapa pensil tersisa?',845],
  ['en','A baker used 187 grams of flour for each of 38 cakes. She began with 9500 grams. How many grams are left?',2394],
  ['id','Sebuah kebun memanen 1386 apel. Sebanyak 126 apel rusak. Sisanya dibagi rata ke 35 peti. Berapa apel per peti?',36],
  ['en','A printer makes 375 cards per hour for 16 hours. Of those, 125 are spoiled. How many packs of 25 good cards can be made?',235],
  ['id','Toko menjual 87 kaus merah seharga 73000 rupiah per kaus dan 34 kaus putih seharga 51000 rupiah per kaus. Berapa total rupiah yang diterima?',8085000],
  ['en','There are 46 rows of 19 seats in a hall. 328 are reserved and 117 other seats are broken. How many seats are available?',429],
  ['id','Rina menempuh 36 km per hari selama 17 hari. Budi menempuh 29 km per hari selama 14 hari. Berapa kilometer selisih jarak mereka?',206],
  ['en','A library buys 92 sets of 17 novels and receives 105 donated novels. It ships 27 novels to each of 32 schools. How many novels remain?',805],
  ['id','Sebuah taman berbentuk persegi panjang dengan panjang 47 meter dan lebar 36 meter. Kolam seluas 189 meter persegi menempati sebagian taman. Berapa meter persegi luas di luar kolam?',1503],
  ['en','A grower keeps 348 seedlings. She sells 14 trays of 23 seedlings and two empty pots. How many seedlings does she keep after the sale?',26],
  ['id','Pada awal tahun ada 815 anggota. Ada tambahan 23 anggota baru tiap bulan selama 7 bulan. Lalu 67 anggota keluar. Berapa anggota sekarang?',909]
]
const writing=[
  ['en','Write a short story about a bicycle mechanic who must choose between saving a clock and catching the last ferry. Describe the consequence of that choice.',{paragraphs:4,min:290,max:380,must:['ferry','clock'],end:'I let go.'}],
  ['id','Tulis cerita tentang Ina, penjaga perpustakaan yang menemukan peta di dalam buku. Ceritakan bagaimana ia memilih untuk menolong seorang pembaca dan apa akibatnya.',{paragraphs:3,min:230,max:300,must:['Ina','peta'],end:'Buku itu kembali.'}],
  ['en','Explain to a first-time editor how to plan, record and revise an interview for a community newsletter. Include concrete examples of open questions and consent.',{paragraphs:5,min:380,max:480,must:['interview','consent'],place:'transcript',at:4}],
  ['id','Buat panduan untuk warga yang ingin membuka kebun bersama. Jelaskan dari memilih lokasi sampai menyelesaikan sengketa jadwal menyiram. Gunakan contoh yang praktis.',{paragraphs:4,min:300,max:390,must:['kebun','jadwal'],place:'sengketa',at:3}],
  ['en','Write a first-person story about a lighthouse keeper who recognizes a forgotten melody in the fog and decides whether to signal a passing ship. Give it a clear ending.',{paragraphs:4,min:280,max:360,must:['melody','fog'],start:'I heard it again.'}],
  ['id','Tuliskan cerita fiksi tentang Tono yang merawat jembatan kayu di desa. Ia harus mengambil keputusan sulit ketika hujan membesar. Tunjukkan dampaknya pada warga.',{paragraphs:5,min:370,max:490,must:['Tono','hujan','jembatan'],start:'Kayu itu retak.'}]
]
// The first six writing tasks were used to develop paragraph instructions.
// Keep the confirmation briefs separate. Never use output checks to select a run.
const confirmation=[
  ['id','Tuliskan cerita fiksi tentang seorang penjual nasi yang menemukan kamera lama dalam keranjang. Ia harus memilih antara menjaga rahasia dan memulangkan kamera. Akhiri dengan konsekuensi pilihannya.',{paragraphs:4,min:260,max:360,must:['kamera','nasi'],end:'Ia tersenyum.'}],
  ['en','Write a guide for amateur astronomers on hosting a free stargazing event for children. Cover site selection, what to bring, and how to adapt when clouds appear.',{paragraphs:4,min:285,max:395,must:['clouds','children'],place:'telescope',at:2}],
  ['en','Write a story about an apprentice who has one night to repair the damaged mural above a train station. Let a mistake force an unexpected decision. Show how it ends.',{paragraphs:5,min:345,max:465,must:['mural','station'],start:'The paint was wet.'}],
  ['id','Buat panduan praktis bagi pemula untuk merekam pertunjukan musik sekolah dengan telepon. Bahas izin, suara, dan cara membagikan rekaman dengan orang tua.',{paragraphs:3,min:225,max:315,must:['izin','suara'],place:'orang tua',at:3}]
]
const controls=[
  ['en','A store has 42 notebooks and buys 7 pencil cases. How many pencils are in each case?',null],
  ['id','Ada 18 kotak buku dan 3 lemari. Berapa berat tiap kotak dalam kilogram?',null],
  ['en','A van travels for 17 hours across 4 towns. How many kilometers did it cover?',null],
  ['id','Ira punya 24 jeruk dan 6 apel. Berapa tinggi pohon di kebunnya dalam meter?',null]
]
const control=process.argv[3]==='controls'
const confirm=process.argv[3]==='confirm'
const sha=x=>createHash('sha256').update(x).digest('hex')
const guided=process.argv[2]==='guided'
if(!['guided','single'].includes(process.argv[2])||!['confirm','controls',undefined].includes(process.argv[3])||control&&!guided)
  throw Error('Use single or guided with optional confirm, or guided controls.')
const hash=createHash('sha256')
for await(const chunk of createReadStream(teacher))hash.update(chunk)
const dir=mkdtempSync(join(tmpdir(),'spyrm-lesson-'))
try{
  const composer=new Composer({gen:new Generation({dir})})
  const result={arm:process.argv[2],model:hash.digest('hex'),questions:sha(JSON.stringify(control?[controls]:confirm?[confirmation]:[math,writing])),math:[],writing:[]}
  for(const task of (control?['math']:confirm?['writing']:['math','writing'])){
    for(const [outputLanguage,prompt,reference] of (control?controls:task==='math'?math:confirm?confirmation:writing)){
      const body={mode:'echo',task,outputLanguage,prompt,limit:task==='math'?256:1024,guided}
      if(task==='writing')body.rules=reference
      let done
      await composer.draft(body,e=>{if(e.kind==='done')done=e},new AbortController().signal)
      const {first}=done
      const record={language:outputLanguage,tokens:first.tokens,ms:done.elapsed,sha:sha(first.text),clipped:first.clipped}
      if(guided)record.method=first.guidance
      if(task==='math'){
        record.lastLine=first.text.trim().split(/\r?\n/).at(-1)
        // All references are whole numbers. Normalize only the conventional
        // grouping mark for the requested language on the final line.
        const grouping=outputLanguage==='id'?/\b\d{1,3}(?:\.\d{3})+\b/g:/\b\d{1,3}(?:,\d{3})+\b/g
        record.value=wholeAnswer(record.lastLine.split('=').at(-1).replace(grouping,s=>s.replace(/[.,]/g,'')))
        record.expected=reference
        record.correct=control?first.guidance==='noFormula'&&!first.clipped:record.value===reference&&!first.clipped
      }else{
        record.words=first.stats.words
        record.paragraphs=first.text.split(/\n\s*\n/u).length
        record.failed=first.stats.checks.filter(c=>!c.ok).map(c=>c.id)
        record.languageGuess=first.language??null
        record.correct=!first.clipped&&!first.languageMismatch&&!first.stats.failed
      }
      console.error(task,result[task].length+1,record.correct,first.text.slice(-105))
      result[task].push(record)
    }
  }
  console.log(JSON.stringify(result,null,2))
}finally{
  rmSync(dir,{recursive:true,force:true})
}
