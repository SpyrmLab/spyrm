// SPDX-License-Identifier: MIT
// Isolated review inbox. No lab, model runner, account or generic file routes.
import { createServer } from 'node:http'
import { mkdir, writeFile, readFile, lstat } from 'node:fs/promises'
import { resolve, join, extname, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { checkListing, fingerprint, parseJSON, listingLimit } from '../public/market-core.mjs'
import { readCatalog } from './cli.mjs'

const assets = new Set(['market.html','market.css','market.mjs','market-core.mjs','market-compare.mjs','appearance.js','predictor.mjs',
  'art/icon.svg','art/spyrm.svg','art/spyrm-ink.svg','fonts/tasa-orbiter-var.woff2','fonts/commit-mono-400.woff2'])
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript',
  '.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml'}
const root = resolve(import.meta.dirname, '..')
const need = (ok, reason) => { if (!ok) throw Error(reason) }
async function body(req, limit) {
  need(req.headers['content-type'] === 'application/json', 'Expected JSON.')
  const buffers = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    need(length <= limit, 'Request too large.')
    buffers.push(chunk)
  }
  return parseJSON(Buffer.concat(buffers).toString(), limit)
}
async function privateDirectory(dir) {
  need(typeof dir === 'string' && isAbsolute(dir), 'Use an absolute directory.')
  const info = await lstat(dir)
  need(info.isDirectory() && (!process.getuid || info.uid === process.getuid() &&
    (info.mode & 0o077) === 0), 'Use a private directory with mode 0700.')
}
export async function marketServer(dir) {
  await privateDirectory(dir)
  const inbox = join(dir,'inbox')
  await mkdir(inbox,{recursive:true,mode:0o700})
  await privateDirectory(inbox)
  const catalog = join(dir,'catalog.json')
  await readCatalog(catalog)
  const server = createServer(async (req,res) => {
    const host = '127.0.0.1:' + server.address().port
    const respond = (status, data, type) => {
      res.writeHead(status,{'Content-Type':type || 'application/json',
        'Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
        'Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff','Cache-Control':'no-store',
        'Cross-Origin-Resource-Policy':'same-origin'})
      res.end(type ? data : JSON.stringify(data))
    }
    const fail = status => respond(status,{error:'Request declined.'})
    if (req.headers.host !== host || req.headers['sec-fetch-site'] === 'cross-site') return fail(403)
    const route = req.url.slice(1)
    try {
      if (req.method === 'GET') {
        if (route === 'market.json') return respond(200,await readCatalog(catalog))
        const name = route || 'market.html'
        if (!assets.has(name)) return fail(404)
        let file = await readFile(name === 'predictor.mjs' ? join(root,'engine/features.mjs') : join(root,'public',name))
        if (name === 'market.html') file = file.toString()
          .replace('<html lang="en">','<html lang="en" data-review-inbox>')
          .replace('<a href="./studio.html">Studio</a>','').replace('./studio.html','./market.html').replace('Spyrm Studio','Spyrm market')
        return respond(200,file,types[extname(name)])
      }
      if (req.method !== 'POST' || req.headers.origin !== 'http://' + host ||
        req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return fail(403)
      if (route === 'submit') {
        const row = await checkListing(await body(req,listingLimit))
        if ((await readCatalog(catalog)).some(x=>x.id === row.id)) return fail(409)
        const receipt = await fingerprint(row)
        await writeFile(join(inbox,receipt+'.json'),JSON.stringify(row),{flag:'wx',mode:0o600})
        return respond(201,{receipt})
      }
      return fail(404)
    } catch (e) {
      return fail(e.code === 'EEXIST' ? 409 : 400)
    }
  })
  server.requestTimeout = 20000
  return server
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const [dir,...extra] = process.argv.slice(2)
    need(dir && !extra.length,'Use node market/server.mjs ABSOLUTE_PRIVATE_DIRECTORY')
    const server = await marketServer(dir)
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    console.log('Local review inbox at http://127.0.0.1:'+server.address().port+'/market.html')
  } catch (e) { console.error(e.message); process.exitCode = 1 }
}
