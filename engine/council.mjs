// SPDX-License-Identifier: MIT
import {core} from './features.mjs'
import {better,checkValidation,fitCandidate} from './training.mjs'

export const modes={Mist:'Words',Zip:'Pieces',Drift:'Mixed'}
export const names=['Echo','Pip',...Object.keys(modes),'Kip']
export const labs=['tools','inbox','travel']

// Always compare against a real checkpoint. A new dataset starts with
// the same Auto fit as the manual lab, without scoring any test cases.
export function reference(train,val){
  let picked
  const attempts=[]
  for(const mode of Object.values(modes)){
    const steps=[]
    const {model,best}=fitCandidate(train,val,mode,{epochs:8,seed:42},e=>steps.push({...e,validationRows:val.length}))
    attempts.push(best)
    if(better(best,picked?.best))picked={model,best,steps}
  }
  Object.assign(picked.model,{attempts,memory:[],epochs:8,seed:42})
  return picked
}

export function slices(train,val){
  const words=new Set(train.flatMap(([s])=>core.words(s)))
  const sets={unseen:[],brief:[],outside:[]}
  for(const [i,[s,label]] of val.entries()){
    const tokens=core.words(s)
    if(tokens.some(t=>!words.has(t)))sets.unseen.push(i)
    if(tokens.length<=5)sets.brief.push(i)
    if(label==='oos')sets.outside.push(i)
  }
  return {sets,vocabulary:words.size}
}

// Perturbations are stress checks only. They never become training rows
// or count toward the validation or held-out test numbers.
export function perturb(val,kind){
  return val.map(([text,y])=>{
    const altered=kind==='trim'?text.replace(/([\p{L}\p{N}])[\p{L}\p{N}](?=\s|$)/u,'$1'):kind==='joined'?text.replace(/(\p{L})\s+(\p{L})/u,'$1$2'):
      kind==='spacing'?text.replace(/(\p{L}{3})(\p{L}{3})/u,'$1 $2'):
      text.replace(/(\p{L}{2})(\p{L})(\p{L})(\p{L})/u,'$1$3$2$4')
    return [altered,y]
  }).filter(([s],i)=>s!==val[i][0])
}

export const checks=['typo','spacing','joined','trim']
export function need(entry){
  if(!entry?.total)return 'unexplored'
  const last=entry.memory?.Echo?.at(-1)
  const outcome=last?.reason?' last '+last.action.split('_').at(-1)+' '+last.reason:''
  return entry.correct+'/'+entry.total+' valid, '+entry.errors+' unsafe, '+entry.review+' held.'+outcome
}
export function audit(val,models,slice,stress,full=false){
  const count=({correct})=>slice.reduce((sum,i)=>sum+Number(correct[i]),0)
  const [base,...trials]=models.map(m=>checkValidation(val,m))
  const robust=models.map(m=>stress.reduce((n,[s,y])=>n+Number(core.classify(core.vector(s,m),m).route===y),0))
  const rows=trials.map((c,i)=>{
    let gained=0,lost=0
    c.correct.forEach((ok,j)=>{
      if(ok&&!base.correct[j])gained++
      if(!ok&&base.correct[j])lost++
    })
    return {...c.metrics,gained,lost,slice:count(c),stress:robust[i+1]}
  })
  // The chosen check stays visible. Test every potential promotion on
  // the entire fixed suite, so switching probes cannot hide a regression.
  if(full&&rows.some(r=>!r.lost&&r.score>base.metrics.score+1e-12)){
    for(const kind of checks){
      const altered=perturb(val,kind)
      if(!altered.length)continue
      const score=m=>altered.reduce((n,[s,y])=>n+Number(core.classify(core.vector(s,m),m).route===y),0)
      const before=score(models[0])
      for(const [i,r] of rows.entries()){
        if(r.lost||r.score<=base.metrics.score+1e-12)continue
        const after=score(models[i+1])
        ;(r.probes??={})[kind]={before,after,total:altered.length}
        if(after<before)r.fragile=true
      }
    }
  }
  return {before:{...base.metrics,slice:count(base),stress:robust[0]},sliceSize:slice.length,stressSize:stress.length,rows}
}

export function select({before,rows},goal){
  let pick=-1
  for(const [i,c] of rows.entries()){
    c.reason=c.lost?'lost':c.score<=before.score+1e-12?'flat':
      c.fragile||c.stress<before.stress?'fragile':
      goal==='safe'&&c.wrong+c.unknownSent>before.wrong+before.unknownSent?'risk':'alternate'
    if(c.reason!=='alternate')continue
    const best=rows[pick]
    if(!best||c.slice>best.slice||c.slice===best.slice&&better(c,best))pick=i
  }
  if(pick>=0)rows[pick].reason='promoted'
  return pick
}
