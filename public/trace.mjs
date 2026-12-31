// SPDX-License-Identifier: MIT
import {locale} from './i18n.mjs'

const words={
  en:['Features','Weight','Contribution','Other features','Show calculation','No familiar features. Held for review.','Select a feature and a label.'],
  es:['Rasgos','Peso','Contribución','Otros rasgos','Ver cálculo','Sin rasgos conocidos. Requiere revisión.','Elige un rasgo y una etiqueta.'],
  fr:['Indices','Poids','Contribution','Autres indices','Voir le calcul','Aucun indice connu. À vérifier.','Sélectionnez un indice et une étiquette.'],
  de:['Merkmale','Gewicht','Beitrag','Übrige Merkmale','Berechnung anzeigen','Keine bekannten Merkmale. Prüfung erforderlich.','Merkmal und Klasse auswählen.'],
  pt:['Atributos','Peso','Contribuição','Outros atributos','Ver cálculo','Nenhum atributo conhecido. Requer revisão.','Escolha um atributo e um rótulo.'],
  ja:['特徴量','重み','寄与','その他の特徴量','計算を表示','既知の特徴量がなく、確認が必要です。','特徴量とラベルを選択してください。'],
  ko:['특징','가중치','기여도','나머지 특징','계산 보기','알려진 특징이 없어 검토가 필요합니다.','특징과 라벨을 선택하세요.'],
  zh:['特征','权重','贡献值','其他特征','查看计算','未匹配已知特征，等待审核。','选择特征和标签。'],
  id:['Fitur','Bobot','Kontribusi','Fitur lain','Lihat hitungan','Tidak ada fitur yang dikenali. Perlu ditinjau.','Pilih fitur dan label.']
}
const views=new WeakMap()
const svgNS='http://www.w3.org/2000/svg'
const nameOf=item=>item.name??'#'+item.index
function put(el,value){
  if(el.textContent!==value)el.textContent=value
}
function add(parent,tag,cls){
  const el=document.createElement(tag)
  el.className=cls
  parent.append(el)
  return el
}

// Retain the actual controls across streamed epochs, including keyboard
// focus and the disclosure state. Until a user picks a node, follow the
// current leaders. Vocabulary indices can change across cross-validation folds.
function create(container){
  const lang=locale()
  const [features,weight,contribution,rest,audit,noMatch,hint]=words[lang.slice(0,2)]||words.en
  const percent=new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:1}).format
  const num=new Intl.NumberFormat(lang,{maximumSignificantDigits:5}).format
  const signed=x=>(x>0?'+':'')+num(x)
  const panel=add(container,'div','sp-trace')
  panel.translate=false
  const empty=add(panel,'p','sp-trace-empty')
  put(empty,noMatch)
  const body=add(panel,'div','sp-trace-body')
  const header=add(body,'div','sp-trace-header')
  const source=add(header,'span',''),help=add(header,'span','sp-trace-help'),target=add(header,'span','')
  put(help,hint)
  const plot=add(body,'div','sp-trace-plot')
  const left=add(plot,'div','sp-trace-left')
  const svg=document.createElementNS(svgNS,'svg')
  svg.setAttribute('viewBox','0 0 100 100')
  svg.setAttribute('preserveAspectRatio','none')
  svg.setAttribute('aria-hidden','true')
  plot.append(svg)
  const right=add(plot,'div','sp-trace-right')
  for(const [column,label] of [[left,features],[right,'Softmax']]){
    column.setAttribute('role','group')
    column.setAttribute('aria-label',label)
  }
  const details=add(body,'details','sp-trace-math')
  const toggle=add(details,'summary','')
  const formula=add(toggle,'span',''),more=add(toggle,'span','')
  put(more,audit)
  const explain=add(details,'div','sp-trace-proof')
  const label=add(explain,'span',''),product=add(explain,'span',''),sum=add(explain,'span',''),prob=add(explain,'span','')
  let snap,input,output,pinFeature,pinOutput
  function nodes(column,items,selected,select){
    while(column.childElementCount>items.length)column.lastChild.remove()
    items.forEach((item,i)=>{
      let button=column.children[i]
      if(!button){
        button=add(column,'button','sp-trace-node')
        button.type='button'
        add(button,'bdi','')
        add(button,'span','')
        button.onclick=()=>{select(i);paint()}
      }
      const name=nameOf(item)
      const value=column===right?percent(item.probability):num(item.value)
      put(button.firstChild,name)
      put(button.lastChild,value)
      button.title=name+' · '+value
      button.setAttribute('aria-label',button.title)
      button.setAttribute('aria-pressed',String(item===selected))
    })
  }
  function links(a,b){
    const m=a.length,n=b.length
    let peak=0
    for(const o of b)for(const [i,f] of a.entries())peak=Math.max(peak,Math.abs(f.value*o.weights[i]))
    while(svg.childElementCount>m*n)svg.lastChild.remove()
    for(const [j,o] of b.entries())for(const [i,f] of a.entries()){
      let path=svg.children[j*m+i]
      if(!path){
        path=document.createElementNS(svgNS,'path')
        path.setAttribute('vector-effect','non-scaling-stroke')
        svg.append(path)
      }
      const val=f.value*o.weights[i]
      const active=f===input&&o===output,related=f===input||o===output
      const y=(i+.5)*100/m,z=(j+.5)*100/n
      path.setAttribute('d','M0 '+y+' C42 '+y+' 58 '+z+' 100 '+z)
      path.setAttribute('class',val<0?'sp-trace-minus':val>0?'sp-trace-plus':'')
      path.setAttribute('opacity',active?'1':related?'.68':'.23')
      path.setAttribute('stroke-width',String((active?1.9:.7)+Math.sqrt(Math.abs(val)/(peak||1))*2.4))
    }
  }
  function paint(){
    const {features:a,outputs:b}=snap
    put(source,features+'  '+a.length+' / '+snap.count)
    put(target,'Softmax  '+b.length+' / '+snap.classes)
    nodes(left,a,input,i=>{input=snap.features[i];pinFeature=nameOf(input)})
    nodes(right,b,output,j=>{output=snap.outputs[j];pinOutput=output.index})
    links(a,b)
    const w=output.weights[a.indexOf(input)],impact=input.value*w
    put(formula,contribution+'  '+signed(impact))
    formula.className=impact<0?'sp-trace-minus':impact>0?'sp-trace-plus':''
    put(label,nameOf(input)+' → '+nameOf(output))
    put(product,features+' × '+weight+'    '+num(input.value)+' × '+num(w)+' ≈ '+num(impact))
    put(sum,'Logit    '+num(impact)+' + ('+num(output.logit-impact)+') ≈ '+num(output.logit)+'   ·   '+rest+' '+(snap.count-1))
    put(prob,'ln Σ exp(logit) ≈ '+num(snap.logNormalizer)+'\nSoftmax  exp('+num(output.logit)+' − '+num(snap.logNormalizer)+') ≈ '+percent(output.probability))
  }
  function update(next){
    if(snap===next)return
    if(snap?.mode!==next.mode||snap.private!==next.private)pinFeature=pinOutput=undefined
    snap=next
    empty.hidden=!!next.features.length
    body.hidden=!empty.hidden
    if(body.hidden)return
    input=next.features.find(f=>nameOf(f)===pinFeature)||next.features[0]
    output=next.outputs.find(o=>o.index===pinOutput)||next.outputs[0]
    paint()
  }
  return {lang,panel,update}
}

export function drawTrace(container,snapshot){
  let view=views.get(container)
  if(!snapshot){
    container.replaceChildren()
    views.delete(container)
    return
  }
  if(!view||view.lang!==locale()||view.panel.parentNode!==container){
    container.replaceChildren()
    view=create(container)
    views.set(container,view)
  }
  view.update(snapshot)
}
