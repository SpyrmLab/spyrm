// SPDX-License-Identifier: MIT
import {createPublicClient,erc20Abi,formatUnits,getAddress,http,isAddress,verifyMessage,zeroAddress} from 'viem'
import * as chains from 'viem/chains'
import {identity} from '../broadcast/identity.mjs'

export function configure(env){
  const {origin}=identity({origin:env.SPYRM_ORIGIN})
  const id=Number(env.SPYRM_PASS_CHAIN)
  const chain=Object.values(chains).find(c=>c?.id===id)
  const token=env.SPYRM_PASS_TOKEN
  const threshold=env.SPYRM_PASS_MIN_UNITS
  if(!origin||!chain||!Number.isSafeInteger(id)||id<1||!isAddress(token||'')||token===zeroAddress||
     !/^[1-9]\d{0,77}$/.test(threshold)||BigInt(threshold)>=(1n<<256n))throw Error('Invalid Lab Pass settings.')
  const url=URL.parse(env.SPYRM_PASS_RPC||'')
  if(!url||url.protocol!=='https:'||url.hash||url.username||url.password)throw Error('Expected a private HTTPS RPC URL.')
  const client=createPublicClient({chain,transport:http(url.href,{timeout:4500,retryCount:0,fetchOptions:{redirect:'error'}}),cacheTime:0})
  return wallet({origin,chainId:id,token:getAddress(token),units:BigInt(threshold)},client)
}

export function wallet({origin,chainId,token,units},client){
  const read=(functionName,blockNumber,args=[])=>client.readContract({address:token,abi:erc20Abi,functionName,args,blockNumber})
  const verifyChain=async()=>{
    if(await client.getChainId()!==chainId)throw Error('Chain mismatch')
  }
  const config={origin,chainId,token,units:String(units)}
  return {
    config,
    normalize(address){
      return isAddress(address)&&getAddress(address)!==zeroAddress?getAddress(address):null
    },
    verify:({address,message,signature})=>verifyMessage({address,message,signature}),
    async snapshot(previous,now){
      await verifyChain()
      const b=await client.getBlock(previous?{blockNumber:BigInt(previous.snapshot)}:{blockTag:'finalized'})
      const age=now-Number(b.timestamp)*1000
      if(!b.hash||b.number==null||!Number.isFinite(age)||age< -60000||
        (previous?b.hash!==previous.hash||String(b.number)!==previous.snapshot:age>3600000))throw Error('Unavailable snapshot')
      const decimals=await read('decimals',b.number)
      if(!Number.isInteger(decimals)||decimals<0||decimals>36)throw Error('Invalid decimals')
      const minimum=formatUnits(units,decimals)
      if(previous&&minimum!==previous.minimum)throw Error('Token decimals changed')
      return {chainId,token,snapshot:String(b.number),hash:b.hash,minimum}
    },
    async eligible(address,policy){
      await verifyChain()
      const height=BigInt(policy.snapshot)
      const b=await client.getBlock({blockNumber:height})
      if(b.hash!==policy.hash||b.number!==height)throw Error('Snapshot changed')
      if(await read('balanceOf',height,[address])<units)return false
      return (await read('balanceOf',undefined,[address]))>=units
    }
  }
}
