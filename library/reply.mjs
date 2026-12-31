// SPDX-License-Identifier: MIT
// Strip model-control text from both partial and completed messages.
// An unfinished control block is withheld even if generation hits its cap.
const markers=['<think>','</think>','<|im_start|>','<|im_end|>','<|endoftext|>','[end of text]']
export function visibleReply(value,partial=false){
  if(typeof value!=='string')return ''
  let text=value.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi,'')
  text=text.slice(text.toLowerCase().lastIndexOf('</think>')<0?0:text.toLowerCase().lastIndexOf('</think>')+8)
  text=text.split(/<\|(?:im_start|im_end|endoftext)\|>|\[end of text\]/i,1)[0]
  if(partial){
    const tail=text.slice(-18).toLowerCase()
    for(const marker of markers){
      for(let n=Math.min(marker.length-1,tail.length);n>0;n--){
        if(tail.endsWith(marker.slice(0,n)))return text.slice(0,-n).trimStart()
      }
    }
    return text.trimStart()
  }
  return text.trim()
}
