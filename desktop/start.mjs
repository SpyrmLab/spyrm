// SPDX-License-Identifier: MIT
// Local desktop edition. No configuration is loaded from the current directory.
import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {createServer} from 'node:http'
import {homedir,tmpdir} from 'node:os'
import {isAbsolute,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {once} from 'node:events'
import {lockWorkspace} from '../workspace.mjs'
import {createLab} from '../server.mjs'
import {desktopWeights} from './weights.mjs'

export function profile(platform=process.platform,env=process.env,home=homedir()){
  if(platform==='darwin')return join(home,'Library','Application Support','Spyrm Desktop','Lab')
  if(platform==='win32')return join(isAbsolute(env.LOCALAPPDATA||'')?env.LOCALAPPDATA:join(home,'AppData','Local'),'Spyrm','Lab')
  return join(isAbsolute(env.XDG_DATA_HOME||'')?env.XDG_DATA_HOME:join(home,'.local','share'),'spyrm','lab')
}

const random=()=>randomBytes(32).toString('hex')
export function desktopGate(port){
  const host='127.0.0.1:'+port,origin='http://'+host
  const cookie='spyrm_'+port+'='+random()
  let ticket='/launch/'+random()
  const url=origin+ticket
  function authorize(req,res,path){
    const deny=()=>{res.writeHead(403,{'Content-Type':'text/plain; charset=utf-8'});res.end('Open the lab from Spyrm.');return false}
    if(req.headers.host!==host||req.headers['sec-fetch-site']==='cross-site')return deny()
    if(req.method==='GET'&&ticket&&path===ticket){
      ticket=null
      res.writeHead(303,{'Set-Cookie':cookie+'; HttpOnly; Path=/; SameSite=Strict','Location':process.env.SPYRM_LOCAL_TOOLS==='1'&&!process.argv.includes('--app')?'/studio.html#tools':'/'})
      res.end()
      return false
    }
    if(!req.headers.cookie?.split(/;\s*/).includes(cookie)||path.startsWith('/launch/'))return deny()
    if(req.method==='POST'&&req.headers.origin!==origin)return deny()
    return true
  }
  return {url,authorize}
}

export async function openLab(home,sourceFile){
  const server=createServer({maxHeaderSize:16384,headersTimeout:12000,requestTimeout:30000})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let unlock
  try{
    unlock=lockWorkspace(home)
    const {url,authorize}=desktopGate(server.address().port)
    const app=createLab(home,true,server,{authorize,sourceFile,weights:desktopWeights(home),rooms:false,directory:false})
    return {...app,url,unlock}
  }catch(error){
    server.close()
    unlock?.()
    throw error
  }
}
function openBrowser(url){
  const [command,args]=process.platform==='darwin'?['/usr/bin/open',[url]]:
    process.platform==='win32'?[join(process.env.SystemRoot||'C:\\Windows','explorer.exe'),[url]]:
    ['/usr/bin/xdg-open',[url]]
  const proc=spawn(command,args,{stdio:'ignore',windowsHide:true,shell:false})
  proc.on('error',()=>console.error('Open the link above in a local browser.'))
  proc.unref()
}

function serverClosed(server){server.once('close',()=>process.stdin.unref?.())}
export async function main(){
  process.umask(0o077)
  const native=process.argv.includes('--app'),test=process.argv.includes('--check')
  const temporary=test||native&&process.argv.includes('--temporary')
  const home=temporary?mkdtempSync(join(tmpdir(),'spyrm-smoke-')):profile()
  if(temporary)process.on('exit',()=>rmSync(home,{recursive:true,force:true}))
  mkdirSync(home,{recursive:true,mode:0o700})
  const archive=join(import.meta.dirname,'..','..','spyrm-source.zip')
  const app=await openLab(home,existsSync(archive)?archive:undefined)
  process.once('exit',app.unlock)
  let stopping=false
  const quit=()=>{if(!stopping){stopping=true;app.shutdown()}}
  for(const sig of ['SIGINT','SIGTERM','SIGHUP'])process.once(sig,quit)
  if(test){
    try{
      const redirect=await fetch(app.url,{redirect:'manual'})
      const cookie=redirect.headers.get('set-cookie')?.split(';')[0]
      const origin=new URL(app.url).origin
      if(redirect.status!==303||(await fetch(origin+'/api/state')).status!==403)throw Error('Desktop session check failed')
      const request=path=>fetch(origin+path,{headers:{cookie}})
      const status=await (await request('/api/state')).json()
      if(!status.datasets?.length||!(await request('/')).ok||!(await request('/release.json')).ok)throw Error('Could not load lab')
      const snapshot=await request('/api/desktop/weights')
      if(!snapshot.ok||(await snapshot.json()).saved.length||
          !(await (await request('/library')).text()).includes('data-desktop')||
          (await fetch(origin+'/api/desktop/weights')).status!==403)throw Error('Desktop shelf check failed')
      console.log('Spyrm desktop check passed')
    }finally{quit()}
  }else if(native){
    // stdout is a private pipe to the Mac controller. EOF shuts down the child.
    process.stdin.on('end',quit)
    serverClosed(app.server)
    process.stdin.resume()
    process.stdout.write(app.url+'\n')
  }else{
    console.log('Spyrm · private lab\nKeep this window open. Press Ctrl+C to stop.\nPrivate one-use link. Do not share it.\n'+app.url)
    if(!process.argv.includes('--no-open'))openBrowser(app.url)
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url))main().catch(err=>{
  console.error(err.message.includes('already in use')?'Spyrm is already open. Switch to the running lab.':'Spyrm could not start. Check storage and folder permissions.')
  process.exitCode=1
})
