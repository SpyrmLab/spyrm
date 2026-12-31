// SPDX-License-Identifier: MIT
// Never combine two incomplete streams or let one side impersonate the other.
export async function readPair(body,limit,progress){
  const check=ok=>{if(!ok)throw Error('Incomplete comparison.')}
  const reader=body.getReader()
  const text=new TextDecoder('utf-8',{fatal:true})
  let buffer='',pending=false,finished=false,last=0
  const result={}
  try{
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      buffer+=text.decode(value,{stream:true})
      let n
      while((n=buffer.indexOf('\n'))>=0){
        check(!finished&&n<=460000)
        const event=JSON.parse(buffer.slice(0,n))
        buffer=buffer.slice(n+1)
        const {kind,side,tokens,text:reply,ms}=event
        if(kind==='error'&&event.error==='Shorten the prompt.')throw Error('size')
        if(kind==='done'){
          check(!pending&&result.after)
          finished=true
          continue
        }
        check(!result.after&&side===(result.before?'after':'before'))
        if(kind==='start'){
          check(!pending)
          pending=true
          last=0
        }else{
          check(pending&&(kind==='partial'||kind==='answer'))
          check(typeof reply==='string'&&reply.length<=65536)
          check(Number.isInteger(tokens)&&tokens>=last&&tokens<=limit)
          last=tokens
          if(kind==='answer'){
            check(Number.isSafeInteger(ms)&&ms>=0)
            result[side]={text:reply,tokens,ms}
            pending=false
          }
        }
        progress(event)
      }
      check(buffer.length<=460000)
    }
    check(finished&&!(buffer+text.decode()))
    return result
  }catch(error){
    await reader.cancel().catch(()=>{})
    throw error
  }finally{reader.releaseLock()}
}
