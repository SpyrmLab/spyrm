// SPDX-License-Identifier: MIT
// Positive list shared by the site builder and HTTP reader.
export const studioData={'studio-inbox.json':'datasets/inbox.json','compute-example.json':'compute/example.json'}
export const studioAssets=['studio.html','results.html','results.css','results.mjs','training-results.json',
  'arena.css','arena.mjs','arena-chat.mjs','arena-compute.mjs','arena-worker.mjs','arena-pool.mjs','compute-job.mjs',
  'arena-tools.mjs','install-worker.mjs','desktop-builds.mjs','places.json','market.html','market.css','market.mjs','market-core.mjs','market-compare.mjs','market.json']
export const browserEngine=['engine/arena.mjs','engine/gpu-teach.mjs','engine/teach.mjs','engine/examples.mjs','engine/training.mjs','engine/features.mjs']
export const assets=[
  ...studioAssets,
  'library/adapter-worker.mjs','library/adapter.mjs','library/archive.mjs','library/card-worker.mjs',
  'library/card.mjs','library/chat.mjs','library/compare.mjs','library/evidence.mjs','library/extract-worker.mjs',
  'library/extract.mjs','library/interface.mjs','library/meeting.mjs','library/models.mjs',
  'library/tables.mjs','library/revisions.mjs','library/parts.mjs','library/reply.mjs','library/rooms-view.mjs','library/search-worker.mjs','library/words.mjs','library/work.mjs',
  'library.css',
  'library/catalog.mjs','library/download-worker.mjs','library/study.mjs','model-study.json',
  ...['THREE','WLLAMA','LLAMA','NOBLE','SAXES','XMLCHARS','PDFJS'].map(name=>'vendor/'+name+'-LICENSE.txt'),
  'vendor/pdf.mjs','vendor/pdfworker.mjs','vendor/hash.mjs','vendor/xml.mjs','vendor/wllama.mjs','vendor/wllama.wasm','library.html','library/model-worker.mjs',
  'pass.html','pass.css','pass.mjs','lang/pass.mjs','pass-sample.json','pass-message.mjs','pass-wallet.mjs',
  'languages-retest.json','notebooks-retest.json','retest-course.mjs',
  'retest.json','retest.mjs','retest-view.mjs',
  'read.html','read.mjs','read.css','reader-data.mjs','draft-diff.mjs','reading.json','lang/reader.mjs',
  'art/share.png','gpu-check.json','previous-check.json','cpu-check.json','cpu-check.mjs',
  'echo-build.mjs','water-channel.mjs','water-worker.mjs','pond-start.mjs',
  'samples.json','research.html','research.mjs','research.css','locale-shell.mjs','field-benchmark.json','transfer-benchmark.json','lists-benchmark.json','members-benchmark.json','passages-benchmark.json','steps-benchmark.json','languages-benchmark.json','notebooks-benchmark.json','study.mjs','sample-check.mjs',
  'lang/source.mjs','lang/draft.mjs','lang/lessons.mjs','lang/research.mjs',
  'teach.css','teach.mjs','teach.html','teach-worker.mjs',
  'live.html','watch.mjs','watch.css','source.html','source.css','source.mjs',
  'weekly.mjs','agents-view.mjs','agents-observe.mjs','agents-words.mjs','agents.css',
  'trace.mjs','i18n.mjs','icons.mjs','appearance.js','pond.mjs','pond-life.mjs',
  'observatory.mjs','echo-glass.mjs','echo-shape.mjs','echo-motion.mjs','swim.mjs',
  'relay.mjs','school.mjs','school-view.mjs','water-light.mjs','vendor/three.js','vendor/three-core.js',
  'playground.html','field-test.mjs','field-pack.mjs','places-check.mjs','play-labels.mjs','play-guide.mjs','playground.css','playground.mjs','play-models.mjs','play-echo.mjs',
  'current-path.mjs','shoal.mjs','shoal-render.mjs','echo-render.mjs','play-text.mjs','lang/catalog.mjs',
  'lab.css','collection.css','observatory.css','current.css','studio.css','opening.css','trace.css','team.css',
  'regional.css','fonts/spyrm-ui-sc.woff2','fonts/spyrm-ui-jp.woff2','fonts/spyrm-ui-kr.woff2',
  'fonts/tasa-orbiter-var.woff2','fonts/commit-mono-400.woff2',
  'art/icon.svg','art/spyrm.svg','art/spyrm-ink.svg','art/pond.png','art/pond-day.png',
  'art/lagoon.png','art/lagoon-night.png','art/echo-body.png','art/echo-start.webp','art/eyes.svg','art/depth.svg','art/scope.svg',
  ...['agents','team','live','de','es','fr','id','ja','ko','pt','zh'].map(k=>'lang/'+k+'.mjs')
]
export const endpoints=new Map([...assets,...browserEngine,...Object.keys(studioData),'predictor.mjs','release.json','spyrm-offline.html','spyrm-source.zip'].map(name=>['/'+name,name]))
for(const [url,name] of Object.entries({'/library':'library.html','/library/':'library.html','/':'live.html','/pass':'pass.html','/read':'read.html','/teach':'teach.html','/research':'research.html','/index.html':'live.html','/download':'source.html','/download/':'source.html','/source':'source.html','/source/':'source.html','/playground':'playground.html'}))endpoints.set(url,name)
