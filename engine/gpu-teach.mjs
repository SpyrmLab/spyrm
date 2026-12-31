// SPDX-License-Identifier: MIT
// A single workgroup owns a sparse classifier. Examples update the weights
// in shuffled order. The validation and test splits never enter a GPU buffer.
import {shuffle,validate} from './examples.mjs'
import {encodeSplit,calibrate,hardCases,better,assess} from './training.mjs'
import {teachSplit,portableResult} from './teach.mjs'

const source=`
struct Feature { col:u32, value:f32 }
struct Item { start:u32, length:u32, goal:u32, rate:f32 }
struct Config { size:u32, classes:u32, pad1:u32, pad2:u32 }
@group(0) @binding(0) var<storage,read> features:array<Feature>;
@group(0) @binding(1) var<storage,read> order:array<Item>;
@group(0) @binding(2) var<storage,read_write> weights:array<f32>;
@group(0) @binding(3) var<uniform> cfg:Config;
var<workgroup> values:array<f32,6>;
@compute @workgroup_size(32)
fn step(@builtin(local_invocation_index) lane:u32) {
  for(var r=0u; r<cfg.size; r++) {
    let row=order[r];
    let n=cfg.classes;
    if(lane<n) {
      var sum=0.0;
      for(var i=0u; i<row.length; i++) {
        let feature=features[row.start+i];
        sum+=weights[feature.col*n+lane]*feature.value;
      }
      values[lane]=sum;
    }
    workgroupBarrier();
    if(lane==0u) {
      var peak=values[0];
      for(var j=1u; j<n; j++) { peak=max(peak,values[j]); }
      var total=0.0;
      for(var j=0u; j<n; j++) {
        values[j]=exp(values[j]-peak);
        total+=values[j];
      }
      for(var j=0u; j<n; j++) {
        values[j]=row.rate*(select(0.0,1.0,j==row.goal)-values[j]/total);
      }
    }
    workgroupBarrier();
    // Each sparse vector has unique column indices.
    for(var i=lane; i<row.length; i+=32u) {
      let feature=features[row.start+i];
      for(var j=0u; j<n; j++) {
        weights[feature.col*n+j]+=feature.value*values[j];
      }
    }
    storageBarrier();
    workgroupBarrier();
  }
}`

export function packTraining(samples,labels,params){
  if(labels<2||labels>6||!samples.length||samples.length>108||params>750000)throw Error('Invalid classifier size.')
  const count=samples.reduce((n,s)=>n+s.v.length,0)
  if(!count||count>250000)throw Error('Invalid feature count.')
  const data=new ArrayBuffer(8*count)
  const cells=new DataView(data),offsets=new Map()
  let cursor=0
  for(const sample of samples){
    if(!Number.isInteger(sample.target)||sample.target<0||sample.target>=labels)throw Error('Invalid class.')
    offsets.set(sample,cursor)
    const seen=new Set()
    for(const [i,x] of sample.v){
      if(!Number.isInteger(i)||i<0||i*labels>=params||seen.has(i)||!Number.isFinite(x))throw Error('Invalid feature.')
      seen.add(i)
      cells.setUint32(cursor*8,i,true)
      cells.setFloat32(cursor*8+4,x,true)
      cursor++
    }
  }
  const bytes=new ArrayBuffer(16*samples.length)
  const plan=new DataView(bytes)
  function schedule(group,lr){
    if(!group.length||group.length>samples.length||!(lr>0&&lr<=2))throw Error('Invalid batch.')
    for(const [i,s] of group.entries()){
      if(!offsets.has(s))throw Error('Use the training split only.')
      plan.setUint32(16*i,offsets.get(s),true)
      plan.setUint32(16*i+4,s.v.length,true)
      plan.setUint32(16*i+8,s.target,true)
      plan.setFloat32(16*i+12,lr,true)
    }
    return new Uint8Array(bytes,0,16*group.length)
  }
  return {data,schedule}
}

async function fit(device,pipeline,split,notify){
  const {m,samples,validation}=split
  const {data,schedule}=packTraining(samples,m.labels.length,m.weights.length)
  const resources=[]
  const use=GPUBufferUsage
  const memory=(size,usage)=>{
    const resource=device.createBuffer({size,usage})
    resources.push(resource)
    return resource
  }
  try{
    const features=memory(data.byteLength,use.STORAGE|use.COPY_DST)
    const order=memory(samples.length*16,use.STORAGE|use.COPY_DST)
    const size=m.weights.length*4
    const weights=memory(size,use.STORAGE|use.COPY_SRC)
    const config=memory(16,use.UNIFORM|use.COPY_DST)
    const readback=memory(size,use.COPY_DST|use.MAP_READ)
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[features,order,weights,config].map((buffer,binding)=>({binding,resource:{buffer}}))})
    device.queue.writeBuffer(features,0,data)
    async function update(list,rate){
      device.queue.writeBuffer(order,0,schedule(list,rate))
      device.queue.writeBuffer(config,0,new Uint32Array([list.length,m.labels.length,0,0]))
      const encoder=device.createCommandEncoder()
      const pass=encoder.beginComputePass()
      pass.setPipeline(pipeline)
      pass.setBindGroup(0,group)
      pass.dispatchWorkgroups(1)
      pass.end()
      encoder.copyBufferToBuffer(weights,0,readback,0,size)
      device.queue.submit([encoder.finish()])
      await readback.mapAsync(GPUMapMode.READ)
      try{m.weights=Array.from(new Float32Array(readback.getMappedRange()))}
      finally{readback.unmap()}
      if(!m.weights.every(Number.isFinite)||!m.weights.some(x=>x!==0))throw Error('gpuFailed')
    }
    let best,selected
    for(let epoch=1;epoch<=8;epoch++){
      const lr=1.3/Math.sqrt(epoch)
      await update(shuffle(samples,42+epoch),lr)
      const replay=hardCases(m,samples,.15).map(row=>row.sample)
      if(replay.length)await update(replay,lr*.45)
      const trial={mode:m.mode,epoch,...calibrate(validation,m),rehearsed:replay.length}
      if(better(trial,best)){
        best=trial
        selected={...m,weights:m.weights.slice(),cut:trial.cut,epoch}
      }
      notify(trial)
    }
    return {model:selected,best}
  }finally{for(const resource of resources)resource.destroy()}
}

export async function teachGpu(rows,notify=()=>{}){
  const data=teachSplit(rows)
  validate(data)
  let device
  try{
    const adapter=await globalThis.navigator?.gpu?.requestAdapter()
    if(!adapter||adapter.info?.isFallbackAdapter)throw Error('gpuFailed')
    device=await adapter.requestDevice()
    device.pushErrorScope('validation')
    const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{
      module:device.createShaderModule({code:source}),entryPoint:'step'}})
    let best,champion,step=0
    const attempts=[]
    for(const mode of ['Words','Pieces','Mixed']){
      const candidate=await fit(device,pipeline,encodeSplit(data.train,data.val,mode),trial=>
        notify({...trial,step:++step,total:24}))
      attempts.push(candidate.best)
      if(better(candidate.best,best)){best=candidate.best;champion=candidate.model}
    }
    if(await device.popErrorScope())throw Error('gpuFailed')
    const model={...champion,seed:42,epochs:8,attempts,memory:[]}
    const report=assess(data,model)
    report.backend='WebGPU'
    return portableResult(data,{model,report})
  }catch(e){
    if(globalThis.SPYRM_GPU_DIAGNOSTICS===true)console.warn(e)
    throw Error('gpuFailed')
  }finally{device?.destroy()}
}
