// SPDX-License-Identifier: MIT
// Inspect a finished visitor build from the matching source checkout.
// Read-only. Does not connect to a URL, modify a feed or run a model.
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {isDeepStrictEqual} from 'node:util'
import {offline} from './offline.mjs'
import {comparison} from '../public/library/study.mjs'
import {readCpuCheck,readGpuCheck} from '../public/cpu-check.mjs'
import {manifest} from './package.mjs'
import {crew,readStudy,studies as editions} from '../public/study.mjs'
import {verifyRecordings} from './samples.mjs'
import {assets,browserEngine,endpoints,studioData} from '../broadcast/assets.mjs'
import {identity,decorate,pages} from '../broadcast/identity.mjs'
import {checkWeights,modelKey} from '../broadcast/projection.mjs'
import {researchFrame} from '../broadcast/research.mjs'
import {checkExercise} from './reader-export.mjs'
import {portable} from '../engine/portable.mjs'
import {readCourseRetest} from '../public/retest-course.mjs'
import {readRetest,verifiedFiles,referenceHash} from '../public/retest.mjs'

const code=realpathSync(resolve(import.meta.dirname,'..'))
const digest=value=>createHash('sha256').update(value).digest('hex')
const need=(ok,message)=>{if(!ok)throw Error(message)}
const contents=(folder,name)=>{
  const path=join(folder,name)
  need(lstatSync(path).isFile()&&realpathSync(path)===path,'Expected a regular file at '+name)
  return readFileSync(path)
}
const json=(folder,name)=>JSON.parse(contents(folder,name))

export function verifyArchive(root,release){
  const archive=join(root,'spyrm-source.zip')
  const bytes=contents(root,'spyrm-source.zip')
  need(bytes.length===release.bytes&&digest(bytes)===release.sha256,'Source checksum mismatch.')
  need(release.files===manifest.length&&manifest.length===new Set(manifest).size,'Invalid manifest.')
  const entries=execFileSync('unzip',['-Z1',archive],{encoding:'utf8',env:{PATH:process.env.PATH}}).trimEnd().split('\n')
  need(isDeepStrictEqual(entries,manifest),'Source archive must contain exactly the listed paths in manifest order.')
  const unpacked=execFileSync('unzip',['-p',archive],{maxBuffer:64*1024*1024,env:{PATH:process.env.PATH}})
  let cursor=0
  for(const entry of manifest){
    const original=contents(code,entry)
    need(unpacked.subarray(cursor,cursor+original.length).equals(original),'Source changed after build at '+entry)
    cursor+=original.length
  }
  need(cursor===unpacked.length,'Unexpected extra data in source archive.')
}

export function inspectBuild(folder,{launch=false}={}){
  const root=realpathSync(folder)
  const release=json(root,'release.json')
  need(release.version===json(code,'package.json').version,'Site and source versions differ.')
  need(Object.keys(release).every(k=>['version','repository','files','bytes','sha256','origin','x'].includes(k)),
    'Unexpected fields in release metadata.')
  const links=identity(release)
  need((release.origin??'')===links.origin&&(release.x??'')===links.x,'Release identity is not normalized.')
  if(release.repository!=null)need(/^https:\/\/github\.com\/[a-z\d-]+\/[a-z\d_.-]+$/i.test(release.repository),'Invalid GitHub repository URL.')
  if(launch)need(links.origin&&links.x&&release.repository,'Configure SPYRM_ORIGIN, SPYRM_X and SPYRM_REPOSITORY before using --launch.')
  const allowed=new Set(endpoints.values())
  for(const entry of readdirSync(root,{recursive:true})){
    const info=lstatSync(join(root,entry))
    if(info.isDirectory())continue
    need(allowed.has(entry)&&info.isFile(),'Unexpected file in visitor directory at '+entry)
  }
  verifyArchive(root,release)
  need(contents(root,'spyrm-offline.html').equals(offline()),'The standalone trainer does not match this build.')
  for(const [name,file] of Object.entries(studioData))
    need(contents(root,name).equals(contents(code,file)),'Rebuild visitor file '+name)
  for(const asset of [...assets,...browserEngine,'predictor.mjs']){
    const original=contents(code,asset==='predictor.mjs'?'engine/features.mjs':assets.includes(asset)?'public/'+asset:asset)
    const expected=Object.hasOwn(pages,asset)?Buffer.from(decorate(original.toString(),asset,links)):original
    need(contents(root,asset).equals(expected),'Rebuild visitor file '+asset)
  }
  const reading=json(root,'model-study.json')
  const corpus=json(code,'docs/reader-cpu.json')
  need(reading.dataset===corpus.dataset&&reading.prompts===digest(JSON.stringify(corpus.records.map(r=>r.promptHash))),
    'Catalog results do not match the reading cohort.')
  const catalogModels=comparison(reading).length
  const shortAnswers=readCpuCheck(json(root,'cpu-check.json')).reduce((sum,item)=>sum+item.rows.length*2,0)
  const metalAnswers=readGpuCheck(json(root,'gpu-check.json')).reduce((sum,item)=>sum+item.rows.length*2,0)
  const transfer=new Map()
  let nativeAnswers=0,adapters=0
  const questions=new Set()
  for(const key of editions){
    const data=json(root,key+'-benchmark.json')
    const study=readStudy(data,key)
    if(key==='field'){
      const evidence=contents(root,'retest.json')
      verifiedFiles(digest(contents(root,'field-benchmark.json')),digest(evidence))
      readRetest(JSON.parse(evidence),study)
    }else if(key==='notebooks'||key==='languages'){
      const which=key+'-retest',evidence=contents(root,which+'.json')
      const original=digest(contents(root,key+'-benchmark.json'))
      need(original===referenceHash(key)&&digest(evidence)===referenceHash(which),'Mismatched '+key+' evidence.')
      readCourseRetest(key,JSON.parse(evidence),study,original)
    }
    if(key==='field'||key==='transfer')need(study.common?.length===2,'Missing shared-decoder results for '+key)
    for(const fit of data.training){
      const shared=fit.meta?.task==='math'
      if(key==='transfer'&&shared)transfer.set(fit.adapter,fit)
      if(key==='steps'&&shared){
        need(isDeepStrictEqual(transfer.get(fit.adapter),fit),'Follow-up control differs from Transfer.')
        transfer.delete(fit.adapter)
      }else adapters++
    }
    // Count native rows once, regardless of how many chart tabs reuse them.
    for(const row of key==='languages'||key==='notebooks'?data.runs:data.results){
      nativeAnswers+=row.cases.length
      for(const item of row.cases)questions.add(item.id)
    }
  }
  need(!transfer.size&&nativeAnswers===7960&&adapters===80&&questions.size===852,'Incomplete benchmark coverage.')
  const gallery=json(root,'samples.json')
  const recordings=gallery.rows
  const blindAnswers=checkExercise(json(root,'reading.json'),json(root,'members-benchmark.json'),gallery.exam)
  const agentAnswers=verifyRecordings(gallery)
  return {version:release.version,files:manifest.length,assets:allowed.size,studies:editions.length,agentAnswers,
    shortAnswers,metalAnswers,catalogModels,blindAnswers,samples:recordings.length,questions:questions.size,nativeAnswers,adapters,sha256:release.sha256,origin:links.origin||null,
    repository:release.repository,x:links.x||null}
}

export function inspectFeed(folder,{launch=false,now=Date.now()}={}){
  const root=realpathSync(folder)
  const live=json(root,'live.json')
  const current=Number.isSafeInteger(live.updated)&&live.updated<=now+5000&&now-live.updated<=44000&&
    !live.frame?.offline&&Object.keys(live.frame?.agents||{}).length===crew.length&&crew.every(name=>live.frame.agents[name]?.actor===name)
  const archive=json(root,'archive.json')
  need(Array.isArray(archive.cycles)&&Array.isArray(archive.reports),'Missing activity archive.')
  const gallery=json(root,'gallery.json')
  const known=new Set()
  let models=0
  for(const dataset of gallery.datasets){
    need(!known.has(dataset.id)&&Array.isArray(dataset.models),'Invalid dataset listing.')
    known.add(dataset.id)
    for(const item of dataset.models){
      need(modelKey(item.id),'Invalid model identifier.')
      const base='models/'+item.id
      const body=contents(root,base+'.json')
      need(digest(body)===item.id,'Published model checksum mismatch.')
      const model=JSON.parse(body),weights=checkWeights(model,dataset)
      need(isDeepStrictEqual(weights,model),'Unexpected model metadata.')
      need(contents(root,base+'.html').toString()===portable(weights,dataset.id,dataset.source),
        'The offline export does not match its weights for '+item.id)
      models++
    }
  }
  let research
  try{research=researchFrame(contents(root,'research.json'),now)}
  catch(e){if(e.code!=='ENOENT')throw e}
  const language=!!research?.frame&&!research.stale
  if(launch){
    need(current,'The six-agent classifier feed is unavailable or stale.')
    need(language,'The language lab feed is unavailable or stale.')
    need(live.frame.enabled===true&&!['paused','error'].includes(live.frame.phase),'Check the classifier schedule before launch.')
    need(research.frame.enabled===true&&!['paused','error'].includes(research.frame.phase),'Check the language lab schedule before launch.')
    need(models>0&&archive.cycles.length>0,'Missing public models or training records.')
    need(research.frame.history.length>0,'No recorded language experiments yet.')
  }
  return {classifiers:current?'connected':'offline',language:language?'connected':'offline',
    classifierSchedule:current?live.frame.enabled===true:null,languageSchedule:language?research.frame.enabled:null,
    latestLanguageCycle:research?.frame?.history[0]?.cycle??null,
    datasets:known.size,models,cycles:archive.cycles.length,generativeCycles:research?.frame?.history.length||0}
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2)
  const launch=args.includes('--launch'),[root,feed,...rest]=args.filter(a=>a!=='--launch')
  try{
    if(!root||rest.length||launch&&!feed||args.some(a=>a.startsWith('-')&&a!=='--launch'))
      throw Error('Use node scripts/preflight.mjs SITE_DIRECTORY [FEED_DIRECTORY] [--launch]')
    const site=inspectBuild(root,{launch})
    const status=feed?inspectFeed(feed,{launch}):undefined
    console.log(JSON.stringify({site,feed:status},null,2))
  }catch(error){
    console.error('Preflight failed. '+error.message)
    process.exitCode=1
  }
}
