// SPDX-License-Identifier: MIT
import {$,button,el,option} from './work.mjs'
import {partAt} from './parts.mjs'
import {operations} from './tables.mjs'

export function revisions(desk,documents,inspect,ask){
  const {t}=desk
  const controls=$('tools-table'),op=$('tbl-op'),col=$('tbl-col')
  let fingerprint=''
  function action(){
    if(desk.locked||!col.value)return
    ask(t(op.value)+' "'+col.value+'"')
  }
  function show(select){
    select.parentNode.firstElementChild.textContent=select.selectedOptions[0]?.textContent||''
  }
  op.onchange=()=>show(op)
  col.onchange=()=>show(col)
  $('tbl-check').onclick=action
  function sync(){
    const active=[...documents.values()].filter(d=>d.active&&d.tables?.length)
    const code=desk.lang.value+' '+active.map(d=>d.id).join('.')
    if(fingerprint!==code){
      fingerprint=code
      const current=op.value||'sum',field=col.value,labels=new Map()
      for(const d of active)for(const sheet of d.tables)for(const label of sheet.labels){
        const key=label.toLowerCase()
        if(key&&!labels.has(key)&&!label.includes('"')&&labels.size<512)labels.set(key,label)
      }
      const fields=[...labels.values()]
      controls.hidden=!fields.length
      op.replaceChildren(...operations.map(k=>option(t(k),k)))
      op.value=current
      col.replaceChildren(...fields.map(k=>option(k,k)))
      col.value=fields.includes(field)?field:fields[1]||fields[0]||''
      show(op);show(col)
    }
    op.disabled=col.disabled=$('tbl-check').disabled=desk.locked
    $('try-tables').hidden=!!documents.size||desk.current?.type==='router'||!!desk.current?.tuned
    $('try-tables').disabled=desk.locked
  }
  function samples(){
    const header=t('sampleGroup')+','+t('sampled')+'\n'
    const csv=(name,rows)=>new File([header+rows],name+'.csv',{type:'text/csv'})
    return [csv('Lagoon-01','Atoll,86\nReef,64\nCove,38\nChannel,52'),
      csv('Lagoon-02','Channel,52\nReef,82\nAtoll,86\nCove,32')]
  }
  function rows(item){
    const doc=documents.get(item.id),ids=item.indices
    const detail=el('details','cell-rows')
    detail.append(el('summary','',t('includedRows')+' · '+ids.length))
    const list=el('div','row-pages'),nav=el('div','line'),position=el('small')
    let page=0
    const back=button(t('previous'),()=>update(page-1),'small-link')
    const forward=button(t('next'),()=>update(page+1),'small-link')
    const width=6,pages=Math.ceil(ids.length/width)
    nav.append(back,position,forward)
    detail.append(list,nav)
    nav.hidden=pages<2
    function update(i){
      page=Math.max(0,Math.min(i,pages-1))
      list.replaceChildren()
      for(const idx of ids.slice(page*width,(page+1)*width)){
        const part=partAt(doc.parts,idx)
        const b=button('',()=>inspect(doc,idx),'data-row')
        const s=part.text.length>228?part.text.slice(0,225).replace(/[\ud800-\udbff]$/u,'')+'…':part.text
        b.append(el('small','',t('row')+' '+part.n+' ↗'),el('span','',s))
        list.append(b)
      }
      back.disabled=page===0;forward.disabled=page===pages-1
      position.textContent=page+1+' / '+pages
    }
    detail.ontoggle=()=>{if(detail.open)update(page)}
    return detail
  }
  function changes(first,next){
    const {list,total}=next.changes
    const detail=el('details','changes')
    detail.append(el('summary','',next.keyLabel+' · '+t('changeList')+' '+(total>list.length?list.length+' / ':'')+total))
    const cell=(doc,r)=>{
      if(!r)return el('span','','—')
      const file=documents.get(doc.id)
      const b=button(r.value,()=>inspect(file,r.index),'small-link')
      b.setAttribute('aria-label',[doc.name,t('row'),partAt(file.parts,r.index).n,r.value].join(' · '))
      return b
    }
    for(const row of list){
      const line=el('div','changed-line')
      line.append(el('strong','',row.name),cell(first,row.before),el('span','','→'),cell(next,row.after))
      detail.append(line)
    }
    detail.open=total<=4
    return detail
  }
  function render(turn,result){
    const name=turn.querySelector('.kind')
    name.lastChild.textContent=t('tableLab')+' · '+t(result.operation)+' · '+result.label
    const group=el('div','totals'),targets=new Map()
    const plain=[name.textContent]
    for(const item of result.items){
      const card=el('section','sheet-value')
      const title=[item.name,item.sheet].filter(Boolean).join(' · ')
      card.append(el('h4','',title))
      if(item.error){
        card.append(el('p','warn',t(item.error)))
        plain.push(title+' · '+t(item.error))
      }else{
        const number=el('div','sheet-number')
        number.append(el('strong','',item.value))
        plain.push(title+' · '+item.value+' · '+t('includedRows')+' '+item.indices.length)
        if(item.delta){
          const delta=item.changes?.total?button(item.delta,()=>{
            const detail=targets.get(item)
            if(!detail)return
            detail.open=true
            detail.querySelector('summary').focus({preventScroll:true})
            detail.scrollIntoView({block:'nearest'})
          },'delta'):el('span','delta',item.delta)
          delta.title=t('firstSheet')
          if(item.changes?.total)delta.setAttribute('aria-label',[title,item.delta,t('changeList')].join(' · '))
          delta.dataset.changed=String(item.changed)
          number.append(delta)
          plain.push(t('firstSheet')+' · '+item.delta)
        }
        card.append(number,rows(item))
      }
      group.append(card)
    }
    turn.append(group)
    if(result.items.some(i=>i.delta))turn.append(el('small','source-note','Δ · '+t('firstSheet')))
    for(const item of result.items){
      if(!item.changes?.total)continue
      const change=changes(result.items[0],item)
      if(result.items.length>2)change.firstElementChild.prepend(item.name+' '+item.sheet+' · ')
      targets.set(item,change)
      turn.append(change)
    }
    if(result.skipped)turn.append(el('small','source-note',t('notTabular')+' · '+result.skipped))
    const note=[result.operation==='count'?t('cellRows'):t('decimalPoints'),t('tableHint')].filter(Boolean).join(' · ')
    turn.append(el('small','source-note',note))
    return [...plain,note].join('\n')
  }
  return {sync,render,action,samples}
}
