// SPDX-License-Identifier: MIT
import {t,eventText,number,locale} from './i18n.mjs'
import {showTeam} from './team.mjs'
const $=id=>document.getElementById(id)
const percent=n=>Number.isFinite(n)?n.toLocaleString(locale(),{style:'percent',maximumFractionDigits:1}):'—'
const builtins=new Map()
function put(node,value){if(node.textContent!==value)node.textContent=value}
function line(parent,tag,text){
  const el=document.createElement(tag)
  el.textContent=text
  parent.append(el)
  return el
}
// Never request a user's imported messages just to illustrate progress.
function example(parent,id,row){
  put(parent,t('Training row {0}',number(row+1)))
  if(!['tools','travel','inbox'].includes(id))return
  if(!builtins.has(id)){
    const rows=fetch('/api/data?id='+id).then(r=>r.json()).then(d=>d.train)
    builtins.set(id,rows)
  }
  builtins.get(id).then(rows=>{
    if(!parent.isConnected||!rows?.[row])return
    const [text,label]=rows[row]
    parent.setAttribute('translate','no')
    parent.textContent='“'+text+'”'
    parent.title=text
    line(parent,'b',label)
  }).catch(()=>builtins.delete(id))
}
function lesson(parent,id,step){
  parent.replaceChildren()
  const r=step?.rehearsal
  if(r){
    example(line(parent,'div',''),id,r.row)
    const text=line(parent,'span',t('Target score')+'  ')
    line(text,'strong',percent(r.before)+' → '+percent(r.after))
  }else if(step){
    line(parent,'div',t('Coverage')+'  ·  '+percent(step.coverage))
    if(step.bestEpoch)line(parent,'span',t('Best so far')+'  ·  '+t(step.bestMode)+'  ·  '+t('Epoch')+' '+step.bestEpoch)
  }
}
const modelNames={Words:'Word model',Pieces:'Subword model',Mixed:'Hybrid model',LoRA:'SmolLM2 · LoRA'}
export function timeline(r){
  const range=$('tape'),out=$('recorded')
  if(!range||!r?.steps.length)return
  range.max=r.steps.length
  range.value=r.steps.length
  range.oninput=()=>{
    const s=r.steps[Number(range.value)-1]
    out.replaceChildren()
    const title=t(modelNames[s.mode])+' · '+t('Epoch')+' '+s.epoch+' / '+r.config.epochs
    range.setAttribute('aria-valuetext',title)
    line(out,'b',title)
    line(out,'p',t('Validation')+' '+percent(s.accuracy)+'   ·   '+t('Loss')+' '+s.loss.toLocaleString(locale(),{maximumFractionDigits:4}))
    if(s.rehearsed!=null&&s.mode!=='LoRA')line(out,'p',t('Replayed {0} hard examples',s.rehearsed))
    lesson(line(out,'section',''),r.dataset,s)
  }
  range.oninput()
}
function stations(modes,active,step,epochs){
  const stage=$('stations')
  const binding=[locale(),...modes].join('-')
  if(stage.dataset.key!==binding){
    stage.dataset.key=binding
    stage.replaceChildren()
    for(const mode of modes){
      const node=line(stage,'span','')
      line(node,'i','')
      line(node,'b',t(mode))
    }
  }
  stage.hidden=false
  stage.dataset.index=active
  for(const [i,s] of [...stage.children].entries()){
    s.classList.toggle('current',active===i)
    s.classList.toggle('passed',i<active)
    s.style.setProperty('--fraction',i<active?1:i>active||modes[i]==='Qwen'?0:(step?.epoch||0)/epochs)
  }
}
export function showTraining(r,watching,displayName){
  const working=!!r
  const beacon=$('beacon')
  if(beacon.dataset.active!==String(working))beacon.dataset.active=String(working)
  if(beacon.dataset.watching!==String(watching))beacon.dataset.watching=String(watching)
  $('live').hidden=$('journal').hidden=$('live-log').hidden=!watching
  $('lab').setAttribute('aria-labelledby',watching?'live-mode':'headline')
  $('configure').hidden=$('choices').hidden=document.querySelector('.play').hidden=watching
  $('pace').hidden=watching||['LoRA','Team'].includes($('method').value)
  document.querySelector('[data-action=reset]').hidden=watching
  $('mentor-on').hidden=watching||!$('mentor-on').dataset.enabled
  $('stations').hidden=!watching
  const dock=$('docking')
  const team=!!(watching&&r.team)
  $('roster').hidden=!team
  $('live-status').hidden=$('lesson').hidden=team
  $('stations').classList.toggle('team-stations',team)
  if(r?.team)return showTeam(r,watching,displayName)
  put($('live').querySelector('strong'),t('Live'))
  if(!working){
    delete dock.dataset.training
    return
  }
  const s=r.steps.at(-1),{epochs,mode}=r.config
  const event=r.log[0],mentor=event?.agent==='Mentor'
  const modes=mode==='Auto'?['Words','Pieces','Mixed']:[mode]
  const current=s?.mode||modes[0]
  const total=epochs*modes.length,done=s?.step||0
  const progress=done+' / '+total
  const phase=eventText(event?.message||'Starting')
  const active=mentor?t('Qwen mentor'):t(modelNames[current])
  put(beacon.querySelector('b'),t('Live')+' · '+active)
  put(beacon.querySelector('span > span'),mode==='LoRA'||mentor?phase:progress+'  ·  '+displayName)
  const marker=document.querySelector('.record[data-training] .score')
  if(marker)put(marker,mentor?t('Reviewing'):t('Training')+' '+progress)
  if(!watching){delete dock.dataset.training;return}
  put($('live-name'),displayName)
  put($('live-mode'),active)
  const batch=/^Epoch (\d+) · batch/.exec(event?.message||'')
  const checking=event?.message==='Validating checkpoint'
  const epoch=batch?.[1]||Math.min(epochs,(s?.epoch||0)+Number(checking))
  put($('live-stage').firstElementChild,t('Epoch')+' '+epoch+' / '+epochs)
  put($('live-stage').lastElementChild,t('Validation')+' '+percent(s?.accuracy))
  const bar=$('passes')
  bar.setAttribute('aria-valuemax',total)
  bar.setAttribute('aria-valuenow',done)
  if(bar.children.length!==modes.length){
    bar.replaceChildren()
    for(const m of modes)line(bar,'i','')
  }
  for(const [i,track] of [...bar.children].entries()){
    track.style.setProperty('--done',Math.max(0,Math.min(1,done/epochs-i)))
  }
  // The last replay can be several epochs old. Keep it legible while later
  // passes finish, and label the source epoch separately from the live cursor.
  const last=r.steps.findLast(step=>step.mode===current&&step.rehearsal)
  const caption=last?t('Epoch')+' '+last.epoch+' · '+t('Replayed {0} hard examples',last.rehearsed):t('No examples replayed')
  put($('live-status'),mode==='LoRA'||mentor||!s?phase:caption)
  const pane=$('lesson')
  if(mentor||!s){
    delete pane.dataset.key
    pane.replaceChildren()
    line(pane,'div',t('Train')+' '+number(r.counts.train)+'   ·   '+t('Validation')+' '+number(r.counts.val)+'   ·   '+t('Test')+' '+number(r.counts.test))
    if(mentor&&s?.bestEpoch)line(pane,'span',t('Best so far')+' · '+t(s.bestMode)+' · '+t('Epoch')+' '+s.bestEpoch)
  }else{
    const sample=last||s
    const key=[r.id,sample.step,locale()].join('-')
    if(pane.dataset.key!==key){
      pane.dataset.key=key
      lesson(pane,r.dataset,sample)
    }
  }
  const stops=mentor?[...modes,'Qwen']:modes
  const index=mentor?stops.length-1:stops.indexOf(current)
  stations(stops,index,s,epochs)
  dock.dataset.training=r.id+'-'+index
  dock.dataset.pass=String(done)
}
