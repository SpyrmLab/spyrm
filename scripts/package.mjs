// This explicit list keeps personal data and installed models out of source releases.
import {chmodSync,copyFileSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,
  rmSync,utimesSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {dirname, join, resolve} from 'node:path'
import {execFile,execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {verifyRecordings} from './samples.mjs'
import {checkExercise} from './reader-export.mjs'

const root=realpathSync(resolve(import.meta.dirname,'..'))
export const manifest=[
  'integrations/mcp.mjs','integrations/repair.mjs','integrations/repair-cli.mjs','integrations/editor.mjs','integrations/studio.mjs',
  'integrations/media.mjs','integrations/Inspect.swift','docs/tools.md','tests/tools.test.mjs','tests/distributed.test.mjs',
  'compute/pool.mjs','compute/shards.mjs','compute/workers.json','public/arena-tools.mjs','public/desktop-builds.mjs',
  'public/install-worker.mjs','public/market-compare.mjs',
  'public/places.json','scripts/places-train.mjs','datasets/places.mjs','datasets/places-test.mjs','tests/places-model.test.mjs','docs/places-model.md',
  'engine/guided.mjs','scripts/guided-study.mjs','tests/guided.test.mjs','docs/guided.md','docs/guided.json',
  'datasets/transfer-030.json','scripts/transfer.py','docs/transfer-030.md','tests/test_fresh_030.py',
  'scripts/label_check.py','docs/label-results.json',
  'tests/test_cpu_followup.py','docs/cpu-followup.json','docs/cpu-followup.md',
  'tests/test_structured.py','tests/test_transfer.py','docs/transfer-results.md','docs/transfer-results.json',
  'public/training-results.json','public/results.html','public/results.css','public/results.mjs',
  'scripts/three_way.py','tests/test_three_way.py','docs/three-way.json','docs/three-way.md',
  'tests/test_all_projections.py','docs/all-projections.md','docs/all-projections.json','scripts/all_projections.py',
  'scripts/compute-inbox.mjs','scripts/studio-site.mjs','engine/arena.mjs','public/studio.html','public/arena.css','public/arena.mjs',
  'public/arena-chat.mjs','public/arena-compute.mjs','public/arena-pool.mjs','public/arena-worker.mjs',
  'docs/studio.md','tests/arena.test.mjs',
  'public/market.html','public/market.css','public/market.mjs','public/market.json','public/market-core.mjs',
  'market/cli.mjs','market/curated.mjs','market/server.mjs','tests/market.test.mjs','docs/market.md',
  'compute/cli.mjs','compute/jobs.mjs','compute/example.json','public/compute-job.mjs','docs/compute.md','tests/compute.test.mjs',
  'docs/langrad-search.md','docs/langrad-search.json','docs/langrad-travel.json',
  'scripts/langrad-search.mjs','scripts/langrad-search.py','scripts/langrad-travel.py',
  'scripts/desktop-smoke.mjs','docs/media/architecture.svg','docs/media/evaluation.svg',
  'CITATION.cff','scripts/notices.mjs','tests/notices.test.mjs',
  '.gitattributes','examples/README.md','examples/decision.mjs','examples/ferry.pdf','tests/decision-example.test.mjs',
  'docs/README.md','docs/media/spyrm.png','docs/media/trainer.svg','docs/media/desktop.svg',
  'docs/media/run.svg','docs/media/trial.svg','docs/media/ferry.png',
  'scripts/fast_mlx.py','scripts/verify_mlx.py','scripts/span_reader.py','scripts/span-models.json','scripts/setup-span.py',
  'public/previous-check.json','scripts/training_delta.py','public/gpu-check.json','scripts/gpu_check.py','docs/accelerators.md','docs/library.md','docs/library.png','docs/compare.png',
  'scripts/document_check.mjs','scripts/document_check.py','scripts/calibrate_reader.py','scripts/document_delta.py',
  'tests/test_document_check.py',
  'docs/training-speed.md','docs/document-check.md','docs/document-check.json','docs/document-27.json','docs/retrieval-28.json','docs/reader-calibration.json',
  'scripts/reader_cpu.mjs','scripts/reader_cpu.py','docs/reader-cpu.json','docs/reader-instructor.json',
  'scripts/reader_lesson.py','scripts/reader_lesson.mjs','scripts/retrieve_check.py','scripts/retrieve_check.mjs','scripts/retrieve_chat.mjs','docs/retrieval.md','docs/retrieval.json','docs/reader-lesson.md','docs/reader-lesson.json',
  'adapter-zip.mjs','tests/adapters.test.mjs','tests/test_accelerators.py',
  'public/library/adapter-worker.mjs','public/library/adapter.mjs','public/library/archive.mjs','public/library/card-worker.mjs',
  'public/library/card.mjs','public/library/chat.mjs','public/library/compare.mjs','public/library/evidence.mjs','public/library/extract-worker.mjs',
  'public/library/extract.mjs','public/library/interface.mjs','public/library/meeting.mjs','public/library/models.mjs',
  'public/library/tables.mjs','public/library/revisions.mjs','tests/tables.test.mjs','public/library/parts.mjs','public/library/reply.mjs','public/library/rooms-view.mjs','public/library/search-worker.mjs','public/library/words.mjs','public/library/work.mjs',
  'public/library.css','tests/library.test.mjs','tests/reading-report.test.mjs','tests/sharing.test.mjs','broadcast/rooms.mjs',
  'chat-worker.mjs','tests/chat-worker.test.mjs','library.mjs','accelerators.mjs','scripts/torch_lora.py','scripts/torch-requirements.txt','scripts/setup-torch.py','scripts/library-assets.json',
  'public/library/catalog.mjs','public/library/download-worker.mjs','public/library/study.mjs','public/model-study.json',
  'broadcast/library-policy.mjs','public/vendor/pdf.mjs','public/vendor/pdfworker.mjs','public/vendor/hash.mjs','public/vendor/xml.mjs','public/vendor/wllama.mjs','public/vendor/wllama.wasm','public/library.html','public/library/model-worker.mjs',
  'public/vendor/PDFJS-LICENSE.txt','public/vendor/LLAMA-LICENSE.txt','public/vendor/WLLAMA-LICENSE.txt','public/vendor/NOBLE-LICENSE.txt','public/vendor/SAXES-LICENSE.txt','public/vendor/XMLCHARS-LICENSE.txt',
  'docs/short-answers.md','public/cpu-check.json','public/cpu-check.mjs','scripts/cpu_check.py','tests/cpu-check.test.mjs',
  'tests/downloads.test.mjs',
  'scripts/verify-desktop.py',
  'scripts/runtime-cache.py','scripts/release-check.mjs',
  '.github/workflows/desktop.yml','.github/ISSUE_TEMPLATE/config.yml','.github/ISSUE_TEMPLATE/bug.yml','.github/ISSUE_TEMPLATE/model.yml','.github/ISSUE_TEMPLATE/feature.yml','.github/pull_request_template.md',
  'THIRD_PARTY.md','docs/releases.md',
  'docs/start/es.md','docs/start/fr.md','docs/start/de.md','docs/start/pt-BR.md','docs/start/ja.md','docs/start/ko.md','docs/start/zh-CN.md','docs/start/id.md',
  'CHANGELOG.md','SUPPORT.md','CODE_OF_CONDUCT.md',
  'desktop/icon-32.png','desktop/icon-512.png','docs/tour.md',
  'broadcast/downloads.mjs',
  'scripts/desktop.py','scripts/offline.mjs','desktop/start.mjs','desktop/weights.mjs','tests/desktop-weights.test.mjs','desktop/runtime.json','desktop/Spyrm','desktop/Spyrm.cmd','desktop/Mac.swift','docs/desktop.md','public/teach-save.mjs',
  'pass/package.json','pass/package-lock.json','pass/queue.mjs','pass/runner.mjs','pass/service.mjs','pass/trial.mjs',
  'pass/wallet.mjs','pass/sample.mjs','pass/wallet.test.mjs','docs/lab-pass.md',
  'public/pass.html','public/pass.css','public/pass.mjs','public/lang/pass.mjs','public/pass-sample.json',
  'public/pass-message.mjs','public/pass-wallet.mjs','tests/pass-queue.test.mjs','tests/pass-trial.test.mjs','tests/pass-release.test.mjs',
  'workspace.mjs','tests/startup.test.mjs',
  'scripts/snapshot.mjs','tests/snapshot.test.mjs',
  'public/rule-feedback.mjs','tests/rule-feedback.test.mjs',
  'public/languages-retest.json','public/notebooks-retest.json','public/retest-course.mjs',
  'scripts/release_language.py','tests/test_release_language.py','tests/retest-course.test.mjs',
  'public/retest.json','public/retest.mjs','public/retest-view.mjs','docs/retest.md','tests/retest.test.mjs',
  'scripts/release_native.py','scripts/release_scores.py','tests/test_release_native.py',
  'scripts/release_lengths.py','tests/test_release_lengths.py',
  'docs/field-copy.md','docs/writing-course.md','scripts/writing_study.py','scripts/writing_branch.py','tests/test_writing_branch.py',
  'scripts/reading_room.py','scripts/reader_cards.json','scripts/reader-export.mjs','scripts/room-instructor.mjs','scripts/room-agents.mjs','tests/reading-room.test.mjs','docs/reading-room.md',
  'public/read.html','public/read.mjs','public/read.css','public/reader-data.mjs','public/reading.json','public/lang/reader.mjs',
  'scripts/visitors.mjs','scripts/visitor-models.mjs','scripts/doctor.mjs','scripts/compare.mjs','scripts/results.mjs','tests/results.test.mjs','docs/results.md','tests/compare.test.mjs','scripts/preflight.mjs','scripts/preview.mjs','broadcast/identity.mjs','scripts/share.html','scripts/echo-poster.html','public/art/echo-start.webp','public/art/share.png',
  'scripts/prose-evidence.mjs','scripts/corpus.py','scripts/workshop.py','scripts/studio-passages.mjs','scripts/confirm_reading.py','scripts/evidence_data.py','scripts/evidence_model.py','engine/source-check.mjs','scripts/crew_exam.py','scripts/reading-evidence.mjs','scripts/confirm-support.mjs','scripts/browser-check.mjs','scripts/edge-check.mjs','tests/edge-check.test.mjs','scripts/quote.py','scripts/structure.py','scripts/object_study.py','scripts/object_transfer.py','scripts/object-prompts.mjs','scripts/small-reading.mjs','engine/quote.mjs','engine/support.mjs','scripts/passage-examples.mjs','scripts/passage_benchmark.py',
  'tests/benchmark-page.test.mjs','tests/output-language.test.mjs','engine/reading.mjs','engine/output-language.mjs','scripts/member_benchmark.py','scripts/member-examples.mjs','scripts/bridge_data.py','scripts/member_data.py','public/samples.json','scripts/samples.mjs','engine/second-read.mjs',
  'engine/brief-planner.mjs','tests/brief-planner.test.mjs','engine/format-checks.mjs','engine/calculation.mjs',
  'scripts/brief-continue.mjs','scripts/restart.mjs','scripts/length_scores.py','scripts/brief-study.mjs','scripts/brief_exam.py','tests/format-checks.test.mjs',
  'broadcast/research.mjs','engine/field-lessons.mjs','engine/list-check.mjs','engine/members.mjs','engine/lesson-time.mjs','member-training.mjs','engine/line-edit.mjs','engine/draft.mjs','engine/shorten.mjs','field-training.mjs','compose.mjs',
  'paired.mjs','scripts/pair.mjs','public/compare.html','public/pair-view.mjs','public/pair-events.mjs','public/pair-check.mjs','public/lang/pair.mjs','public/pair.css','tests/paired.test.mjs','tests/pair-events.test.mjs','docs/pairs.md',
  'public/compose.html','public/compose.mjs','public/promises.mjs','public/repetition.mjs','public/check-selection.mjs','public/draft-view.mjs','public/draft-diff.mjs','public/draft-turn.mjs','public/compose.css','public/independent.mjs','public/locale-shell.mjs',
  'public/research.html','public/research.mjs','public/research.css','public/field-benchmark.json','public/transfer-benchmark.json','public/lists-benchmark.json','public/members-benchmark.json','public/passages-benchmark.json','public/steps-benchmark.json','public/languages-benchmark.json','public/notebooks-benchmark.json','public/study.mjs','public/sample-check.mjs',
  'public/lang/source.mjs','public/lang/draft.mjs','public/lang/lessons.mjs','public/lang/research.mjs',
  'scripts/setup-world.py','scripts/notebook_data.py','scripts/world_data.py','scripts/dialogue_data.py','scripts/list_data.py','scripts/list-scores.mjs',
  'scripts/prose_check.py','scripts/field_library.py','scripts/field_predict.py','scripts/field_benchmark.py','scripts/steps_study.py','scripts/step_data.py',
  'scripts/language_study.py','scripts/language_data.py','scripts/language_branch.py','scripts/language_decode.py','scripts/field_scores.py',
  'public/notation.mjs','tests/notation.test.mjs',
  'docs/editor-language.md','datasets/AYA-LICENSE.txt','scripts/language_examples.py','scripts/train-language.mjs','scripts/test-language.mjs',
  'public/text-language.mjs','public/language-profile.mjs','tests/text-language.test.mjs','tests/test_language_examples.py',
  'public/edit-session.mjs','public/edit-check.mjs','public/edit-view.mjs',
  'tests/test_field_scores.py','tests/compose.test.mjs','tests/draft-diff.test.mjs','tests/edit-session.test.mjs','tests/field-lessons.test.mjs','tests/members.test.mjs','tests/research-feed.test.mjs',
  'auto-generation.mjs','engine/curriculum.mjs','scripts/challenge.py','tests/auto-generation.test.mjs','docs/challenge.md','docs/challenge.json',
  'scripts/agent-check.mjs','generative.mjs','scripts/generate.py','scripts/benchmark.py','docs/generative.md','docs/benchmark.md','docs/benchmark.json','docs/agent-check.json',
  'public/generate.html','public/generate.mjs','public/generate.css','tests/generative.test.mjs','tests/generation-api.test.mjs',
  'engine/gpu-teach.mjs','engine/teach.mjs','engine/examples.mjs','public/teach-worker.mjs','tests/teach.test.mjs',
  'public/teach.html','public/teach.css','public/teach.mjs',
  'public/weekly.mjs','docs/roadmap.md',
  'public/play-guide.mjs','public/play-labels.mjs','public/places-check.mjs','scripts/visitor-check.mjs','scripts/places-check.mjs','docs/places-check.md','tests/places-check.test.mjs','tests/locale-insights.test.mjs',
  'public/field-test.mjs','public/field-pack.mjs','scripts/field-test.mjs','tests/field.test.mjs','docs/field-tests.md','docs/field-lab.md','docs/field-benchmark.md','docs/language-study.md','docs/math-course.md','docs/instructor.md',
  'broadcast/assets.mjs','broadcast/build.mjs','broadcast/projection.mjs','broadcast/publish.mjs','broadcast/serve.mjs',
  'public/agents-view.mjs','public/live.html','public/watch.css','public/watch.mjs',
  'public/source.html','public/source.css','public/source.mjs','tests/broadcast.test.mjs','docs/public-site.md',
  'journal.mjs','field.mjs','gallery.mjs','discovery.mjs','intake.mjs','scripts/playground.mjs',
  'public/agents-observe.mjs','public/agents-words.mjs','public/playground.html','public/playground.mjs',
  'public/playground.css','public/play-text.mjs','public/lang/catalog.mjs','public/play-echo.mjs',
  'public/current-path.mjs','public/shoal.mjs','public/shoal-render.mjs','tests/current-path.test.mjs','tests/shoal-render.test.mjs','public/echo-render.mjs','public/play-models.mjs',
  'tests/observatory.test.mjs','tests/discovery.test.mjs','tests/playground.test.mjs','tests/integration.test.mjs',
  'docs/discovery.md','docs/operations.md',
  '.github/workflows/checks.yml','.gitignore','LICENSE','README.md','CONTRIBUTING.md','SECURITY.md',
  'package.json','server.mjs','worker.mjs','lab.mjs','local.mjs','cli.mjs',
  'agent.mjs','decision.mjs','autonomy.mjs','engine/council.mjs','engine/research.mjs',
  'public/agents.css','public/agents.mjs','public/lang/agents.mjs',
  'tests/research.test.mjs','tests/council.test.mjs','tests/autonomy.test.mjs','docs/agents.md',
  'team.mjs','specialist.mjs','engine/experiment.mjs','engine/trace.mjs','public/trace.mjs','public/trace.css',
  'public/team.mjs','public/team.css','public/lang/team.mjs','tests/trace.test.mjs','tests/team.test.mjs','tests/verify.test.mjs','scripts/verify.mjs',
  'engine/LICENSE','engine/data.mjs','engine/features.mjs','engine/index.mjs','engine/portable.mjs','engine/training.mjs',
  'datasets/CLINC-LICENSE.txt','datasets/tools.json','datasets/inbox.json','datasets/travel.json',
  'public/vendor/three-core.js','public/vendor/three.js','public/vendor/THREE-LICENSE.txt',
  'public/lang/es.mjs','public/lang/fr.mjs','public/lang/de.mjs','public/lang/pt.mjs','public/lang/ko.mjs',
  'public/lang/live.mjs','public/live.mjs','public/current.css','public/studio.css','public/opening.css','public/sections.mjs',
  'public/lang/id.mjs','public/lang/ja.mjs','public/lang/zh.mjs','public/i18n.mjs','public/appearance.js','public/art/spyrm-ink.svg','public/art/depth.svg',
  'public/relay.mjs','public/school.mjs','public/school-view.mjs','public/pond-life.mjs','public/water-light.mjs','public/water-worker.mjs','public/water-channel.mjs','public/pond-start.mjs','public/art/pond-day.png',
  'public/swim.mjs','scripts/water.mjs','public/art/lagoon.png','public/art/lagoon-night.png',
  'public/echo-glass.mjs','public/echo-motion.mjs','public/echo-shape.mjs','public/echo-build.mjs','public/observatory.mjs','public/observatory.css',
  'public/collection.mjs','public/collection.css','public/art/scope.svg',
  'public/index.html','public/main.mjs','public/icons.mjs','public/pond.mjs','public/lab.css',
  'public/regional.css','public/fonts/spyrm-ui-sc.woff2','public/fonts/spyrm-ui-jp.woff2','public/fonts/spyrm-ui-kr.woff2',
  'public/fonts/OFL-Noto-Sans-CJK.txt','public/fonts/README.md','scripts/rebuild_type.py',
  'public/fonts/OFL-Commit-Mono.txt','public/fonts/OFL-TASA-Orbiter.txt',
  'public/fonts/commit-mono-400.woff2','public/fonts/tasa-orbiter-var.woff2',
  'public/art/echo-body.png','public/art/eyes.svg','public/art/icon.svg','public/art/lesson.png','public/art/pond.png','public/art/spyrm.svg',
  'scripts/package.mjs','scripts/blind.mjs','scripts/blind.html','scripts/agent_review.py','scripts/writing_review.py','scripts/reader.mjs','scripts/studio-check.mjs','scripts/studio_scores.py','scripts/launch-agent.mjs','scripts/adapter.py','scripts/mlx-requirements.txt','scripts/setup-mlx.py',
  'docs/cli.md','docs/mlx.md','docs/training.md','docs/spyrm.png','docs/api.md',
  'tests/visuals.test.mjs','docs/observatory.md',
  'tests/backend.test.mjs','tests/cli.test.mjs','tests/engine.test.mjs','tests/http.test.mjs'
].sort()
const args=['-q','-X','-','-@']
const options={maxBuffer:32*1024*1024,env:{PATH:process.env.PATH,TZ:'UTC',TMPDIR:tmpdir()}}
const input=manifest.join('\n')+'\n'
// These are the release files that contain generated prose. Check the
// narrow schemas before packaging them with the source, even in the lab.
const recordings=['samples','reading','members-benchmark'].map(k=>join('public',k+'.json'))
function verifyText(files){
  const [samples,reading,study]=files.map(bytes=>JSON.parse(bytes))
  verifyRecordings(samples)
  checkExercise(reading,study,samples.exam)
}
export function source(){
  if(new Set(manifest.map(file=>file.toLowerCase())).size!==manifest.length||
     manifest.some(file=>!/^[-A-Za-z0-9_./]+$/.test(file)||file.split('/').some(part=>!part||part==='.'||part==='..')))
    throw Error('Ambiguous source manifest')
  // Info-ZIP keeps source timestamps and Unix modes even with -X. Stage
  // only the allowlist, so packing never retouches the user's checkout.
  const folder=mkdtempSync(join(tmpdir(),'spyrm-source-'))
  const epoch=946684800 // 2000-01-01 UTC, inside the ZIP timestamp range
  try{
    for(const file of manifest){
      const path=join(root,file)
      if(!lstatSync(path).isFile()||realpathSync(path)!==path)throw Error('Expected regular release file '+file)
      const dest=join(folder,file)
      mkdirSync(dirname(dest),{recursive:true})
      copyFileSync(path,dest)
      chmodSync(dest,0o644)
      utimesSync(dest,epoch,epoch)
    }
    verifyText(recordings.map(file=>readFileSync(join(folder,file))))
    if(createHash('sha256').update(readFileSync(join(folder,'public','previous-check.json'))).digest('hex')!=='5af0a59f96cd4343bcf8208b6b8a94c8962be04eca4295fdef07452db216c692')
      throw Error('Review the paired controls before distribution.')
    const study=readFileSync(join(folder,'public','cpu-check.json'))
    if(createHash('sha256').update(study).digest('hex')!=='b5789f6a283878c30b004d22ec1b4caaedece2fb7aa0777daaf8baaf221f8743')
      throw Error('Review the short-answer evidence before distribution.')
    const readings=readFileSync(join(folder,'public','model-study.json'))
    if(createHash('sha256').update(readings).digest('hex')!=='685f2d49289d19411d19959875301b123e5a24f67eff89827ebfae986d4c3521')
      throw Error('Review the document results before distribution.')
    const metal=readFileSync(join(folder,'public','gpu-check.json'))
    if(createHash('sha256').update(metal).digest('hex')!=='25ff1cfa8fbccb26926aec799b30f13c208763182a35570bb377200c32465407')
      throw Error('Review the accelerator evidence before distribution.')
    return execFileSync('zip',args,{...options,cwd:folder,input,timeout:30000})
  }finally{
    rmSync(folder,{recursive:true,force:true})
  }
}
export function releaseInfo(zip,repo=''){
  return {
    version:JSON.parse(readFileSync(join(root,'package.json'))).version,
    repository:repo||null,files:manifest.length,bytes:zip.length,
    sha256:createHash('sha256').update(zip).digest('hex')
  }
}
// Keep compression off the server event loop. A running lab serves one
// immutable archive and its matching digest until the next restart.
export async function sourceAsync(){
  return new Promise((resolve,reject)=>{
    execFile(process.execPath,[fileURLToPath(import.meta.url),'-'],
      {...options,cwd:root,timeout:45000,encoding:'buffer'},(error,zip)=>{
        if(error)reject(error)
        else resolve(zip)
      })
  })
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2)
  const usage='Usage: node scripts/package.mjs [output.zip|-]'
  if(args.length===1&&['-h','--help'].includes(args[0]))console.log(usage)
  else if(args.length===1&&args[0]==='-')process.stdout.write(source())
  else if(args.length>1||args[0]?.startsWith('-')||args[0]===''){
    console.error(usage)
    process.exitCode=2
  }else writeFileSync(args[0]||'spyrm-source.zip',source())
}
