import {spawn} from 'node:child_process'
import {existsSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {createInterface} from 'node:readline'

const runtime=join(import.meta.dirname,'runtime')
const venv=join(runtime,process.platform==='win32'?'venv/Scripts/python.exe':'venv/bin/python')
const python=process.env.SPYRM_PYTHON||(existsSync(venv)?venv:process.platform==='win32'?'python':'python3')
export const torchFirst=process.env.SPYRM_ENGINE==='torch'||process.platform==='win32'&&process.env.SPYRM_ENGINE!=='mlx'
const base=process.env.SPYRM_BASE??(existsSync(venv)||torchFirst?join(runtime,'smollm'):'')
export const hasBase=!!base&&existsSync(join(base,'model.safetensors'))
export const qwen=process.env.SPYRM_WORLD_BASE??join(runtime,'qwen2.5')
export const hasQwen=!!qwen&&existsSync(join(qwen,'model.safetensors'))
const teacher=process.env.SPYRM_TEACHER??join(runtime,'qwen3.5.gguf')
export {python,base,teacher}
export const capabilities={
  lora:hasBase&&!torchFirst,
  teacher:!!teacher && existsSync(teacher)
}

// The browser cannot supply commands, filenames, network addresses or model paths.
export function adapter(action,dir,payload,notify,signal) {
  if(!capabilities.lora)throw Error('Configure the MLX runtime first. See the local guide.')
  return new Promise((ok,no)=>{
    const child=spawn(python,[resolve(import.meta.dirname,'scripts/adapter.py'),action,base,dir],{signal,timeout:900000,env:{...process.env,HF_HUB_OFFLINE:'1',PYTHONDONTWRITEBYTECODE:'1'}})
    let result,errors=''
    child.on('error',no)
    child.stdin.on('error',()=>{})
    child.stderr.on('data',chunk=>errors=(errors+chunk).slice(-1200))
    createInterface({input:child.stdout}).on('line',line=>{
      let item
      try{item=JSON.parse(line)}catch{return}
      if(item.kind==='done')result=item
      else notify?.(item)
    })
    child.on('close',code=>{
      if(code===0&&result)return ok(result)
      console.warn('MLX',errors.slice(-440))
      no(Error('MLX could not finish. Check the local model, Python installation and memory.'))
    })
    child.stdin.end(JSON.stringify(payload))
  })
}
export async function coach(messages,signal,limit=300){
  if(!capabilities.teacher) {
    if(!capabilities.lora)throw Error('Connect a local model in the setup guide.')
    return (await adapter('chat','.',{messages},null,signal)).answer
  }
  const clean=s=>s.replaceAll('<|','‹|').replaceAll('|>','|›')
  const prompt=messages.map(m=>'<|im_start|>'+m.role+'\n'+clean(m.content)+'<|im_end|>\n').join('')+'<|im_start|>assistant\n<think>\n\n</think>\n\n'
  const scratch=mkdtempSync(join(tmpdir(),'spyrm-'))
  const f=join(scratch,'input')
  try {
    writeFileSync(f,prompt,{mode:0o600})
    return await new Promise((ok,no)=>{
      const child=spawn('llama-completion',['--offline','-m',teacher,'-c','4096','-ngl','40','-t','2','-tb','2','--no-warmup','--temp','0.18','--seed','42','--no-display-prompt','--no-conversation','--simple-io','-f',f,'-n',String(limit)],{signal,timeout:100000,stdio:['ignore','pipe','ignore']})
      let answer=''
      child.stdout.setEncoding('utf8')
      child.stdout.on('data',v=>answer+=v)
      child.on('error',()=>no(Error('Check the local llama.cpp installation.')))
      child.on('close',code=>{
        const text=answer.replace(/<think>[\s\S]*?<\/think>/g,'').split('<|im_end|>')[0].replace(/\[end of text\]\s*$/i,'').trim()
        if(code!==0||!text)no(Error('Local teacher did not return text.'))
        else ok(text)
      })
    })
  } finally {rmSync(scratch,{recursive:true,force:true})}
}
