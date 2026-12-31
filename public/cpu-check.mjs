// SPDX-License-Identifier: MIT
// Each displayed score is calculated from the responses in this recording.
const cpu=['spyrm','pythia'],gpu=['spyrm','spyrm-torch']
export const tasks=['tickets','notice','travel']
const need=ok=>{if(!ok)throw Error('Unexpected short-answer study')}
const answer=text=>{need(typeof text==='string'&&text.length<=256);return text.trim()}
const match=(value,target)=>answer(value)===answer(target)
export const readCpuCheck=data=>rescore(data,cpu)
export const readGpuCheck=data=>rescore(data,gpu)
function rescore(data,engines){
  need(data.format===1&&data.engines.spyrm==='0.28.0')
  if(engines===cpu)need(data.device==='cpu'&&data.engines.pythia==='1.9.0')
  else need(data.device==='gpu'&&data.accelerator==='mps'&&data.engines['spyrm-torch']==='0.28.0'&&
    data.metal?.spyrm==='MLX'&&data.metal?.['spyrm-torch']==='PyTorch')
  need(data.baseSha256==='5af571cbf074e6d21a03528d2330792e532ca608f24ac70a143f6b369968ab8c')
  need(JSON.stringify(data.seeds)==='[42,91,137]'&&Object.keys(data.tasks).length===tasks.length)
  return tasks.map(task=>{
    const {cases,summary,runs}=data.tasks[task]
    need(cases.length===24&&new Set(cases.map(row=>row.prompt)).size===24&&runs.length===6)
    const totals={spyrm:0,[engines[1]]:0},rows=[],times={}
    for(const seed of data.seeds){
      const hits={spyrm:0,[engines[1]]:0}
      for(const [i,row] of cases.entries()){
        need(typeof row.prompt==='string'&&row.prompt.length<=600&&answer(row.expected).length>0)
        const pair={}
        for(const key of engines){
          const text=answer(row.predictions[key][seed])
          const correct=match(text,row.expected)
          if(correct){hits[key]++;totals[key]++}
          pair[key]={text,correct}
        }
        rows.push({seed,question:i+1,prompt:row.prompt,expected:answer(row.expected),...pair})
      }
      for(const key of engines){
        const run=runs.find(row=>row.seed===seed&&row.engine===key)
        need(run?.scores.total===24&&hits[key]===run.scores.exact)
      }
    }
    for(const key of engines){
      need(summary[key].total===72&&summary[key].exact===totals[key])
      const elapsed=runs.filter(run=>run.engine===key).map(run=>run.trainSeconds).sort((a,b)=>a-b)
      need(elapsed.length===3&&elapsed.every(n=>Number.isFinite(n)&&n>0)&&elapsed[1]===summary[key].medianTrainSeconds)
      times[key]=elapsed[1]
    }
    return {task,rows,totals,times}
  })
}

export function readPrevious(control,data){
  need(control.format===1&&control.version==='0.27.0'&&control.against===data.engines.spyrm&&
    control.baseSha256===data.baseSha256)
  const groups=data.device==='cpu'?readCpuCheck(data):readGpuCheck(data)
  return groups.map(({task,rows,times,totals})=>{
    const trials=control[data.device][task]
    need(trials.length===data.seeds.length)
    for(const [i,r] of trials.entries())need(r.seed===data.seeds[i]&&r.predictions.length===24&&
      r.datasetSha256===data.tasks[task].datasetSha256&&Number.isFinite(r.trainSeconds)&&r.trainSeconds>0)
    const elapsed=trials.map(r=>r.trainSeconds).sort((a,b)=>a-b)[1]
    let before=0
    const compared=rows.map(({seed,prompt,expected,question,spyrm})=>{
      const text=answer(trials[data.seeds.indexOf(seed)].predictions[question-1])
      const correct=match(text,expected)
      if(correct)before++
      return {seed,prompt,expected,question,spyrm:{text,correct},current:spyrm}
    })
    return {task,rows:compared,times:{spyrm:elapsed,current:times.spyrm},totals:{spyrm:before,current:totals.spyrm}}
  })
}

export async function compareCpu({t,$}){
  const modes=['cpu','gpu','move-cpu','move-gpu']
  const fetchStudy=async(mode)=>{
    if(mode.startsWith('move-')){
      const device=mode.slice(5)
      cache[device]??=await fetchStudy(device)
      const reference=cache[device].data
      const response=await fetch('/previous-check.json',{signal:AbortSignal.timeout(12000)})
      if(!response.ok)throw Error('Missing controls')
      const controls=await response.json()
      return {data:{device,seeds:reference.seeds,engines:{spyrm:controls.version,current:controls.against}},scores:readPrevious(controls,reference)}
    }
    const response=await fetch('/'+mode+'-check.json',{signal:AbortSignal.timeout(12000)})
    if(!response.ok)throw Error('Missing results')
    const data=await response.json()
    return {data,scores:mode==='gpu'?readGpuCheck(data):readCpuCheck(data)}
  }
  const cache={cpu:await fetchStudy('cpu')}
  let selected=0,index=0,modeKey='cpu',engines=cpu,labels=['Spyrm','Pythia']
  let {data,scores}=cache.cpu
  const buttons=[]
  for(const [i,series] of scores.entries()){
    const button=document.createElement('button')
    button.type='button'
    button.setAttribute('aria-controls','cpu-example')
    button.append(document.createElement('span'))
    for(const engine of engines){
      const count=document.createElement('strong')
      const hidden=document.createElement('span')
      hidden.className='cpu-sr'
      count.append(hidden,document.createTextNode(''),document.createElement('small'))
      button.append(count)
    }
    button.onclick=()=>{selected=i;index=0;draw()}
    buttons.push(button)
    $('cpu-scores').append(button)
  }
  function draw(){
    const metal=data.device==='gpu',delta=modeKey.startsWith('move-')
    const section=delta?'previous':metal?'gpu':'cpu'
    $('cpu-type').textContent=(metal?'Metal · Spyrm':'CPU')+' · SmolLM2 135M'
    $('cpu-description').hidden=!metal||delta
    $('cpu-raw').href='/'+section+'-check.json'
    $('cpu-raw').download='spyrm-'+section+'-check.json'
    $('cpu-ref').textContent=delta?'docs/training-speed.md':metal?'docs/accelerators.md':'docs/short-answers.md'
    $('cpu-script').textContent=delta?'scripts/training_delta.py':'scripts/'+section+'_check.py'
    for(const [i,label] of labels.entries()){
      $('cpu-name-'+i).textContent=label
      $('cpu-version-'+i).textContent=data.engines[engines[i]]
      $('cpu-line-'+i).textContent=delta?label+' '+data.engines[engines[i]]:label
    }
    for(const mode of modes)$('study-'+mode).setAttribute('aria-pressed',String(mode===modeKey))
    buttons.forEach((b,i)=>{
      b.querySelectorAll('strong').forEach((node,j)=>{
        const key=engines[j]
        node.firstChild.textContent=(delta?data.engines[key]:labels[j])+' '
        node.childNodes[1].textContent=scores[i].totals[key]+' / 72'
        node.lastElementChild.textContent=scores[i].times[key].toFixed(3)+' s'
      })
      b.firstElementChild.textContent=t('check_'+tasks[i])
      b.setAttribute('aria-pressed',String(i===selected))
    })
    const {rows,task}=scores[selected]
    const item=rows[index]
    $('cpu-prompt').textContent=item.prompt.trim()
    $('cpu-expected').textContent=item.expected
    for(const engine of engines){
      const output=$(engine==='spyrm'?'cpu-spyrm':'cpu-pythia')
      output.dataset.hit=String(item[engine].correct)
      output.firstElementChild.textContent=item[engine].correct?'✓':'×'
      output.lastElementChild.textContent=item[engine].text||'∅'
    }
    $('cpu-location').textContent=t('check_'+task)+' · '+String(item.question).padStart(2,'0')+'/24 · '+t('check_seed')+' '+item.seed
    $('cpu-count').textContent=(index+1)+' / '+rows.length
    $('cpu-seed').value=String(item.seed)
    $('cpu-next-miss').hidden=!rows.some(r=>!r.spyrm.correct||!r[engines[1]].correct)
  }
  $('cpu-previous').onclick=()=>{index=(index+71)%72;draw()}
  $('cpu-next').onclick=()=>{index=(index+1)%72;draw()}
  $('cpu-seed').onchange=()=>{index=data.seeds.indexOf(Number($('cpu-seed').value))*24+index%24;draw()}
  $('cpu-next-miss').onclick=()=>{
    for(let turn=0;turn<72;turn++){
      index=(index+1)%72
      const item=scores[selected].rows[index]
      if(!item.spyrm.correct||!item[engines[1]].correct)break
    }
    draw()
  }
  for(const mode of modes)$('study-'+mode).onclick=async()=>{
    for(const m of modes)$('study-'+m).disabled=true
    try{
      cache[mode]??=await fetchStudy(mode)
      data=cache[mode].data
      scores=cache[mode].scores
      modeKey=mode
      engines=mode.startsWith('move-')?['spyrm','current']:mode==='cpu'?cpu:gpu
      labels=mode.startsWith('move-')?['Spyrm','Spyrm']:mode==='cpu'?['Spyrm','Pythia']:['MLX','PyTorch']
      draw()
    }catch{$('lookup').hidden=false}
    finally{for(const m of modes)$('study-'+m).disabled=false}
  }
  window.addEventListener('spyrm-language',draw)
  draw()
  $('cpu').hidden=false
}
