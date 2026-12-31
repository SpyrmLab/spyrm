// SPDX-License-Identifier: MIT
// Only the local operator can set executable and model paths. Browser input
// selects one of the supported backends. Never switch a requested GPU to CPU.
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {join} from 'node:path'
import {python,torchFirst} from './local.mjs'
const run=promisify(execFile)
export const torchPython=process.env.SPYRM_TORCH_PYTHON||python
export const torchScript=join(import.meta.dirname,'scripts/torch_lora.py')
export {torchFirst}
const preferred=process.env.SPYRM_TORCH_DEVICE||'auto'
if(torchFirst&&!['auto','cpu','mps','cuda','rocm','xpu'].includes(preferred))throw Error('Unknown SPYRM_TORCH_DEVICE.')
export const defaultDevice=torchFirst?'torch-'+preferred:'mlx-default'
const torch=!!process.env.SPYRM_TORCH_PYTHON||torchFirst
const valid=new Set(['mps','cuda','rocm','xpu','cpu'])
const mlx=process.platform==='darwin'?['mlx-gpu','mlx-cpu']:['mlx-cpu']
export const engineKeys=Object.freeze([...(torchFirst?[]:['mlx-default',...mlx]),
  ...(torch?['torch-auto',...Array.from(valid,k=>'torch-'+k)]:[])])
export function requireDevice(key){
  if(!engineKeys.includes(key))throw Error('Choose a configured training device.')
  return key
}
let probe
export async function availableDevices(){
  if(!torch)return mlx
  if(!probe){
    probe=run(torchPython,['-B',torchScript,'--devices'],{timeout:35000,maxBuffer:32768,windowsHide:true})
      .then(({stdout})=>{
        const result=JSON.parse(stdout)
        if(result.kind!=='devices'||!Array.isArray(result.devices)||!result.devices.every(k=>valid.has(k)))throw Error()
        return [...(torchFirst?[]:mlx),...result.devices.map(k=>'torch-'+k)]
      }).catch(()=>{probe=null;return torchFirst?[]:mlx})
  }
  return probe
}
export const deviceLabel=key=>({'mlx-default':'MLX','mlx-gpu':'MLX · Metal','mlx-cpu':'MLX · CPU',
 'torch-auto':'PyTorch · Auto','torch-cuda':'PyTorch · CUDA','torch-rocm':'PyTorch · ROCm',
 'torch-mps':'PyTorch · Metal','torch-xpu':'PyTorch · XPU','torch-cpu':'PyTorch · CPU'})[key]
