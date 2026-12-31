// SPDX-License-Identifier: MIT
import { readFileSync } from 'node:fs'
import { inference } from './features.mjs'

// The project notice includes both the Spyrm and original engine credits.
const notice = readFileSync(new URL('../LICENSE', import.meta.url), 'utf8')

// Copied into a local, standalone file, with no framework or network dependencies.
function runSorter(core, model) {
  const el = id => document.getElementById(id)
  const percent = value => (100 * value).toFixed(1) + '%'
  const name = label => label === 'oos' ? 'Review' : label.replaceAll('_', ' ')
  const lines = el('lines')
  const output = el('rows')
  const button = el('save')
  let batch = []
  el('meta').textContent = model.labels.length + ' labels · ' + model.mode + ' · Review below ' + percent(model.cut)
  el('labels').textContent = model.labels.map(name).join(' / ')
  function clear() {
    batch = []
    button.disabled = true
    el('summary').textContent = ''
    output.replaceChildren()
    el('results').hidden = true
  }
  lines.oninput = clear
  el('reset').onclick = () => { clear(); lines.value = ''; lines.focus() }
  el('sort').onclick = () => {
    clear()
    const entries = lines.value.split(/\r?\n/).map(text => text.trim()).filter(Boolean)
    if (!entries.length || entries.length > 500 || entries.some(text => text.length > 512)) {
      el('summary').textContent = 'Use 1–500 messages with up to 512 characters per line.'
      return
    }
    batch = entries.map(text => {
      const { route, best, score } = core.predict(text, model)
      const row = output.insertRow()
      row.insertCell().textContent = text
      row.insertCell().textContent = name(route)
      row.insertCell().textContent = percent(score)
      if (route === 'oos') row.className = 'review'
      return { text, route, best, score }
    })
    const held = batch.filter(r => r.route === 'oos').length
    el('summary').textContent = batch.length + ' checked · ' + held + ' held for review'
    button.disabled = false
    el('results').hidden = false
  }
  button.onclick = () => {
    if (!batch.length) return
    const a = document.createElement('a')
    a.download = 'spyrm-predictions.json'
    a.href = URL.createObjectURL(new Blob([JSON.stringify(batch, null, 2)], { type: 'application/json' }))
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
}

export function portable(model, sourceId, source) {
  // Exclude correction memory, run reports and any unrecognized metadata.
  const { format, mode, labels, vocab, scale, novelty, weights, cut } = model
  const payload = JSON.stringify({ format, mode, labels, vocab, scale, novelty, weights, cut })
    .replaceAll('<', '\\u003c')
  const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const credit = source?.url&&sourceId!=='travel'&&source.url.startsWith('https://')?
    '<p>Based on a filtered sample from <a rel="noreferrer" href="'+escape(source.url)+'">'+escape(source.repo||source.name)+'</a> · '+escape(source.attribution||source.name)+' · '+escape(source.license)+' '+escape(source.licenseUrl||'')+'</p>':
    sourceId === 'travel' ? `
    <p>Trained on an English subset of <a href="https://github.com/clinc/oos-eval" rel="noreferrer">CLINC150</a>, Larson et al. (2019), filtered to eight intents.
    <a href="https://creativecommons.org/licenses/by/3.0/" rel="noreferrer">CC BY 3.0</a>.</p>` : ''
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Spyrm · Offline router</title>
<style>
:root{color-scheme:dark;--ice:#72eafa;--lime:#bcff28;--line:#284454;--muted:#afc4d0}
*{box-sizing:border-box}body{margin:0;color:#f2fbff;background:radial-gradient(ellipse at 75% 0,#0c3652,transparent 55%),#02091b;min-height:100vh;font:16px/1.5 system-ui,sans-serif}
main{max-width:900px;padding:6vh 5vw;margin:auto}header,nav{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header{font-weight:750;letter-spacing:-.05em;font-size:26px}i{width:8px;height:21px;background:var(--lime);display:inline-block;border-radius:10px;transform:rotate(14deg)}i+i{height:15px;transform:translateY(4px) rotate(19deg);margin-right:4px}header span{color:var(--lime)}
small,#meta{color:var(--ice);font:13px/1.5 ui-monospace,monospace;letter-spacing:.03em}small{margin-left:auto}
h1{font-size:clamp(32px,5vw,54px);letter-spacing:-.055em;line-height:1.05;margin:48px 0 16px}
p,footer{color:var(--muted);overflow-wrap:anywhere}
#labels{margin-bottom:32px}textarea{width:100%;display:block;border:1px solid var(--line);background:#051326;border-radius:12px;font:inherit;margin:10px 0 16px;padding:16px;resize:vertical}
button{cursor:pointer;font:inherit;font-weight:650;border:1px solid var(--line);border-radius:10px;background:#0b1d2a;color:inherit;padding:10px 17px}
button:disabled{color:#889aa2;cursor:default}button:first-child{color:#08150c;background:var(--lime);border-color:var(--lime)}
:focus-visible{outline:2px solid var(--ice);outline-offset:3px}
table{width:100%;table-layout:fixed;border-collapse:collapse}th,td{border-bottom:1px solid var(--line);overflow-wrap:anywhere;text-align:left;vertical-align:top;padding:12px 6px}
th:first-child{width:53%}th:last-child{width:19%}td:not(:first-child){color:var(--lime)}tr.review td:not(:first-child){color:#ffd888}
footer{font-size:14px;margin-top:36px}a{color:var(--ice)}@media(max-width:530px){th,td,button{font-size:14px}button{padding:10px 12px}}
</style></head>
<body><main>
<header><i></i><i></i><b aria-label="spyrm">s<span>py</span>rm</b><small>OFFLINE</small></header>
<h1>Message router</h1>
<div id="meta"></div><p id="labels"></p>
<label for="lines">Enter one message per line. Processing stays on this device.</label>
<textarea id="lines" maxlength="100000" rows="6" spellcheck="false" placeholder="Paste up to 500 messages"></textarea>
<nav><button id="sort">Run model</button><button id="save" disabled>Save JSON</button><button id="reset">Clear</button></nav>
<p id="summary" role="status"></p>
<table id="results" hidden><thead><tr><th>Message</th><th>Route</th><th>Score</th></tr></thead><tbody id="rows"></tbody></table>
<footer>Predictions are suggestions. Scores measure model preference and can be wrong. Review results before taking action. The embedded model may contain private vocabulary. Keep this file and any saved messages private.${credit}</footer>
</main>
<!-- ${notice} -->
<script id="weights" type="application/json">${payload}</script>
<script>'use strict';(${runSorter.toString()})((${inference.toString()})(),JSON.parse(document.getElementById('weights').textContent))</script>
</body></html>`
}
