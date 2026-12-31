// SPDX-License-Identifier: MIT
// Overall accuracy includes correctly held unrelated messages. Show the
// in-scope result separately, without inventing missing legacy counters.
export const count=n=>Number.isSafeInteger(n)&&n>=0
export function scoreBreakdown({correct,total,wrongOutside,outside}){
  if(![correct,total,wrongOutside,outside].every(count)||!total||wrongOutside>outside)return null
  const known=total-outside
  const knownCorrect=correct-(outside-wrongOutside)
  if(knownCorrect<0||knownCorrect>known)return null
  return {knownCorrect,known,wrongOutside,outside}
}
// The archive is a moving window. Only split a day's recorded outcomes
// when every completed cycle has an explicit test provenance flag.
export function testCounts(day,cycles){
  if(!count(day.promoted)||!count(day.retained))return null
  const expected=day.promoted+day.retained
  if(count(day.fresh)&&count(day.reused)&&day.fresh+day.reused===expected)return {fresh:day.fresh,reused:day.reused}
  const seen=new Set()
  let fresh=0
  for(const c of cycles){
    if(!c.test||!count(c.time)||c.time>8640000000000000||new Date(c.time).toISOString().slice(0,10)!==day.date)continue
    if(!count(c.cycle)||seen.has(c.cycle)||typeof c.test.fresh!=='boolean')return null
    seen.add(c.cycle)
    if(c.test.fresh)fresh++
  }
  return seen.size===expected?{fresh,reused:expected-fresh}:null
}

// Seven calendar days ending at the selected UTC date. Omit unknown
// counters, retain gaps, and never sum repeated test observations.
export function weekly({reports,cycles},end,today=new Date().toISOString().slice(0,10)){
  const date=Date.parse(end+'T00:00:00Z')
  if(!Number.isFinite(date)||!reports.some(r=>r.date===end))throw Error('Choose a recorded day.')
  const dates=Array.from({length:7},(_,i)=>new Date(date-(6-i)*86400000).toISOString().slice(0,10))
  const days=dates.map(d=>reports.find(r=>r.date===d)).filter(Boolean)
  const partial=days.length<7||days.some(d=>d.partial||d.date>=today)
  const sum=key=>days.every(d=>count(d[key]))?days.reduce((n,d)=>n+d[key],0):'unknown'
  const tests=days.map(d=>testCounts(d,cycles))
  const lines=['# Spyrm · Weekly lab notes','',dates[0]+' to '+end+' UTC','',
    days.length+' of 7 days recorded. '+(partial?'Partial coverage.':'All seven days have reports.'),
    '',sum('cycles')+' cycles, '+sum('decisions')+' agent decisions and '+sum('discovered')+' dataset discoveries.',
    sum('promoted')+' promotions, '+sum('retained')+' reference selections, '+sum('failed')+' failures and '+sum('interrupted')+' interruptions.']
  if(tests.every(Boolean)){
    const fresh=tests.reduce((a,b)=>a+b.fresh,0),reused=tests.reduce((a,b)=>a+b.reused,0)
    lines.push(fresh+' held-out evaluations and '+reused+' reused test results.')
  }else lines.push('The archive does not cover every test event. Evaluation counts are unavailable.')
  lines.push('','## Latest result per task','','| Task | Last cycle | Routed correctly | Unrelated accepted | Overall |','|---|---:|---:|---:|---:|')
  const latest=new Map()
  for(const day of days)for(const d of day.datasets)latest.set(d.id,d)
  const fraction=(n,total)=>count(n)&&count(total)&&total&&n<=total?n+'/'+total:'—'
  for(const d of latest.values()){
    const row=scoreBreakdown(d)
    const name=String(d.name).replace(/[^\p{L}\p{N} &-]/gu,' ').trim().slice(0,96)
    lines.push('| '+[name,count(d.lastCycle)?d.lastCycle:'—',fraction(row?.knownCorrect,row?.known),
      fraction(row?.wrongOutside,row?.outside),fraction(d.correct,d.total)].join(' | ')+' |')
  }
  lines.push('','The same checkpoint can appear in multiple cycles. Reference selections include first baselines. Overall results count correctly held unrelated requests. A lower unrelated acceptance rate is better.','')
  return lines.join('\n')
}
