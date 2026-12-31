import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {room,round,agents,languages,engines} from '../public/reader-data.mjs'
const read=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url)))
const digest='4'.repeat(64)
function cards(){
  return {
    format:'spyrm-reading-1',model:digest,pythia:'b'.repeat(40),train:digest,questions:digest,
    seeds:[42,91],languages,limit:256,cards:read('scripts/reader_cards.json'),
    runs:agents.flatMap(member=>[42,91].map(seed=>{
      const item=engine=>({checkpoint:digest,answers:languages.map(lang=>({
        text:member==='Pip'?'same':engine+'-'+lang+'-'+seed,hash:digest
      }))})
      return {member,seed,spyrm:item('left'),pythia:item('right')}
    }))
  }
}

test('all language versions are complete and invalid decks fail closed',()=>{
  assert.equal(room(cards()).runs.length,12)
  for(const edit of [
    d=>d.seeds.reverse(),d=>d.runs.pop(),d=>d.runs[1]=d.runs[0],
    d=>delete d.cards.Kip.pt,d=>d.cards.Echo.en='',d=>d.cards.Echo.task='lists',
    d=>d.runs[0].pythia.answers[0].metadata='private',d=>d.runs[0].spyrm.answers.length=0,
    d=>d.runs[4].pythia.answers[0].hash='bad',d=>d.runs[4].spyrm.answers[2].text='\u0000',
    d=>d.limit=768,d=>d.runs[0].spyrm.checkpoint=null,d=>d.private='oops'
  ]){
    const d=cards()
    edit(d)
    assert.throws(()=>room(d))
  }
})

test('no names leak before a choice and reviewing cannot change a decision',()=>{
  for(const lang of languages){
    for(const seed of [42,91]){
      const deck=room(cards())
      for(const first of [true,false]){
        const game=round(deck,lang,seed,()=>first)
        const front=game.view(0)
        assert.equal(front.answers[0],(first?'left':'right')+'-'+lang+'-'+seed)
        assert.equal(front.prompt,deck.cards.Echo[lang])
        assert.doesNotMatch(JSON.stringify(front),/Spyrm|Pythia|Echo|LoRA|checkpoint|seed/iu)
        const prior=game.totals()
        assert.equal(prior.done,0)
        assert(!game.decide(0,'typo'))
        assert(game.decide(0,'a'))
        const read=game.view(0)
        assert.equal(read.member,'Echo')
        assert.equal(read.engines[0],engines[+!first])
        assert.equal(read.picked,'a')
        assert.equal(game.totals()[read.engines[0]],1)
        assert(!game.decide(0,'b'))
        assert.deepEqual(game.view(0),read)
        assert.equal(game.view(1).same,true)
        assert(!game.decide(1,'b'))
        assert(game.decide(1,'show'))
        assert.equal(game.totals().same,1)
        assert.equal(game.totals().tie,0)
        assert.equal(game.totals().skipped,0)
        assert(game.decide(2,'tie'))
        assert(game.decide(3,'show'))
        assert(game.decide(4,'b'))
        assert.equal(game.next(0),5)
        assert(game.decide(5,'tie'))
        assert.equal(game.next(3),-1)
        assert.deepEqual(game.totals(),{done:6,Spyrm:1,Pythia:1,tie:2,skipped:1,same:1})
        assert.equal(prior.done,0)
      }
    }
  }
})

test('unrecognized locale, seed, and position cannot be used for a decision',()=>{
  const deck=room(cards())
  assert.throws(()=>round(deck,'it',42))
  assert.throws(()=>round(deck,'en',80))
  const game=round(deck,'en',42)
  for(const i of [-1,.5,'0',null,undefined,6])assert(!game.decide(i,'a'))
  assert.equal(game.totals().done,0)
})

test('the instructor answers each request once and is separate from both seeds and decisions',()=>{
  const d=cards()
  const meta={model:'Qwen3.5-4B',limit:256,outputLanguage:'auto',questions:d.questions,weights:digest,runner:digest}
  d.studio={...meta,rows:agents.flatMap(member=>languages.map(lang=>({
    member,lang,text:'independent answer',hash:digest,tokens:2,clipped:false
  })))}
  const game=round(room(d),'ja',91)
  assert.equal(game.view(1).instructor,undefined)
  game.decide(1,'show')
  assert.equal(game.view(1).instructor.text,'independent answer')
  assert.deepEqual(game.totals(),{done:1,same:1,tie:0,Spyrm:0,Pythia:0,skipped:0})
  for(const edit of [s=>s.rows.pop(),s=>s.rows[3].tokens=269,s=>s.rows[1].lang='fr',
    s=>s.limit=288,s=>s.model='large',s=>s.rows[0].notes='private',s=>s.questions='6'.repeat(64)]){
    const bad=structuredClone(d)
    edit(bad.studio)
    assert.throws(()=>room(bad))
  }
})

test('the public exercise is traceable to the same 24 real runs and all 216 raw answers',async()=>{
  const {checkExercise}=await import('../scripts/reader-export.mjs')
  const study=read('public/members-benchmark.json')
  const data=read('public/reading.json')
  const {exam}=read('public/samples.json')
  assert.equal(data.school.rows.length,54)
  assert.equal(data.studio.rows.length,54)
  assert.equal(checkExercise(data,study,exam),216)
  const change=edit=>{
    const bad=structuredClone(data)
    edit(bad)
    assert.throws(()=>checkExercise(bad,study,exam))
  }
  change(d=>d.runs[0].pythia.answers[0].text+=' ')
  change(d=>d.runs[2].spyrm.checkpoint=d.runs[1].pythia.checkpoint)
  change(d=>d.cards.Echo.en+='?')
  const strings=data.runs.flatMap(r=>[...r.pythia.answers,...r.spyrm.answers])
  if(data.studio){
    change(d=>d.studio.rows[2].text+=' ')
    strings.push(...data.studio.rows)
  }
  if(data.school){
    change(d=>d.school.rows[3].text+='!')
    change(d=>d.school.models[0].cycle++)
    strings.push(...data.school.rows)
  }
  for(const {text} of strings)assert.doesNotMatch(text,/[\u0000]|<\||\/Users\/|\.spyrm\//u)
})

test('blind reading has an authored interface for all nine languages',async()=>{
  const {readerWords}=await import('../public/lang/reader.mjs')
  const {translate}=await import('../public/play-text.mjs')
  const {researchWords}=await import('../public/lang/research.mjs')
  for(const [key,v] of Object.entries(readerWords)){
    if(['Pip','Mist','Zip'].includes(key))continue
    assert.equal(v.split('|').length,9,key)
    assert(v.split('|').every(s=>s.trim()))
  }
  const html=readFileSync(new URL('../public/read.html',import.meta.url),'utf8')
  for(const [,key] of html.matchAll(/data-(?:text|label)="([^"]+)"/gu)){
    for(const code of languages)
      assert(readerWords[key]||researchWords[key]||translate(code,key)!==key,key)
  }
})

test('the reader can mark differences without attributing, changing or grading a response',async()=>{
  const {readingPair}=await import('../public/reader-data.mjs')
  const raw=read('public/reading.json')
  let compared=0
  for(const locale of languages)for(const seed of raw.seeds){
    const game=round(raw,locale,seed,()=>true)
    for(let i=0;i<agents.length;i++){
      const source=game.view(i)
      for(const highlight of [true,false]){
        const p=readingPair(source.answers,highlight)
        assert.deepEqual(Object.keys(p),['canMark','left','right'])
        assert.equal(typeof p.canMark,'boolean')
        assert.deepEqual([p.left,p.right].map(parts=>parts.map(([s])=>s).join('')),source.answers.map(a=>a.trim()))
        const hasMark=[...p.left,...p.right].some(([,on])=>on)
        assert.equal(hasMark,p.canMark&&highlight)
        if(source.same)assert.equal(p.canMark,false)
        if(highlight&&p.canMark)compared++
      }
      assert.deepEqual(game.view(i),source)
    }
    assert.equal(game.totals().done,0)
  }
  assert(compared>0)
})

function classExercise(){
  const d=cards()
  const models=agents.map((name,i)=>({name,cycle:25+i,weights:String(i+1).repeat(64),config:digest,
    selected:i%2===0}))
  const response=side=>agents.flatMap(member=>languages.map(lang=>({
    member,lang,text:member==='Pip'?'same':side+lang,hash:digest,tokens:2,clipped:false
  })))
  const meta={limit:256,outputLanguage:'auto',questions:d.questions,weights:d.model,runner:digest}
  d.studio={...meta,model:'Qwen3.5-4B',rows:response('tutor')}
  d.school={...meta,model:'Qwen2.5-0.5B-Instruct',models,rows:response('student')}
  return d
}

test('the instructor and students have their own blind decisions and checkpoint identities',async()=>{
  const {challenge}=await import('../public/reader-data.mjs')
  const deck=room(classExercise())
  for(const locale of languages){
    const a=challenge(deck,locale,()=>false),b=round(deck,locale,91,()=>false)
    assert.deepEqual(a.view(0),{prompt:deck.cards.Echo[locale],answers:['tutor'+locale,'student'+locale],same:false})
    assert(a.decide(0,'b'))
    assert.equal(a.view(0).model.cycle,25)
    assert.equal(a.view(0).instructor,undefined)
    assert.equal(a.view(0).engines[1],'student')
    assert.equal(a.view(0).model.selected,true)
    assert.equal(b.view(0).member,undefined)
    assert(!a.decide(1,'a'))
    assert(a.decide(1,'show'))
    assert.equal(a.view(1).model.selected,false)
    assert(a.decide(2,'a'))
    assert(a.decide(3,'tie'))
    assert(a.decide(4,'show'))
    assert.equal(a.next(4),5)
    assert.deepEqual(a.totals(),{done:5,student:1,teacher:1,same:1,tie:1,skipped:1})
    assert.equal(b.totals().done,0)
    assert.equal(b.view(0).model,undefined)
  }
  assert.throws(()=>challenge(room(cards()),'id'))
  assert.throws(()=>challenge(deck,'xx'))
  for(const edit of [
    o=>delete o.studio,o=>o.school.models.reverse(),o=>o.school.models[1].selected=1,
    o=>o.school.models[0].cycle=0,o=>o.school.models.pop(),o=>o.school.models[4].name='Pip',
    o=>o.school.models[2].weights='private',o=>o.school.rows[1].lang='en',
    o=>o.school.models[5].raw='private',o=>o.school.rows.pop(),o=>o.school.weights='9'.repeat(64)
  ]){
    const d=structuredClone(deck)
    edit(d)
    assert.throws(()=>room(d))
  }
})
test('the school comparison must use the same models as the full exam',async()=>{
  const {checkSelection}=await import('../scripts/reader-export.mjs')
  const {school}=classExercise()
  const exam={runs:[{name:'Base',weights:school.weights},...school.models.map(r=>({...r,scores:{}}))]}
  checkSelection(school,exam)
  assert.throws(()=>checkSelection(school,undefined))
  for(const edit of [s=>s[1].cycle++,s=>s[3].weights='e'.repeat(64),s=>s[4].config='a'.repeat(64),
                     s=>s[5].selected=!s[5].selected,s=>s[6].name='Echo']){
    const m=structuredClone(exam)
    edit(m.runs)
    assert.throws(()=>checkSelection(school,m))
  }
})

test('a blind link identifies a recording independently of language preferences, answer order and vote',async()=>{
  const {comparisonKey,decodeComparison,challenge}=await import('../public/reader-data.mjs')
  const deck=room(classExercise())
  const links=new Set()
  for(const lang of languages)for(const edition of ['42','91','school']){
    const play=flip=>edition==='school'?challenge(deck,lang,flip):round(deck,lang,+edition,flip)
    const first=play(()=>true),second=play(()=>false)
    for(const i of agents.keys()){
      const key=comparisonKey(deck,lang,edition,i)
      assert.match(key,/^#compare=[a-z]{2}\.(42|91|school)\.[1-6]\.[0-9a-f]{36}$/)
      assert.deepEqual(decodeComparison(key),{lang,edition,index:i})
      assert.deepEqual(first.view(i).answers,second.view(i).answers.reverse())
      first.decide(i,'show')
      assert.equal(comparisonKey(deck,lang,edition,i),key)
      assert.equal(second.view(i).picked,undefined)
      links.add(key)
    }
  }
  assert.equal(links.size,162)
  const key=comparisonKey(deck,'id','91',5)
  for(const malformed of [key+'?',key+'#',key+'\n',key+'%00',key.replace('.6.','.7.'),
      key.replace('=id','=eu'),key.replace('.91.','.93.'),key.toUpperCase(),null,0,{}])
    assert.equal(decodeComparison(malformed),null)
  for(const args of [['en','x',3],['it','42',0],['ja','91',6],['zh','42',.1]])
    assert.throws(()=>comparisonKey(deck,...args))
  assert.equal(comparisonKey(cards(),'zh','school',0),null)
  for(const edition of ['42','91','school']){
    const original=comparisonKey(deck,'es',edition,4)
    const student=edition==='school'
    const changes=student?[d=>d.studio.rows[37],d=>d.school.rows[37]]:
      ['spyrm','pythia'].map(side=>d=>d.runs[8+d.seeds.indexOf(+edition)][side].answers[1])
    for(const row of changes){
      const d=structuredClone(deck)
      row(d).hash='f'.repeat(64)
      assert.notEqual(comparisonKey(d,'es',edition,4),original)
      assert.equal(comparisonKey(d,'ja',edition,4),comparisonKey(deck,'ja',edition,4))
    }
  }
})

test('model-generated addresses remain text with a warning, separate from trusted UI links',async()=>{
  const {containsWebAddress}=await import('../public/reader-data.mjs')
  const {readerWords}=await import('../public/lang/reader.mjs')
  assert.equal(containsWebAddress('An address. [image](http://example.invalid/pic)'),true)
  assert.equal(containsWebAddress('WWW.example.invalid'),true)
  assert.equal(containsWebAddress('no extra details'),false)
  assert.equal(containsWebAddress('mailto:visitor@example.invalid'),true)
  assert.equal(containsWebAddress('We have 3.14 samples.'),false)
  assert.equal(readerWords.addressWarning.split('|').length,9)
  assert.match(readFileSync(new URL('../public/read.html',import.meta.url),'utf8'),/id="address-warning"[^>]*hidden/)
})
