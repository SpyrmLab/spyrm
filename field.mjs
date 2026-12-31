// SPDX-License-Identifier: MIT
import {labs,need} from './engine/council.mjs'
const hour=3600000
const code=i=>'field_'+String.fromCharCode(97+i)
const clean=key=>key.replaceAll('_',' ')
const priority=(c,i)=>({id:c.key,topic:clean(c.key),code:code(i),summary:'new public corpus'})
export const sources=lab=>lab.samples.filter(x=>x.info.source).map(({info})=>({
  ...info.source,id:info.id,counts:info.counts
})).sort((a,b)=>b.fetchedAt-a.fetchedAt)

export async function choose(team,ask,signal){
  const s=team.state
  const known=sources(team.lab)
  const update=(status,detail={})=>{
    s.discovery={status,time:Date.now(),...detail}
    team.emit('change')
  }
  const failed=(actor,problem,key)=>{
    update('error',{problem,next:Date.now()+hour/4,key})
    team.tick(actor,'sourceError',{problem})
  }
  if(team.scout&&known.length<16&&!(s.discovery?.next>Date.now())){
    let candidates=[]
    const exclude=known.map(x=>x.key)
    if(s.discovery?.status==='error'&&s.discovery.key)exclude.push(s.discovery.key)
    update('searching')
    team.tick('Echo','searching')
    try{
      const found=await team.scout('search',exclude,signal)
      signal.throwIfAborted()
      candidates=found.filter(x=>/^[a-z][a-z_]{0,23}$/.test(x.key)&&!exclude.includes(x.key)).slice(0,14)
      if(!candidates.length){
        update('exhausted',{next:Date.now()+12*hour})
        team.tick('Echo','exhausted')
      }
    }catch{
      signal.throwIfAborted()
      failed('Echo','catalog')
    }
    if(candidates.length){
      const count=candidates.length
      update('selecting',{count})
      const choices=candidates.map(priority)
      team.tick('Echo','selecting',{count,topics:choices.map(c=>c.topic)})
      const decision=await ask('Echo',{task:'field',choices})
      const {key,name,revision}=candidates.find(x=>x.key===decision.dataset)
      update('collecting',{name,count})
      team.tick('Pip','collecting',{name})
      try{
        const payload=await team.scout('collect',[key],signal,progress=>{
          if(!signal.aborted)team.tick('Pip','collecting',{...progress,name})
        })
        signal.throwIfAborted()
        update('validating',{name,count})
        team.tick('Pip','validating',{name})
        if(payload.source.revision!==revision)throw Error('Source changed during selection')
        const info=team.lab.register(payload,key)
        const {id,rows}=info
        s.titles[id]=name
        const next=known.length+1>=16?null:Date.now()+(known.length===0?60000:6*hour)
        update('ready',{name,id,count,next,rows})
        team.tick('Pip','discovered',{name,rows,id})
        team.save()
        return {...decision,dataset:id}
      }catch{
        signal.throwIfAborted()
        failed('Pip','collection',key)
        throw Error('source')
      }
    }
  }
  if(!known.length)return ask('Echo',{task:'prioritize',ledger:s.ledger})
  // Avoid starving bundled tasks while newly admitted ones catch up.
  // Choose among the oldest third, forcing the stalest task if overdue.
  const eligible=[...labs,...known.map(x=>x.id)]
  const last=id=>s.ledger[id]?.lastCycle||0
  eligible.sort((a,b)=>last(a)-last(b))
  const take=last(eligible[0])<=s.cycle-eligible.length*2?1:Math.ceil(eligible.length/3)
  const choices=eligible.slice(0,take).map((id,i)=>{
    const l=s.ledger[id]
    return {id,topic:clean(known.find(x=>x.id===id)?.key||id),code:code(i),
      summary:need(l)}
  })
  return ask('Echo',{task:'field',choices})
}
