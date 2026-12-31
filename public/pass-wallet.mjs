// SPDX-License-Identifier: MIT
import {message} from './pass-message.mjs'

const codes=new Set(['quota','capacity','ineligible','offline','rejected'])
const address=x=>typeof x==='string'&&/^0x[a-fA-F0-9]{40}$/.test(x)
const fail=reason=>{throw Error(reason)}
async function post(route,data){
  const r=await fetch('/lab-pass/'+route,{method:'POST',body:JSON.stringify(data),
    redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(24000)})
  const reply=await r.json()
  if(!r.ok)fail(codes.has(reply.error)?reply.error:'offline')
  return reply
}

export async function requestPass(status,preference='Auto'){
  try{
    if(!['Auto','Mist','Zip','Drift'].includes(preference)||!status.enabled||!status.open||location.protocol!=='https:')fail('offline')
    if(!Number.isSafeInteger(status.chainId)||status.chainId<1||!address(status.token)||
      !/^\d{4}-\d\d-\d\d$/.test(status.week)||!/^\d{1,25}$/.test(status.snapshot)||
      !/^\d{1,78}(?:\.\d{1,36})?$/.test(status.minimum))fail('offline')
    const wallet=globalThis.ethereum
    if(typeof wallet?.request!=='function')fail('wallet')
    const network=async()=>BigInt(await wallet.request({method:'eth_chainId'}))===BigInt(status.chainId)
    if(!await network())fail('network')
    const [account]=await wallet.request({method:'eth_requestAccounts'})
    if(!address(account))fail('wallet')
    const c=await post('challenge',{address:account,preference})
    if(c.preference!==preference||!address(c.address)||account.toLowerCase()!==c.address.toLowerCase()||
      !/^[0-9a-f]{48}$/.test(c.nonce)||!Number.isSafeInteger(c.issued)||
      status.week!==c.week||status.snapshot!==c.snapshot||!await network())fail('network')
    const bytes=new TextEncoder().encode(message(location.origin,status,c))
    const hex='0x'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
    const signature=await wallet.request({method:'personal_sign',params:[hex,account]})
    if(!await network())fail('network')
    if(!/^0x[a-fA-F0-9]{130}$/.test(signature))fail('rejected')
    const job=await post('request',{nonce:c.nonce,signature})
    if(!/^[0-9a-f]{32}$/.test(job.id))fail('offline')
    return {id:job.id}
  }catch(e){
    if(e?.code===4001)fail('rejected')
    if(e?.code===-32002)fail('wallet')
    fail(codes.has(e?.message)||['network','wallet'].includes(e?.message)?e.message:'offline')
  }
}
