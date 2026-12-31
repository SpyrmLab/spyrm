import {t as title} from './i18n.mjs'
const $=id=>document.getElementById(id)
const media=matchMedia('(prefers-reduced-motion: reduce)')
export function motion(){
  document.body.classList.toggle('calm',media.matches||globalThis.spyrmPrefs?.read('calm')==='1')
}
media.addEventListener('change',motion)
motion()
const day={Words:'#2554df',Pieces:'#028f86',Mixed:'#9555c6',LoRA:'#c24f0d'}
const night={Words:'#70dfff',Pieces:'#b4fa3b',Mixed:'#cc9fff',LoRA:'#f5b48e'}
export const palette={}
function colors(){Object.assign(palette,document.documentElement.dataset.theme==='dark'?night:day)}
document.addEventListener('palettechange',colors)
colors()
export function plot(steps,metric,epochs){
  const parent=$('graph'),box=parent.getBoundingClientRect()
  if(!box.width)return
  const width=box.width,height=box.height
  const modes=[...new Set(steps.map(p=>p.mode))]
  const top=8,bottom=height-23,left=37,right=width-11
  let min=0,max=1
  const loss=metric==='loss'
  const values=steps.map(p=>p[metric])
  if(loss&&values.length){max=Math.max(.1,Math.ceil(Math.max(...values)*10)/10);min=Math.max(0,Math.floor(Math.min(...values)*10-1)/10)}
  const x=i=>left+(i-1)*(right-left)/Math.max(1,epochs-1)
  const y=v=>bottom-(bottom-top)*(v-min)/(max-min)
  let html='<svg role="img" aria-label="'+title(loss?'Loss':'Validation accuracy')+' · '+title('Epoch')+'" viewBox="0 0 '+width+' '+height+'">'
  for(let i=0;i<=3;i++){
    const f=i/3,t=bottom-f*(bottom-top),v=min+f*(max-min)
    html+='<path d="M'+left+' '+t+'H'+right+'" stroke="#d0dce5" stroke-dasharray="3 4"/><text y="'+(t+3)+'" x="0">'+(loss?v.toFixed(2):Math.round(v*100)+'%')+'</text>'
  }
  for(let i=1;i<=epochs;i++)if(i===1||i===epochs||(epochs<=9||i%Math.ceil(epochs/5)===0&&epochs-i>epochs/10))
    html+='<text text-anchor="middle" x="'+x(i)+'" y="'+(height-2)+'">'+i+'</text>'
  for(const mode of modes){
    const series=steps.filter(p=>p.mode===mode)
    if(series.length<2)continue
    const color=palette[mode],id='wash-'+mode
    const p=series.map(e=>x(e.epoch)+' '+y(e[metric])).join(' L')
    html+='<defs><linearGradient id="'+id+'" x1="0" y1="0" x2="0" y2="1"><stop stop-color="'+color+'" stop-opacity=".093"/><stop offset="1" stop-color="'+color+'" stop-opacity=".002"/></linearGradient></defs>'
    html+='<path d="M'+left+' '+bottom+' L'+p+' L'+x(series.at(-1).epoch)+' '+bottom+'Z" fill="url(#'+id+')"/>'
  }
  modes.forEach(mode=>{
    const color=palette[mode],series=steps.filter(p=>p.mode===mode)
    const path=series.map(p=>[x(p.epoch),y(p[metric])].join(' ')).join(' L')
    html+='<path d="M'+path+'" stroke="'+color+'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
    const end=series.at(-1)
    html+='<circle cx="'+x(end.epoch)+'" cy="'+y(end[metric])+'" r="6.3" fill="'+color+'" opacity=".14"/>'
    for(const p of series)html+='<circle fill="'+color+'" cx="'+x(p.epoch)+'" cy="'+y(p[metric])+'" r="'+(p===series.at(-1)?3:1.45)+'"/>'
  })
  html+='<path id="guide-line" d="M0 '+top+'V'+bottom+'" stroke="#42658d" stroke-dasharray="3 3" opacity="0"/>'
  parent.innerHTML=html+'</svg><div id="plot-tip" hidden></div>'
  const tip=$('plot-tip')
  parent.onpointermove=e=>{
    const i=Math.max(1,Math.min(epochs,1+Math.round((e.clientX-parent.getBoundingClientRect().left-left)/(right-left)*(epochs-1))))
    $('guide-line').setAttribute('opacity','1')
    $('guide-line').setAttribute('transform','translate('+x(i)+' 0)')
    tip.textContent=title('Epoch')+' '+i+steps.filter(p=>p.epoch===i).map(p=> '  ·  '+title(p.mode)+' '+(loss?p.loss.toFixed(3):Math.round(p.accuracy*100)+'%')).join('')
    tip.hidden=false
  }
  parent.onpointerleave=()=>{tip.hidden=true;$('guide-line').setAttribute('opacity','0')}
  $('legend').innerHTML=modes.map(m=>'<span><i style="background:'+palette[m]+'"></i>'+title(m)+'</span>').join('')
}
