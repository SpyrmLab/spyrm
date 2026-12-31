// SPDX-License-Identifier: MIT
// Private rehearsal only. Build and observe two local feeds without
// changing a lab, sharing a feed directory or opening a public listener.
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {build} from '../broadcast/build.mjs'
import {serve} from '../broadcast/serve.mjs'
import {publish} from '../broadcast/publish.mjs'
import {shareResearch} from '../broadcast/research.mjs'

export async function preview({port=4940,lab=4937,language=lab,signal,ready,downloadDir}={}){
  const local=p=>Number.isSafeInteger(p)&&p>=1024&&p<=65535
  if(!local(lab)||!local(language)||(port!==0&&!local(port))||port===lab||port===language)throw Error('Use local ports 1024–65535. Choose a separate visitor port.')
  signal?.throwIfAborted()
  const temp=mkdtempSync(join(tmpdir(),'spyrm-preview-'))
  const site=join(temp,'site'),feed=join(temp,'feed')
  const ctrl=new AbortController()
  const abort=()=>ctrl.abort()
  signal?.addEventListener('abort',abort,{once:true})
  let server
  const tasks=[]
  try{
    mkdirSync(feed,{mode:0o700})
    build(site)
    server=serve(site,feed,{downloadDir})
    server.listen(port,'127.0.0.1')
    await once(server,'listening')
    if(ctrl.signal.aborted)return
    if([lab,language].includes(server.address().port))throw Error('Choose a separate visitor port.')
    tasks.push(publish(feed,lab,ctrl.signal),shareResearch(feed,language,ctrl.signal))
    const closed=once(ctrl.signal,'abort')
    ready?.(server.address())
    await Promise.race([closed,...tasks])
  }finally{
    signal?.removeEventListener('abort',abort)
    abort()
    const stopped=server?.listening?once(server,'close'):null
    server?.stop()
    await Promise.allSettled([...tasks,stopped])
    rmSync(temp,{force:true,recursive:true})
  }
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const ctrl=new AbortController()
  for(const event of ['SIGTERM','SIGINT'])process.once(event,()=>ctrl.abort())
  const lab=Number(process.env.LAB_PORT||4937)
  try{
    await preview({lab,downloadDir:process.env.SPYRM_DOWNLOADS,language:Number(process.env.SPYRM_RESEARCH_PORT||lab),port:Number(process.env.PORT||4940),
      signal:ctrl.signal,ready:({port})=>{
        console.log('Local visitor preview at http://127.0.0.1:'+port+'/')
        console.log('The first model download may take a moment. Press Ctrl+C to close the preview.')
      }})
  }catch(error){
    console.error(error.code==='EADDRINUSE'?'Visitor port in use. Choose another PORT.':error.message)
    process.exitCode=1
  }
}
