// SPDX-License-Identifier: MIT
// Run in both the standalone review inbox and the static Studio. Do not
// include typed text, label strings or per-message predictions in exports.
export function compareBatch(items,input,predict){
  if(items.length!==2||items[0].id===items[1].id)throw Error('Choose two distinct classifiers.')
  const rows=input.replace(/\r\n?/g,'\n').split('\n').filter(row=>row.trim())
  if(rows.length<1||rows.length>50)throw Error('Use 1–50 messages.')
  const comparable=items.every(item=>item.model.labels.length===items[0].model.labels.length&&
    item.model.labels.every(label=>items[0].model.labels.includes(label)))
  const models=items.map(({id})=>({id,reviews:0,correct:0}))
  const summary={schema:'spyrm-comparison-v1',total:rows.length,scored:0,differences:0,models}
  const results=rows.map((row,i)=>{
    const parts=row.split('\t').map(x=>x.trim())
    if(parts.length>2||parts.some(p=>!p))throw Error('Check the label and message on line '+(i+1)+'.')
    const text=parts.pop(),expected=parts[0]
    if(expected){
      if(!comparable)throw Error('Only score models with the same labels. Remove expected labels to compare decisions.')
      if(expected!=='oos'&&!items[0].model.labels.includes(expected))throw Error('Unknown label on line '+(i+1)+'.')
      summary.scored++
    }
    const routes=items.map(({model},j)=>{
      const {route}=predict(text,model)
      if(route==='oos')models[j].reviews++
      if(route===expected)models[j].correct++
      return route
    })
    if(routes[0]!==routes[1])summary.differences++
    return {text,expected,routes}
  })
  return {summary,results}
}
