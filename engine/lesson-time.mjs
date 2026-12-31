// SPDX-License-Identifier: MIT
// A shared run has seven intervals. Drift first chooses and then fits.
// A personal run records three intervals for the same agent. These are
// elapsed times including waits, never estimates of CPU or GPU time.
const team=['Echo','Pip','Mist','Zip','Drift','Kip']
const shared=['planning','preparing','planning','planning','planning','training','evaluating']
const personal=['planning','training','evaluating']
const max=86400000

export function timingRecord(task,times){
  if(!Array.isArray(times)||times.length!==(team.includes(task)?personal:shared).length)return
  const clean=[]
  let sum=0
  for(const value of times){
    if(!Number.isSafeInteger(value)||value<0||(sum+=value)>max)return
    clean.push(value)
  }
  if(sum>0)return clean
}

export function lessonTimes({cycle,events,started},task,end){
  if(!Array.isArray(events)||!Number.isSafeInteger(started)||!Number.isSafeInteger(end)||
    started<=0||end<=started||end-started>max)return
  const solo=team.includes(task)
  const plan=solo?personal:shared
  const owners=solo?[task,task,task]:[...team.slice(0,5),'Drift','Kip']
  let last=started,phase=-1
  const starts=[]
  for(let i=events.length-1;i>=0;i--){
    const e=events[i]
    if(e?.cycle!==cycle)continue
    if(!Number.isSafeInteger(e.time)||e.time<last||e.time>end)return
    last=e.time
    if(e.phase==='reviewing'&&phase===plan.length-1)continue
    if(phase>=0&&e.actor===owners[phase]&&(e.phase===plan[phase]||e.phase==='waiting'))continue
    phase++
    if(phase>=plan.length||e.actor!==owners[phase]||e.phase!==plan[phase])return
    starts.push(e.time)
  }
  if(starts.length!==plan.length)return
  return timingRecord(task,starts.map((v,i)=>(starts[i+1]??end)-v))
}

// Older local histories may still have all the transitions in the rolling
// event log. A partial first stage or a mismatched outcome is not evidence.
export function recoverLessonTimes({events,history}){
  for(const row of history){
    if(!row||row.times!==undefined||!Number.isSafeInteger(row.cycle)||typeof row.accepted!=='boolean')continue
    const cycle=row.cycle,notes=events.filter(e=>e?.cycle===cycle)
    const first=notes.at(-1),last=notes[0]
    if(first?.action!==''||events.length>=60&&first===events.at(-1)||
      last.phase!=='reviewing'||last.actor!==(row.track==='member'?row.task:'Echo')||
      last.action!==(row.accepted?'accepted':'retained')||!Number.isSafeInteger(last.time)||last.time<row.time)continue
    const times=lessonTimes({started:first.time,cycle,events:notes.slice(1)},row.task,row.time)
    if(times)row.times=times
  }
}
