// SPDX-License-Identifier: MIT
import {copyFileSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {dirname,join,resolve} from 'node:path'
import {identity,decorate,pages} from './identity.mjs'
import {assets,browserEngine,studioData} from './assets.mjs'
import {offline} from '../scripts/offline.mjs'
import {source,releaseInfo} from '../scripts/package.mjs'
const base=resolve(import.meta.dirname,'..')
export function build(output,repo='',config={}){
  const links=identity(config)
  if(repo&&!/^https:\/\/github\.com\/[a-z\d-]+\/[a-z\d_.-]+$/i.test(repo))throw Error('Expected the public GitHub repository URL')
  const zip=source()
  mkdirSync(dirname(output),{recursive:true,mode:0o755})
  mkdirSync(output,{mode:0o755})
  for(const name of assets){
    mkdirSync(dirname(join(output,name)),{recursive:true})
    const from=join(base,'public',name),to=join(output,name)
    if(Object.hasOwn(pages,name))writeFileSync(to,decorate(readFileSync(from,'utf8'),name,links))
    else copyFileSync(from,to)
  }
  for(const [name,path] of Object.entries(studioData))copyFileSync(join(base,path),join(output,name))
  mkdirSync(join(output,'engine'))
  for(const file of browserEngine)copyFileSync(join(base,file),join(output,file))
  copyFileSync(join(base,'engine/features.mjs'),join(output,'predictor.mjs'))
  const release=releaseInfo(zip,repo)
  if(links.origin)release.origin=links.origin
  if(links.x)release.x=links.x
  writeFileSync(join(output,'spyrm-offline.html'),offline())
  writeFileSync(join(output,'spyrm-source.zip'),zip)
  writeFileSync(join(output,'release.json'),JSON.stringify(release))
  return release
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(!process.argv[2])throw Error('Pass a new destination for the public site.')
  console.log(build(resolve(process.argv[2]),process.env.SPYRM_REPOSITORY,{origin:process.env.SPYRM_ORIGIN,x:process.env.SPYRM_X}))
}
