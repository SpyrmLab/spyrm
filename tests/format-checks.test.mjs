// SPDX-License-Identifier: MIT
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {formatOffers} from '../engine/format-checks.mjs'
import {validateRules,requirements,inspectDraft} from '../engine/draft.mjs'
import {combine,propose} from '../engine/brief-planner.mjs'
import {draftWords} from '../public/lang/draft.mjs'
import {extendCase} from '../scripts/brief-continue.mjs'
import {compareBrief} from '../scripts/brief-study.mjs'

function failed(text,config,style){
  return inspectDraft(text,validateRules(config),false,'',style).checks.filter(r=>!r.ok).map(r=>r.id)
}
test('a formatted template has named fields, emphasis, a heading and a postscript',()=>{
  const rules={blanks:2,highlights:2,heading:'markdown',postscript:'P.S.'}
  const good='# Our field trip\n\nHi [Name], meet [Friend] at **dawn** near the *river*.\nP.S. Bring a hat.'
  assert.deepEqual(failed(good,rules,'letter'),[])
  assert.deepEqual(failed('#\n\n[1] [link](here) [   ] *broken ** x\nP.S. ',rules),['heading','blanks','highlights','postscript'])
  assert.deepEqual(failed('## Heading\nP.P.S. Here we are.',{postscript:'P.S.'}),['postscript'])
  assert.deepEqual(failed('  "Hi [你好]"\n',{quoted:true,blanks:1}),[])
  assert.deepEqual(failed('“Hi”',{quoted:true}),['quoted'])
  assert.deepEqual(failed('<<Wave>>\n\np.p.s. Hello.',{postscript:'P.P.S.',heading:'angle'}),[])
  assert.deepEqual(failed('***\n1. **a**\n2. *b*',{highlights:2}),[])
  assert.deepEqual(failed('**  ** * * {hi} [9]',{blanks:1,highlights:1}),['blanks','highlights'])
  assert.match(requirements(validateRules(rules)),/postscript/)
  assert.doesNotMatch(requirements(validateRules({postscript:'P.S.',letterCase:'lower'})),/P\.S\./)
})

test('term limits compare entire words, support ranges and preserve the exact default',()=>{
  const cfg={term:'rain',uses:2}
  const line='Rain on the train, with rain and more rain.'
  assert.deepEqual(failed(line,cfg),['term'])
  assert.deepEqual(failed(line,{...cfg,termMode:'min'}),[])
  assert.deepEqual(failed(line,{...cfg,termMode:'max'}),['term'])
  assert.deepEqual(failed('train',{...cfg,termMode:'max'}),[])
  assert.deepEqual(failed('train',{...cfg,termMode:'min'}),['term'])
  assert.deepEqual(failed('rain. rain!',cfg),[])
  assert.match(requirements(validateRules({...cfg,termMode:'max',paragraphs:4})),/at most 2 times/)
  assert.doesNotMatch(requirements(validateRules({...cfg,termMode:'max',paragraphs:4})),/once in each/)
  assert.doesNotThrow(()=>validateRules({...cfg,max:1,termMode:'max'}))
})

test('formatting cannot silently override JSON or conflict with other checks',()=>{
  for(const bad of [{blanks:-1},{highlights:33},{highlights:1.4},{quoted:'true'},{postscript:'a\nb'},{heading:true},
    {termMode:'min'},{uses:2,term:'hi',termMode:'few'},{json:true,blanks:1},{json:true,postscript:'P.S.'},
    {heading:'angle',paragraphs:1},{quoted:true,end:'thanks'},{quoted:true,start:'Hi'}])
    assert.throws(()=>validateRules(bad))
  assert.deepEqual(validateRules({quoted:false,heading:'',blanks:0,highlights:0,termMode:'',postscript:''}),validateRules())
})

test('new grounded checks retain verbatim evidence and do not require a reference answer',()=>{
  const src=['Use “tea” less than 4 times.','Use at least 2 **bold** sections.',
    'Please put the title in double angle brackets.','Include a postscript starting with P.S.']
  const proposals=propose(src.join(' '),src,[['exactFrequency','tea|4',1],['endWith','P.S.',4]])
  assert.deepEqual(combine(proposals),{term:'tea',termMode:'max',uses:3,highlights:2,heading:'angle',postscript:'P.S.'})
  assert.ok(proposals.every(p=>src.includes(p.quote)))
  assert.deepEqual(formatOffers(['Do not use a Markdown heading.','A program about brackets.','Two thousand guests.']),[])
  assert.deepEqual(combine(propose(src[1],src,[])),{highlights:2})
  const jp='「波」を2回以上使ってください。'
  assert.deepEqual(combine(propose(jp,[jp],[])),{term:'波',termMode:'min',uses:2})
  const id='Tulis “sore” minimal 5 kali.'
  assert.deepEqual(combine(propose(id,[id],[])),{term:'sore',uses:5,termMode:'min'})
  const no='Use "zero" fewer than 1 time.'
  assert.deepEqual(combine(propose(no,[no],[])),{avoid:['zero']})
})

test('each added Studio control has a label in every language',()=>{
  const html=readFileSync(new URL('../public/compose.html',import.meta.url),'utf8')
  for(const id of ['blanks','highlights','quoted','postscript','heading','termMode']){
    assert.ok(html.includes('id="'+id+'"')&&html.includes('data-text="'+id+'"'))
    const phrases=draftWords[id].split('|')
    assert.equal(phrases.length,9)
    assert(phrases.every(s=>s.trim()))
  }
  assert.equal(typeof compareBrief,'function')
})

import {reviewPromises} from '../public/promises.mjs'

test('commitments invite review on practical drafts in each interface language',()=>{
  for(const [prompt,body,start] of [
    ['Write an invitation','🌱 Join us! P.S. We will reschedule if the park closes.','We will'],
    ['Escribe una invitación','Antes del sábado, le enviaremos la ubicación.','le enviaremos'],
    ['Annonce à tous','Nous fournirons tout le matériel.','Nous fournirons'],
    ['Eine Einladung','Wir werden die Kosten übernehmen.','Wir werden'],
    ['Prepare um convite','Você receberá um vale.','receberá'],
    ['招待状を書いて','当日は昼食をご用意します。','ご用意します'],
    ['초대장','간식을 무료로 제공합니다.','무료로'],
    ['写一封邀请函','我们将提供免费晚餐。','我们将'],
    ['Buat undangan','Untuk semua peserta, kami akan menanggung ongkos perjalanan.','kami akan']
  ]){
    const ranges=reviewPromises({task:'brief',brief:{prompt}},body)
    assert.equal(ranges.length,1,prompt)
    assert.ok(body.slice(ranges[0].start,ranges[0].end).startsWith(start),prompt)
  }
})
test('review skips fiction, questions, machine output and commitments supplied verbatim',()=>{
  const text="We’ll provide free parking."
  const review=(prompt,task='writing',style='auto',rules={})=>reviewPromises({task,style,brief:{prompt,rules}},text)
  assert.deepEqual(review('A fictional notice'),[])
  assert.deepEqual(review('An invitation','writing','fiction'),[])
  assert.deepEqual(review('A notice','reading'),[])
  assert.deepEqual(review('A notice','brief','auto',{json:true}),[])
  assert.deepEqual(review("Letter. We'll provide free parking."),[])
  assert.equal(review('Say thanks','writing','letter').length,1)
  assert.equal(reviewPromises({task:'dialogue',brief:{prompt:'A message'}},'Can you confirm we will attend?').length,0)
  const long="I promise <img src=x> " + '🌱'.repeat(250) + '. '
  const ranges=reviewPromises({task:'writing',style:'letter',brief:{prompt:'Thanks'}},long.repeat(12))
  assert.equal(ranges.length,8)
  for(const r of ranges){
    assert.ok(r.end-r.start<=190)
    assert.doesNotMatch(long.repeat(12).slice(r.start,r.end),/[\uD800-\uDBFF]$/u)
  }
})

test('negative requests never turn a quota into the opposite rule',()=>{
  const offer=str=>combine(propose(str,[str],[['includePhrase','dawn',1],['exactFrequency','dawn|3',1],['excludePhrase','dawn',1]]))
  const max={term:'dawn',uses:3,termMode:'max'}
  assert.deepEqual(offer('Do not use "dawn" more than 3 times.'),max)
  assert.deepEqual(offer('“dawn” should not appear more than 3 times.'),max)
  assert.deepEqual(offer('Use "dawn" no more than 3 times.'),max)
  assert.deepEqual(offer('Jangan tulis “dawn” lebih dari 3 kali.'),max)
  assert.deepEqual(offer('Do not use "dawn" fewer than 3 times.'),{...max,termMode:'min'})
  assert.deepEqual(offer('Do not use "dawn" 3 times.'),{})
  assert.deepEqual(offer('Avoid using "dawn" at least 3 times.'),{})
  assert.deepEqual(offer('Use "dawn" less than 1 time.'),{avoid:['dawn']})
  assert.deepEqual(failed('Not a <<title>> here.',{heading:'angle'}),['heading'])
})

import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('Studio study measures the disclosed response and keeps refusals in the denominator',async t=>{
  const root=mkdtempSync(join(tmpdir(),'study-check-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const calls=[]
  const prompt='Give two bullet points.'
  const composer={
    team:{},gen:{root,acquire(){return new AbortController()},release(){}},
    teacher:true,teach:async()=>'[["bulletCount","2",1]]',
    async draft(request,emit){
      calls.push(request)
      emit({kind:'done',first:{text:request.repair?'second':'baseline',clipped:false},
        edit:request.repair?{text:'changed answer',clipped:false}:null,accepted:false})
    }
  }
  const run=()=>compareBrief(composer,prompt,new AbortController().signal)
  const row=await run()
  assert.equal(calls.length,2)
  for(const call of calls){
    assert.equal(call.limit,768)
    assert.equal(call.prompt,prompt)
    assert.equal(call.outputLanguage,'auto')
    assert.equal(call.mode,'echo')
    assert.equal(call.task,'brief')
  }
  assert.deepEqual(calls[0].rules,{})
  assert.deepEqual(calls[1].rules,{bullets:2})
  assert.equal(row.revision.text,'changed answer')
  assert.equal(row.final.text,'second')
  composer.teach=async()=>'[]'
  const empty=await run()
  assert.equal(calls.length,3)
  assert.deepEqual(empty.direct,empty.final)
  assert.equal(empty.rules,0)
  composer.teach=async()=>'{'
  const failed=await run()
  assert(failed.plannerFailed)
  assert.deepEqual(failed.direct,failed.final)
})

import {draftTokens} from '../public/draft-view.mjs'

test('reading mode styles only complete delimiters and never changes arithmetic operators',()=>{
  const text='## Here is your answer\n\n**Building** a *test*.\n\n\\[\n\\text{Rate} = 4*5*6 = \\boxed{120}\n\\]\n1 \\times \\frac{1}{2} \\div 3\n\n`<svg onload=x>`'
  const tokens=draftTokens(text,true)
  const find=k=>tokens.filter(t=>t.kind===k).map(t=>text.slice(t.begin,t.end))
  assert.deepEqual(find('heading'),['Here is your answer'])
  assert.deepEqual(find('value'),['120'])
  assert.deepEqual(find('operator'),['\\times','\\div'])
  assert.deepEqual(find('numerator'),['1'])
  assert.deepEqual(find('denominator'),['2'])
  assert.deepEqual(find('strong'),['Building'])
  assert.deepEqual(find('em'),['test'])
  assert.deepEqual(find('code'),['<svg onload=x>'])
  for(const [i,t] of tokens.entries()){
    assert.ok(t.begin<t.end&&t.end<=text.length)
    if(i>0)assert.ok(tokens[i-1].end<=t.begin)
  }
  const literal='```js\nreturn "**example**"\n```'
  for(const source of ['**unfinished','3 * 4 * 2','2*3*4',literal,'\\boxed{75}', '^^'+literal, '**a** '.repeat(1000)])
    assert.deepEqual(draftTokens(source.replace('^^','')),[])
})

test('the continuation study preserves the first response and never passes rubrics to the model',async t=>{
  const root=mkdtempSync(join(tmpdir(),'study-length-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const prompt='Give two bullet points.'
  const signal=new AbortController().signal
  const replay={
    team:{},gen:{root,acquire(){return new AbortController()},release(){}},
    teacher:true,teach:async()=>'[["bulletCount","2",1]]',
    async draft(req,send){
      assert.deepEqual(req,{task:'brief',mode:'echo',limit:768,prompt,outputLanguage:'auto',
        rules:{bullets:2},repair:false,prefix:'* Noon'})
      send({kind:'done',first:{text:req.prefix+'\n* Midnight',clipped:false,tokens:5,trimmed:false}})
    }
  }
  const prior=await compareBrief({...replay,draft:async(req,send)=>{
    send({kind:'done',first:{text:'* Noon',clipped:true},accepted:false})
  }},prompt,signal)
  const run=()=>extendCase(replay,prior,prompt,'final',signal)
  assert.deepEqual(await run(),{text:'* Noon\n* Midnight',clipped:false,tokens:5,trimmed:false,added:true})
  replay.draft=async(req,send)=>send({kind:'done',first:{text:'Another reply'}})
  await assert.rejects(run,/Verify/)
  replay.draft=async()=>{throw Error('The model did not return text.')}
  assert.deepEqual(await run(),{text:'* Noon',added:false,tokens:0,clipped:true,trimmed:false})
  replay.teach=async()=>'[]'
  await assert.rejects(run,/Verify/)
  replay.draft=async()=>{throw Error('Worker failed')}
  await assert.rejects(()=>extendCase(replay,prior,prompt,'direct',signal),/Worker failed/)
})

import {chooseCheck,offerChoices,selectedChecks} from '../public/check-selection.mjs'

test('a writer can keep any subset of suggestions without reintroducing discarded words',()=>{
  const proposals=[
    {kind:'must',quote:'Add tide',change:{must:['tide']}},
    {kind:'must',quote:'Add moon',change:{must:['tide','moon']}},
    {kind:'must',quote:'Add rock',change:{must:['tide','moon','rock']}},
    {kind:'avoid',quote:'Skip sand',change:{avoid:['sand']}},
    {kind:'avoid',quote:'Skip shell',change:{avoid:['sand','shell']}},
    {kind:'frequency',quote:'Use sea twice',change:{term:'sea',uses:2}}
  ]
  const options=offerChoices(proposals)
  assert.deepEqual(selectedChecks(options),combine(proposals))
  for(let pick=0;pick<64;pick++){
    options.forEach((item,i)=>chooseCheck(options,item,!!(pick&(1<<i))))
    const applied=selectedChecks(options)
    const r=validateRules(applied)
    assert.deepEqual(r.must,['tide','moon','rock'].filter((s,i)=>pick&(1<<i)))
    assert.deepEqual(r.avoid,['sand','shell'].filter((s,i)=>pick&(8<<i)))
    assert.equal(r.term,pick&32?'sea':'')
  }
  assert(!proposals.some(p=>'checked' in p))
})

test('JSON key choices follow dependencies, including the required numeric keys',()=>{
  const items=offerChoices([
    {kind:'json',quote:'JSON',change:{json:true}},
    {kind:'keys',quote:'title, year',change:{keys:['title','year']}},
    {kind:'numbers',quote:'year',change:{numbers:['year']}}
  ])
  const apply=(index,value,selected)=>{
    chooseCheck(items,items[index],value)
    validateRules(selectedChecks(items))
    assert.deepEqual(items.map(i=>i.checked),selected)
  }
  apply(1,false,[true,false,false])
  apply(2,true,[true,true,true])
  apply(0,false,[false,false,false])
  apply(2,true,[true,true,true])
  apply(2,false,[true,true,false])
  apply(0,false,[false,false,false])
  apply(1,true,[true,true,false])
})

test('letter counts and unsourced comma or capitalization proposals start unchecked',()=>{
  const quote='In your response, include the letter "X" at least 5 times.'
  const choices=offerChoices([
    {kind:'frequency',quote,change:{term:'x',termMode:'min',uses:5}},
    {kind:'upper',quote,change:{letterCase:'upper'}},
    {kind:'noComma',quote,change:{noComma:true}},
    {kind:'lower',quote:'Tanpa huruf besar.',change:{letterCase:'lower'}},
    {kind:'noComma',quote:'Jangan pakai koma.',change:{noComma:true}}
  ])
  assert.deepEqual(choices.map(x=>x.checked),[false,false,false,true,true])
  assert.deepEqual(selectedChecks(choices),{letterCase:'lower',noComma:true})
  chooseCheck(choices,choices[0],true)
  assert.equal(selectedChecks(choices).uses,5)
})
