// SPDX-License-Identifier: MIT
// Run in the network helper. Only vetted Hub listings and viewer JSON are read.
// Neither model output, page content nor request parameters can supply a URL.
import {createHash} from 'node:crypto'
import {load,parse,validate} from './engine/data.mjs'
import {core} from './engine/features.mjs'

const hub='https://huggingface.co'
const viewer='https://datasets-server.huggingface.co'
const maxBytes=768*1024
const sha256=x=>createHash('sha256').update(x).digest('hex')

const catalogs=[
  {repo:'sonos-nlu-benchmark/snips_built_in_intents',term:'snips',author:'Sonos NLU Benchmark',
    license:'CC0-1.0',config:'default',field:'label',tasks:[
      ['places','Places & directions','Find places, request directions and check the weather.',
        ['SearchPlace','GetDirections','GetWeather','GetPlaceDetails','BookRestaurant'],'GetTrafficInformation']
    ]},
  {repo:'PolyAI/banking77',term:'banking77',author:'PolyAI · Casanueva et al. (2020)',
    prefix:'bank',negatives:['age_limit','atm_support','apple_pay_or_google_pay','exchange_via_app','fiat_currency_support','visa_or_mastercard'],
    license:'CC-BY-4.0',config:'default',field:'label',tasks:[
      ['cards','Card support','Distinguish card arrival, setup, expiration and acceptance questions.',
        ['card_arrival','card_linking','card_about_to_expire','card_acceptance'],'exchange_rate'],
      ['payments','Payment issues','Route pending, failed or duplicate payments and refund requests.',
        ['pending_card_payment','declined_card_payment','transaction_charged_twice','request_refund'],'country_support']
    ]},
  {repo:'clinc/clinc_oos',term:'clinc_oos',author:'CLINC · Larson et al. (2019)',
    prefix:'desk',negatives:['repeat','whisper_mode','smart_home','meaning_of_life','thank_you','goodbye'],
    license:'CC-BY-3.0',config:'plus',field:'intent',tasks:[
      ['kitchen','Kitchen assistant','Identify recipes, cooking times, ingredients and substitutions.',
        ['recipe','cook_time','ingredients_list','ingredient_substitution'],'roll_dice'],
      ['calendar','Calendar desk','Separate scheduling requests from calendar and meeting lookups.',
        ['schedule_meeting','meeting_schedule','calendar','calendar_update'],'tell_joke'],
      ['music','Music controls','Recognize playback requests, track names, skips and playlist edits.',
        ['play_music','what_song','next_song','update_playlist'],'time'],
      ['dining','Restaurant desk','Classify restaurant searches, reviews and table bookings.',
        ['restaurant_suggestion','restaurant_reviews','restaurant_reservation','accept_reservations'],'calculator'],
      ['car_care','Car maintenance','Recognize vehicle service, tire pressure and oil change requests.',
        ['last_maintenance','tire_pressure','oil_change_when','schedule_maintenance'],'flip_coin'],
      ['language','Language tools','Route spelling, definition, translation and language requests.',
        ['spelling','definition','translate','change_language'],'fun_fact'],
      ['reminders','Daily reminders','Tell reminders and timers apart from alarms and reminder edits.',
        ['alarm','timer','reminder','reminder_update'],'next_holiday']
    ]}
]

async function read(url,signal,revision){
  // Retry a cold viewer timeout once, still inside the global deadline.
  // Never retry a blocked response, redirect, changed license or rate limit.
  signal.throwIfAborted()
  try{return await request(url,signal,revision)}
  catch(err){
    signal.throwIfAborted()
    if(err.name!=='TimeoutError')throw err
    return request(url,signal,revision)
  }
}
async function request(url,signal,revision){
  const combined=AbortSignal.any([signal,AbortSignal.timeout(12000)])
  const res=await fetch(url,{signal:combined,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',
    headers:{Accept:'application/json','User-Agent':'Spyrm/0.19 (dataset discovery)'}})
  if(!res.ok||res.status!==200||res.redirected||!/^application\/json\b/i.test(res.headers.get('content-type')||'')||
      Number(res.headers.get('content-length'))>maxBytes||
      (revision&&res.headers.get('x-revision')!==revision)){
    await res.body?.cancel()
    throw Error('Public dataset response unavailable or changed.')
  }
  let size=0
  const chunks=[]
  for await(const chunk of res.body){
    size+=chunk.length
    if(size>maxBytes)throw Error('Public dataset response too large.')
    chunks.push(chunk)
  }
  combined.throwIfAborted()
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))
}

function page(c,path,query){
  return viewer+'/'+path+'?dataset='+c.repo+'&config='+c.config+'&split=train&'+query
}
function columns(c,body){
  const labels=body?.features?.find(f=>f.name===c.field)?.type?.names
  if(!Array.isArray(labels)||labels.length>512||!labels.every(x=>typeof x==='string'&&x.length<=100)||
      new Set(labels).size!==labels.length||!Array.isArray(body.rows)||!body.rows.length||body.rows.length>100||
      !Number.isInteger(body.num_rows_total)||body.num_rows_total<body.rows.length)
    throw Error('Incompatible label schema.')
  return labels
}
async function inspect(c,signal){
  const query=hub+'/api/datasets?search='+c.term+'&sort=downloads&limit=32'
  const results=await read(query,signal)
  const match=Array.isArray(results)&&results.find(r=>r?.id===c.repo)
  if(!match||match.disabled!==false||match.private!==false||match.gated!==false||
      !Array.isArray(match.tags)||!match.tags.includes('license:'+c.license.toLowerCase())||
      match.tags.filter(t=>typeof t==='string'&&t.startsWith('license:')).length!==1||
      !/^[0-9a-f]{40}$/.test(match.sha))throw Error('No approved public revision.')
  const index=page(c,'rows','offset=0&length=1')
  const labels=columns(c,await read(index,signal,match.sha))
  return {revision:match.sha,labels,queries:[query,index]}
}
// Build additional disjoint topic groups from the current ClassLabel vocabulary.
// Only ordinary support words can enter a proposed task or its action key.
// This also excludes unrelated card numbers, identity and account access labels.
const vocabulary=new Set(('about accept acceptance activate age alarm amount apple app atm automatic availability available '+
  'balance bank blocked busy by calendar call cancel card cards cash change charge charged cheque contactless credit currencies currency debit declined delivery deposit direct disposable double due '+
  'estimate exchange expire extra failed fee fees find frozen gas getting google help hours how in into issue last limit limits list location lost maintenance make meeting merchant money music needed new next normal not of oil on online order payment pay pending phone physical play playlist pressure price pto '+
  'rate receipt received receiving recipient recognised refund remaining request requests reservation restored reverted reward rewards schedule service settings shopping spare statement status stolen support supported sync task time timing tire to todo top transfer twice unable update up used via virtual volume what when withdrawal working wrong').split(' '))
const skipWords=new Set('about and any by can find get getting how in into new not of on or out the this to up via what when'.split(' '))
function tasks(c,index){
  const tasks=c.tasks.slice()
  if(!c.prefix)return tasks
  const reserved=new Set([...c.tasks.flatMap(t=>[...t[3],t[4]]),...c.negatives])
  const groups=new Map()
  for(const name of index.labels){
    if(reserved.has(name)||!/^[a-z][a-z_]{2,39}$/.test(name))continue
    const words=new Set(name.split('_'))
    if(![...words].every(x=>vocabulary.has(x)))continue
    for(const word of words){
      if(word.length<3||skipWords.has(word))continue
      if(!groups.has(word))groups.set(word,[])
      groups.get(word).push(name)
    }
  }
  const ordered=[...groups].sort(([a,x],[b,y])=>y.length-x.length||(a<b?-1:1))
  const outside=c.negatives.filter(x=>index.labels.includes(x))
  for(const [word,bag] of ordered){
    const labels=bag.filter(x=>!reserved.has(x)).sort().slice(0,5)
    if(labels.length<3||!outside.length)continue
    for(const label of labels)reserved.add(label)
    const title=word==='top'?'Top up':word==='pto'?'Time off':word[0].toUpperCase()+word.slice(1)
    tasks.push([c.prefix+'_'+word,title+' requests','Compare '+labels.length+' intents grouped by a shared term in the live catalog.',labels,outside.shift()])
  }
  return tasks
}
function offer(c,task,index){
  const [key,name,description,labels,outside]=task
  if(![...labels,outside].every(x=>index.labels.includes(x)))return null
  return {key,name,description,license:c.license,url:hub+'/datasets/'+c.repo,repo:c.repo,revision:index.revision}
}

// If an upstream becomes unavailable, work from the other live sources.
// Distinguish an empty approved catalog from a complete network failure.
export async function search({signal,exclude=[]}={}){
  const timeout=AbortSignal.timeout(45000)
  const stop=signal?AbortSignal.any([signal,timeout]):timeout
  const used=new Set(exclude)
  const pending=catalogs.filter(c=>c.prefix||c.tasks.some(t=>!used.has(t[0])))
  stop.throwIfAborted()
  const results=await Promise.allSettled(pending.map(async c=>{
    const index=await inspect(c,stop)
    return tasks(c,index).filter(t=>!used.has(t[0])).map(t=>offer(c,t,index)).filter(Boolean)
  }))
  stop.throwIfAborted()
  const found=results.flatMap(r=>r.status==='fulfilled'?r.value:[])
  if(!found.length&&results.some(r=>r.status==='rejected'))throw Error('Dataset search unavailable.')
  return found
}

function clean(raw){
  if(typeof raw!=='string'||raw.length>300)return ''
  raw=raw.normalize('NFKC')
  if(/[\p{Cc}\p{Cf}@<>{}]|https?:|www\.|(?:\d[\s().+-]*){5}|(?:\b(?:password|passcode|secret|account number)\b)/iu.test(raw))return ''
  const text=raw.trim().replace(/\s+/gu,' ')
  if(text.length<4||text.length>240||!/\p{L}/u.test(text))return ''
  return text
}
function samples(c,body,target,labels){
  const names=columns(c,body)
  if(names.length!==labels.length||!names.every((x,i)=>x===labels[i]))throw Error('Source labels changed.')
  const index=labels.indexOf(target)
  const rows=[]
  for(const item of body.rows){
    if(item.row?.[c.field]!==index)throw Error('Unexpected source label.')
    if(item.truncated_cells?.length)continue
    const text=clean(item.row?.text)
    if(text)rows.push([text,target])
  }
  return rows
}

// Remove ambiguous duplicates rather than keeping whichever class arrived
// first. A held-out real source intent supplies examples outside the task.
function partition(rows,labels,outside){
  const unique=new Map()
  const bundled=new Set(['travel','inbox','tools'].flatMap(id=>Object.values(load(id)).flat().map(([text])=>core.words(text).join(' '))))
  for(const [text,label] of rows){
    const key=core.words(text).join(' ')
    if(!key||bundled.has(key))continue
    if(!unique.has(key))unique.set(key,{text,label})
    else{
      const prior=unique.get(key)
      if(prior.label!==label)prior.label=null
      if(text<prior.text)prior.text=text
    }
  }
  const input=[]
  for(const label of [...labels,outside]){
    const bucket=[...unique.values()].filter(item=>item.label===label)
    if(bucket.length<12)throw Error('Insufficient distinct public examples.')
    bucket.sort((a,b)=>a.text<b.text?-1:a.text>b.text?1:0)
    for(const item of bucket)input.push({text:item.text,label:label===outside?'oos':label})
  }
  return validate(parse(JSON.stringify(input)))
}

export async function collect(key,{signal,onProgress}={}){
  const c=typeof key==='string'&&catalogs.find(x=>x.tasks.some(t=>t[0]===key)||
    x.prefix&&key.startsWith(x.prefix+'_')&&vocabulary.has(key.slice(x.prefix.length+1)))
  if(!c)throw Error('Unknown public task.')
  const timeout=AbortSignal.timeout(75000)
  const stop=signal?AbortSignal.any([signal,timeout]):timeout
  const index=await inspect(c,stop)
  const task=tasks(c,index).find(t=>t[0]===key)
  const meta=task&&offer(c,task,index)
  if(!meta)throw Error('Source schema no longer supports this task.')
  const [,,,labels,outside]=task
  const rows=[]
  const targets=[...labels,outside]
  for(const target of targets){
    stop.throwIfAborted()
    const filter=encodeURIComponent('"'+c.field+'"='+index.labels.indexOf(target))
    const url=page(c,'filter','where='+filter+'&offset=0&length=100')
    const body=await read(url,stop,index.revision)
    index.queries.push(url)
    rows.push(...samples(c,body,target,index.labels))
    onProgress?.({key,done:index.queries.length-2,total:targets.length,rows:rows.length})
  }
  stop.throwIfAborted()
  const data=partition(rows,labels,outside)
  const source={...meta,attribution:c.author,labels:[...labels],outside,queries:index.queries,fetchedAt:Date.now(),
    digest:sha256(JSON.stringify(data))}
  return {data,source}
}
