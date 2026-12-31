// SPDX-License-Identifier: MIT
// Shared by the browser job builder and the private Compute worker.
export const devices=Object.freeze(['torch-cuda','torch-rocm','torch-xpu','torch-mps','mlx-gpu','torch-cpu','mlx-cpu'])
export const maxJob=1024**2
export function ensure(ok,message='Invalid Compute response.'){
  if(!ok)throw Error(message)
}
export function exact(obj,keys){
  return obj&&typeof obj==='object'&&!Array.isArray(obj)&&
    Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))
}
export function validateWorkers(inventory){
  ensure(Array.isArray(inventory)&&inventory.length>=1&&inventory.length<=8,'Choose 1–8 trusted workers.')
  const hosts=new Set()
  inventory.forEach(w=>{
    ensure(exact(w,['host','model','device'])&&typeof w.host==='string'&&/^[A-Za-z][A-Za-z0-9-]{0,62}$/.test(w.host)
      &&!hosts.has(w.host.toLowerCase())&&['smollm','qwen'].includes(w.model)&&devices.includes(w.device),'Invalid or duplicate worker.')
    hosts.add(w.host.toLowerCase())
  })
  return inventory
}
export function normalize(data){
  ensure(exact(data,['schema','model','device','epochs','train','validation'])&&
    data.schema==='spyrm-compute-v1','Expected one spyrm-compute-v1 job.')
  const {schema,model,device,epochs}=data
  ensure(['smollm','qwen'].includes(model)&&devices.includes(device),'Invalid model or device.')
  ensure(Number.isInteger(epochs)&&epochs>=1&&epochs<=8,'Choose 1–8 epochs.')
  ensure(Array.isArray(data.train)&&data.train.length>=8&&data.train.length<=128&&
    Array.isArray(data.validation)&&data.validation.length>=2&&data.validation.length<=32,
    'Use 8–128 training and 2–32 validation examples.')
  const seen=new Set()
  const valid=v=>typeof v==='string'&&v.trim().length>0&&v.length<=4096
  function row(pair){
    ensure(exact(pair,['prompt','completion']),'Expected a prompt and completion.')
    const {prompt,completion}=pair
    ensure(valid(prompt)&&valid(completion),'Use 1–4096 characters per field.')
    // Studio wraps Qwen instructions with a system and assistant turn.
    if(model==='qwen')ensure(prompt.trim().length+108<=4096,'Leave room for the Qwen chat template.')
    const key=prompt.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim()
    ensure(!seen.has(key),'Keep prompts distinct across both sets.')
    seen.add(key)
    for(const text of [prompt,completion])
      ensure(!/[\0\uD800-\uDFFF]|<\||\|>/u.test(text),'Invalid Unicode or reserved token delimiter.')
    return {prompt,completion}
  }
  const job={schema,model,device,epochs,train:Array.from(data.train,row),validation:Array.from(data.validation,row)}
  // The browser saves indented JSON with a trailing newline.
  ensure(new TextEncoder().encode(JSON.stringify(job,null,2)+'\n').length<=maxJob,'Job exceeds 1 MiB.')
  return job
}
