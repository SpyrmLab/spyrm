// SPDX-License-Identifier: MIT
const tasks=['tickets','travel','notice']
const models={
  cpu:{structured:'Spyrm Structured',shuffle:'Spyrm · shuffled order',langrad:'Langrad 0.12.0',pythia:'Pythia 1.9.0'},
  gpu:{'structured-qwen':'Spyrm Structured','langrad-qwen':'Langrad 0.12.0'}
}
const words={
  en:{
    title:'Training results',overline:'Studio / Short English answers',
    intro:'Compare each model’s recorded answers with the expected text. Switch between the original test and a second set of new examples.',
    method:'Method and results on GitHub ↗',sources:'Data sources · CLINC150 (CC BY 3.0) ↗',raw:'Download answers · JSON ↓',
    theme:'Switch theme',language:'Language',back:'← Studio',hardware:'Training hardware',split:'Test set',
    original:'Original',transfer:'Transfer',tickets:'Tickets',travel:'Travel',notice:'Announcements',total:'Overall',
    design:'Each task uses 24 English prompts × 3 training seeds. Scores count exact matches out of 72 answers per task. Only outer whitespace is ignored.',
    ordering:'Both Spyrm runs train seven projections. Structured spreads examples across training by answer pattern. The baseline shuffles them.',
    limits:'Tickets and announcements are synthetic. Travel uses known intents from CLINC150. CPU and GPU use different base models. These small tests measure short answers only.',
    answers:'Inspect answers',explain:'A seed controls randomness in training. Each row compares models on one prompt with the same seed. Filters change this list only.',
    task:'Task',allTasks:'All tasks',seed:'Training seed',allSeeds:'All seeds',filter:'Show',different:'Different answers',error:'Any error',all:'All answers',
    prev:'Previous',next:'Next',expected:'Expected',exact:'Match',miss:'Mismatch',blank:'(empty)',shuffle:'Spyrm · shuffled order',
    empty:'No matches. Try All answers.',count:(a,b,n)=>a+'–'+b+' of '+n+' comparisons',
    loading:'Loading recorded answers…',failed:'Could not load the complete results. Reload the page or check the GitHub report.'
  },
  id:{
    title:'Hasil pelatihan',overline:'Studio / Jawaban singkat bahasa Inggris',
    intro:'Bandingkan jawaban tiap model dengan jawaban acuan. Pilih soal awal atau uji transfer yang memakai contoh baru.',
    method:'Metode dan hasil di GitHub ↗',sources:'Sumber data · CLINC150 (CC BY 3.0) ↗',raw:'Unduh jawaban · JSON ↓',
    theme:'Ganti tema',language:'Bahasa',back:'← Studio',hardware:'Perangkat pelatihan',split:'Kumpulan soal',
    original:'Soal awal',transfer:'Uji transfer',tickets:'Tiket',travel:'Perjalanan',notice:'Pengumuman',total:'Keseluruhan',
    design:'Setiap tugas berisi 24 soal bahasa Inggris yang diulang dengan tiga nilai awal acak. Skor menghitung kecocokan persis dari 72 jawaban per tugas. Hanya spasi dan baris kosong di kedua ujung yang diabaikan.',
    ordering:'Kedua versi Spyrm melatih tujuh proyeksi. Structured menyebar contoh berdasarkan pola jawaban selama pelatihan. Versi pembanding mengacak urutannya.',
    limits:'Tiket dan pengumuman memakai contoh buatan. Soal perjalanan memakai kategori yang sudah dikenal dari CLINC150. CPU dan GPU memakai model dasar berbeda. Uji kecil ini hanya mengukur jawaban singkat.',
    answers:'Periksa jawaban',explain:'Nilai awal mengatur pengacakan saat pelatihan. Tiap baris membandingkan jawaban model untuk satu soal dan nilai awal yang sama. Filter hanya mengubah daftar ini.',
    task:'Tugas',allTasks:'Semua tugas',seed:'Nilai awal',allSeeds:'Semua nilai',filter:'Tampilkan',different:'Jawaban berbeda',error:'Ada kesalahan',all:'Semua jawaban',
    prev:'Sebelumnya',next:'Berikutnya',expected:'Acuan',exact:'Cocok',miss:'Tidak cocok',blank:'(kosong)',shuffle:'Spyrm · urutan acak',
    empty:'Tidak ada hasil. Coba pilih Semua jawaban.',count:(a,b,n)=>a+'–'+b+' dari '+n+' perbandingan',
    loading:'Memuat jawaban…',failed:'Hasil tidak dapat dimuat secara lengkap. Muat ulang halaman atau buka laporan di GitHub.'
  }
}

// Reject partial exports before showing totals or converting them to bars.
export function comparisons(data){
  if(data?.format!==1||!Array.isArray(data.seeds)||data.seeds.length!==3||
      data.seeds.some((seed,index)=>seed!==[42,91,137][index])||
      !Array.isArray(data.cases)||data.cases.length!==144)throw Error('Invalid study')
  const groups=new Map(),seen=new Set()
  const keys=[...Object.keys(models.cpu),...Object.keys(models.gpu)]
  const rows=data.cases.flatMap(item=>{
    const {task,split,prompt,expected,predictions}=item
    if(!tasks.includes(task)||!['original','transfer'].includes(split)||typeof prompt!=='string'||!prompt.trim()||
      typeof expected!=='string'||!expected.trim())throw Error('Invalid case')
    const id=task+'/'+prompt.trim()
    if(seen.has(id))throw Error('Duplicate prompt')
    seen.add(id)
    const group=split+'/'+task
    groups.set(group,(groups.get(group)||0)+1)
    for(const key of keys){
      const outputs=predictions?.[key]
      if(!Array.isArray(outputs)||outputs.length!==3||outputs.some(value=>typeof value!=='string'))throw Error('Missing answers')
    }
    return data.seeds.map((seed,index)=>({task,split,prompt,expected:expected.trim(),seed,
      outputs:Object.fromEntries(keys.map(key=>[key,predictions[key][index].trim()]))}))
  })
  if(groups.size!==6||[...groups.values()].some(count=>count!==24))throw Error('Incomplete task')
  return rows
}

async function start(){
  const $=id=>document.getElementById(id)
  const el=(tag,text='',cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls})
  const root=document.documentElement
  let hardware='cpu',split='transfer',copy,rows,offset=0,failed=false
  const pageSize=6
  const name=key=>key==='shuffle'?copy.shuffle:models[hardware][key]
  function summary(){
    const title=hardware==='cpu'?'CPU · SmolLM2-135M-Instruct':'GPU · Metal · Qwen2.5-0.5B-Instruct'
    $('scope').textContent=title+' / '+copy[split]
    $('design').textContent=copy.design
    $('ordering').hidden=hardware!=='cpu'
    $('ordering').textContent=copy.ordering
    const group=rows.filter(row=>row.split===split)
    const columns=['total',...tasks].map(task=>[task,task==='total'?group:group.filter(r=>r.task===task)])
    const cards=Object.keys(models[hardware]).map(key=>{
      const card=el('section','','model'),list=el('dl')
      for(const [task,cases] of columns){
        const score=cases.filter(r=>r.outputs[key]===r.expected).length
        const cell=el('div'),value=el('dd',score+'/'+cases.length)
        const bar=Object.assign(el('progress'),{max:cases.length,value:score})
        bar.setAttribute('aria-hidden','true')
        value.append(bar)
        cell.append(el('dt',copy[task]),value)
        list.append(cell)
      }
      card.append(el('h3',name(key)),list)
      return card
    })
    $('summary').replaceChildren(...cards)
  }
  function answer(row,keys){
    const details=el('details'),title=el('summary'),list=el('dl')
    title.append(el('span',copy[row.task]+' · '+copy.seed+' '+row.seed+'   /   '))
    const text=row.prompt.trim().replace(/\s+/g,' ')
    title.append(Object.assign(el('b',text.length>80?text.slice(0,80)+'…':text),{lang:'en'}))
    for(const key of ['expected',...keys]){
      const cell=el('div'),value=key==='expected'?row.expected:row.outputs[key]
      const term=el('dt',key==='expected'?copy.expected:name(key))
      if(key!=='expected'){
        const ok=value===row.expected
        term.append(el('b',ok?copy.exact:copy.miss,ok?'match':'miss'))
      }
      cell.append(term,Object.assign(el('dd',value||copy.blank,'output'),{lang:value?'en':root.lang}))
      list.append(cell)
    }
    details.append(title,Object.assign(el('div',row.prompt,'prompt'),{lang:'en'}),list)
    return details
  }
  function list(){
    const keys=Object.keys(models[hardware]),task=$('task').value,seed=$('seed').value,filter=$('filter').value
    const visible=rows.filter(r=>{
      if(r.split!==split||task!=='all'&&r.task!==task||seed!=='all'&&String(r.seed)!==seed)return false
      if(filter==='different')return keys.some(k=>r.outputs[k]!==r.outputs[keys[0]])
      if(filter==='error')return keys.some(k=>r.outputs[k]!==r.expected)
      return true
    })
    const page=visible.slice(offset,offset+pageSize).map(r=>answer(r,keys))
    if(page.length)page[0].open=true
    $('cases').replaceChildren(...page)
    $('count').textContent=page.length?copy.count(offset+1,offset+page.length,visible.length):copy.empty
    $('prev').disabled=offset===0
    $('next').disabled=offset+page.length>=visible.length
  }
  function translate(){
    root.lang=$('language').value
    copy=words[root.lang]
    document.title=copy.title+' · Spyrm Studio'
    document.querySelectorAll('[data-copy]').forEach(node=>{node.textContent=copy[node.dataset.copy]})
    for(const key of ['theme','language','hardware','split'])$(key).setAttribute('aria-label',copy[key])
    $('back').textContent=copy.back
    $('state').textContent=failed?copy.failed:copy.loading
    if(rows){summary();list()}
  }
  $('language').value=globalThis.spyrmPrefs?.read('language')==='id'?'id':'en'
  $('language').onchange=()=>{translate();globalThis.spyrmPrefs?.write('language',root.lang)}
  $('theme').onclick=()=>{
    root.dataset.theme=root.dataset.theme==='dark'?'light':'dark'
    globalThis.spyrmPrefs?.write('theme',root.dataset.theme)
    document.querySelector('[name="theme-color"]').content=root.dataset.theme==='dark'?'#060d18':'#f4fafb'
  }
  translate()
  try{
    const response=await fetch(new URL('./training-results.json',import.meta.url))
    if(!response.ok)throw Error('Unavailable')
    const data=await response.json()
    rows=comparisons(data)
    for(const seed of data.seeds)$('seed').add(new Option(String(seed),String(seed)))
  }catch{
    failed=true
    $('state').textContent=copy.failed
    return
  }
  for(const kind of ['hardware','split']){
    const buttons=$(kind).querySelectorAll('button')
    for(const button of buttons)button.onclick=()=>{
      for(const item of buttons)item.setAttribute('aria-pressed',String(item===button))
      if(kind==='hardware')hardware=button.value
      else split=button.value
      offset=0
      summary()
      list()
    }
  }
  for(const key of ['task','seed','filter'])$(key).onchange=()=>{offset=0;list()}
  $('prev').onclick=()=>{offset-=pageSize;list()}
  $('next').onclick=()=>{offset+=pageSize;list()}
  summary()
  list()
  $('state').hidden=true
  $('results').hidden=false
}
if(typeof document!=='undefined')start()
