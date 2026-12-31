// SPDX-License-Identifier: MIT
import {convertAdapter} from './adapter.mjs'
self.onmessage=async({data})=>{
  try{postMessage(await convertAdapter(data))}
  catch(e){postMessage({error:e.message})}
}
