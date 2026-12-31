// SPDX-License-Identifier: MIT
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync,readdirSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {portable} from './engine/portable.mjs'
import {labs} from './engine/council.mjs'
import {checkValidation} from './engine/training.mjs'

const bundled=id=>id==='travel'?{name:'CLINC150 · Larson et al. (2019) · eight intents',license:'CC BY 3.0',url:'https://github.com/clinc/oos-eval'}:
  {name:'Spyrm',license:'MIT',url:null}
const read=f=>JSON.parse(readFileSync(f,'utf8'))
function write(file,body){
  writeFileSync(file+'.tmp',body,{mode:0o600})
  renameSync(file+'.tmp',file)
}
// A separate allow-listed projection. Neither request parameters nor a run
// ID can point into Lab storage. No edits, prompts, paths, or test rows.
export class Gallery{
  constructor(dir){
    this.dir=join(dir,'gallery')
    mkdirSync(this.dir,{recursive:true,mode:0o700})
    this.index=join(this.dir,'index.json')
    this.datasets=existsSync(this.index)?read(this.index):[]
  }
  seed(lab){
    for(const info of lab.catalog()){
      if(!labs.includes(info.id)&&!info.source||this.datasets.some(d=>d.id===info.id))continue
      const data=lab.data(info.id)
      const entries=lab.runs.filter(r=>r.dataset===info.id&&r.config.autonomous&&r.status==='ready'&&!r.revision&&!r.edits.length)
        .slice(0,4).map((r,i)=>{
          const model=lab.model(r)
          return {model,cycle:r.autonomy.cycle,actor:r.autonomy.chosen==='previous'?'Echo':r.autonomy.chosen,
            champion:i===0,metric:checkValidation(data.val,model).metrics}
        })
      if(entries.length)this.publish(info,data,entries)
    }
  }
  publish(info,data,entries){
    if(!labs.includes(info.id)&&!info.source)throw Error('Only catalog sources may enter the playground.')
    const {id,name,description,labels}=info
    const source=info.source||bundled(id)
    const samples=labels.slice(0,6).map(label=>data.train.find(row=>row[1]===label)[0])
    const prior=this.datasets.find(d=>d.id===id)
    const models=[]
    for(const {model,cycle,actor,champion,metric} of entries){
      if(model.memory?.length)throw Error('Edited checkpoints are private.')
      const {format,mode,labels,vocab,scale,novelty,weights,cut}=model
      const body=JSON.stringify({format,mode,labels,vocab,scale,novelty,weights,cut,source})
      const key=createHash('sha256').update(body).digest('hex')
      if(models.some(m=>m.id===key))continue
      const file=join(this.dir,key+'.json')
      if(!existsSync(file))write(file,body)
      const {correct,total,accuracy}=metric
      const old=prior?.models.find(m=>m.id===key)
      models.push({id:key,mode,cut,cycle:old?.cycle??cycle,actor:old?.actor??actor,
        name:old?.name??(actor+' · '+mode+' · #'+cycle),champion,correct,total,accuracy,split:'validation'})
    }
    // Retain the preceding generation so a browser open during a switch
    // can finish downloading its comparison.
    for(const m of prior?.models||[]){
      if(models.length>=8)break
      if(!models.some(x=>x.id===m.id))models.push({...m,champion:false})
    }
    const current={id,name,description,labels,source,samples,sample:info.sample||samples[0],models}
    const next=[current,...this.datasets.filter(d=>d.id!==id)]
    write(this.index,JSON.stringify(next))
    this.datasets=next
    const keep=new Set(next.flatMap(d=>d.models.map(m=>m.id+'.json')))
    for(const file of readdirSync(this.dir))if(/^[0-9a-f]{64}\.json$/.test(file)&&!keep.has(file))unlinkSync(join(this.dir,file))
  }
  get(id,download){
    const item=this.datasets.find(d=>d.models.some(m=>m.id===id))
    if(!item||!(/^[a-f0-9]{64}$/.test(id)))throw Error('Model unavailable. Refresh the playground.')
    const raw=readFileSync(join(this.dir,id+'.json'))
    if(download==='app')return ['text/html','offline.html',portable(JSON.parse(raw),item.id,item.source)]
    if(download&&download!=='weights')throw Error('Unknown download.')
    return ['application/json',download?'weights.json':null,raw]
  }
}
