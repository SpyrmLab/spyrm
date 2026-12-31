// SPDX-License-Identifier: MIT
// Independent, unassisted Studio run. Do not combine these with matched training scores.
import {createHash} from 'node:crypto'
import {createReadStream,existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {Composer,draftRequest,writingStyle} from '../compose.mjs'
import {validateRules,arithmetic} from '../engine/draft.mjs'
import {teacher} from '../local.mjs'

const read=file=>JSON.parse(readFileSync(file,'utf8'))
const hash=text=>createHash('sha256').update(text).digest('hex')
const runner=hash(readFileSync(new URL('../compose.mjs',import.meta.url)))
async function run(work,folder,{extended,short}){
  const checksum=createHash('sha256')
  for await(const bytes of createReadStream(teacher))checksum.update(bytes)
  const model=checksum.digest('hex')
  const {teach}=new Composer({gen:{}})
  const controller=new AbortController()
  const stop=()=>controller.abort()
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
  mkdirSync(work,{mode:0o700,recursive:true})
  const dir=mkdtempSync(join(tmpdir(),'spyrm-check-'))
  const file=join(dir,'input')
  try{
    for(const task of ['math','external','brief','writing','dialogue']){
      const pack=join(folder,extended?'transfer.json':task==='dialogue'?'dialogue-tests.json':'lessons.json')
      const data=read(pack)
      const rows=extended?data.test[task]:task==='external'?data.external:data.lessons[task].test
      const kind=task==='external'?'brief':task
      const limit=short?384:kind==='brief'?512:1024
      const meta={format:1,task,kind,runner,model,lessons:hash(readFileSync(pack)),limit,seed:42}
      const path=join(work,task+'.json')
      const result=existsSync(path)?read(path):{meta,rows:[]}
      if(JSON.stringify(result.meta)!==JSON.stringify(meta)||result.rows.length>rows.length)
        throw Error('Studio or data changed. Choose another work directory.')
      for(const [i,row] of rows.entries()){
        const prompt=task==='external'?row.prompt:row.question
        const style=writingStyle(kind,prompt)
        const request=draftRequest(kind,prompt,validateRules())
        const input=hash(request)
        if(result.rows[i]){
          const old=result.rows[i]
          if(old.input!==input||old.output!==hash(old.text)||old.key!==row.key)throw Error('Incorrect Studio cache.')
          continue
        }
        const usage={}
        const start=Date.now()
        const text=await teach(style,request,file,meta.limit,controller,()=>{},'',usage)
        if(!text.trim())throw Error('Empty Studio output.')
        const checked=kind==='math'?arithmetic(text):[]
        result.rows.push({key:row.key,text,input,output:hash(text),usage,elapsed:Date.now()-start,
          equations:checked.length,incorrect:checked.filter(v=>!v.ok).length})
        writeFileSync(path+'.tmp',JSON.stringify(result,null,2)+'\n',{mode:0o600})
        renameSync(path+'.tmp',path)
        if((i+1)%8===0)console.log(task,i+1,'/',rows.length)
      }
    }
  }finally{
    process.off('SIGINT',stop)
    process.off('SIGTERM',stop)
    rmSync(dir,{force:true,recursive:true})
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [work,folder,...flags]=process.argv.slice(2)
  if(!work||!folder||flags.some(k=>!['--extended','--short'].includes(k)))
    throw Error('Use PRIVATE_WORK_DIRECTORY BENCHMARK_DATA_DIRECTORY [--extended] [--short].')
  await run(resolve(work),resolve(folder),{extended:flags.includes('--extended'),short:flags.includes('--short')})
}
