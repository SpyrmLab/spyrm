// SPDX-License-Identifier: MIT
// Only the model worker can start WebAssembly. Only the explicit download
// worker may contact the pinned public model host. No remote scripts.
export function libraryHeaders(res,path){
  const page=['/library','/library/','/library.html','/studio.html'].includes(path)
  const model=path==='/library/model-worker.mjs'
  const download=path==='/library/download-worker.mjs'
  // WebKit also checks classic .js dependencies of a module worker,
  // including the renderer used to prepare Echo on the lab page.
  if(/\.(m?js|wasm)$/.test(path)){
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('Cross-Origin-Embedder-Policy','require-corp')
  }
  if(!page&&!model&&!download)return
  const connect=download?"https://huggingface.co https://*.hf.co https://*.huggingface.co":"'self'"
  const extra=model?" 'wasm-unsafe-eval'":''
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'"+extra+"; worker-src 'self'"+(model?" blob:":"")+"; connect-src "+connect+"; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
  res.setHeader('Cross-Origin-Opener-Policy','same-origin')
  res.setHeader('Cross-Origin-Embedder-Policy','require-corp')
  res.setHeader('Permissions-Policy','geolocation=(), camera=(), microphone=()')
}
