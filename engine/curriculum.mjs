// SPDX-License-Identifier: MIT
// Original, deterministic practice tasks. Series 0 is reserved for the
// offline comparison. Autonomous work uses a disjoint set of values.
export const tasks=['long','multi','logic']
export const settings={
  long:{train:16,validation:4,test:4,batch:2,epochs:4,window:352,maxTokens:384},
  multi:{train:72,validation:18,test:18,batch:4,epochs:4,window:64,maxTokens:64},
  logic:{train:64,validation:16,test:16,batch:4,epochs:4,window:40,maxTokens:24}
}
function generator(seed){
  return n=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return Math.floor(seed/4294967296*n)
  }
}
function shuffle(list,rng){
  const result=[...list]
  for(let i=result.length-1;i>0;i--){
    const j=rng(i+1)
    ;[result[i],result[j]]=[result[j],result[i]]
  }
  return result
}
const languages={
 en:(city,time)=>'The ferry to '+city+' leaves at '+time+'.',
 es:(city,time)=>'El ferry a '+city+' sale a las '+time+'.',
 fr:(city,time)=>'Le ferry pour '+city+' part à '+time+'.',
 de:(city,time)=>'Die Fähre nach '+city+' fährt um '+time+' Uhr ab.',
 pt:(city,time)=>'A balsa para '+city+' sai às '+time+'.',
 ja:(city,time)=>city+'行きのフェリーは'+time+'に出発します。',
 ko:(city,time)=>city+'행 페리는 '+time+'에 출발합니다.',
 zh:(city,time)=>'前往'+city+'的渡轮将于'+time+'出发。',
 id:(city,time)=>'Feri menuju '+city+' berangkat pukul '+time+'.'
}
export const locales=Object.keys(languages)
const locationSets=['Dover Lima Oslo Nice Boston Sydney Lisbon Tokyo','Naples Porto Dublin Miami Seattle Bergen Kobe Hamburg']
// Extra names are isolated from both the benchmark and ordinary practice.
// New audit names are never used to augment the next training pool.
const extraNames=[
  'Cork Hull Gdansk Riga Varna Palermo York Brest',
  'Bari Valencia Rhodes Tallinn Durban Cairns Mumbai Cadiz'
]
export function changePorts(row,audit){
  const from=locationSets[1].split(' '),to=extraNames[Number(audit)].split(' ')
  const replace=text=>from.reduce((s,port,i)=>s.replaceAll(port,to[i]),text)
  const prompt=replace(row.prompt),completion=replace(row.completion)
  if(row.prompt===prompt||row.completion===completion)throw Error('Missing practice port.')
  return {prompt,completion}
}

const colors='red blue yellow green silver orange white black'.split(' ')
const boats=['Atlas Luna Sol Iris Nova Vega Aqua Orion','Swift Pearl Star Dawn Hope Sky Wind River']
function long(boat,city,lead,color){
  const parts=[
    'Opening log\nThe '+boat+' is due in '+city+' on the next tide. '+lead+' will take the first watch. A '+color+' flag marks the meeting point for the shore team. This note follows the vessel from the approach to the handover.',
    'Before arrival\nAsk the shore team to check the landing area and confirm that the path is clear. Record the time of the reply in the log. If the ship is delayed, keep the last confirmed time visible next to the new estimate. A second person should read the destination aloud and check it against the sign on the pier. Note any difference before the team moves on.',
    'At the pier\nLook for the '+color+' flag before the group leaves the waiting area. Count the people who arrive and compare that number with the list on board. Give any change to '+lead+' and make a separate note of the reason.',
    'During the visit\nKeep the original list at the desk. Write each new entry on a separate line so that the next shift can see what changed. When a visitor returns, mark the time beside the same name and leave the first entry in place. Give the desk a copy of the updated page before the shift changes. Each person who takes over should be able to follow the record without asking the previous team for details.',
    'Closing log\nBefore leaving '+city+', read the list back to the team. Check that every change has a time and a name. Pass the log to '+lead+' and ask for a brief confirmation. This closes the visit of the '+boat+'.'
  ]
  return {prompt:'Vessel: '+boat+'\nPort: '+city+'\nLead: '+lead+'\nFlag: '+color+'\nWrite the five-part visit log:',completion:' '+parts.join('\n\n')}
}
export function curriculum(task,series=0){
  if(!tasks.includes(task)||!Number.isSafeInteger(series)||series<0)throw Error('Invalid practice task.')
  const rng=generator(1009+series*613)
  const practice=Number(series!==0)
  const cities=locationSets[practice].split(' ')
  const config=settings[task],seen=new Set()
  function part(size){
    const rows=[]
    for(let i=0;rows.length<size&&i<2000;i++){
      let row
      if(task==='multi'){
        const lang=locales[rows.length%locales.length]
        const city=cities[rng(8)],time=(10+rng(10))+':'+(rng(2)?'30':'00')
        row={prompt:'Language: '+lang+'\nPort: '+city+'\nTime: '+time+'\nFerry notice:',completion:' '+languages[lang](city,time)}
      }else if(task==='logic'){
        // Counterbalanced pairs switch which key is requested without
        // changing the facts. Both lookups are needed for the full answer.
        const [a,b]=shuffle(boats[practice].split(' '),rng)
        const [x,y]=shuffle(colors,rng),[u,v]=shuffle(cities,rng)
        const facts=[...shuffle([a+' has '+x,b+' has '+y],rng),...shuffle([x+' means '+u,y+' means '+v],rng)].join('. ')+'.'
        const pair=shuffle([[a,x,u],[b,y,v]],rng).map(([name,link,end])=>({
          prompt:facts+'\nWhich color and port for '+name+'?\nPath:',completion:' '+link+' -> '+end
        }))
        if(pair.some(r=>seen.has(r.prompt)))continue
        for(const p of pair){seen.add(p.prompt);rows.push(p)}
        continue
      }else{
        const leads=['Max Sam Ann Ben Rose Tom Jack Luke','Jane Paul Mark Amy Bob Joe Will Mary'][practice].split(' ')
        const j=rows.length
        row=long(boats[practice].split(' ')[j%8],cities[rng(8)],leads[rng(8)],colors[rng(8)])
      }
      if(seen.has(row.prompt))continue
      seen.add(row.prompt)
      rows.push(row)
    }
    if(rows.length!==size)throw Error('Unable to form split.')
    return shuffle(rows,rng)
  }
  return {train:part(config.train),validation:part(config.validation),test:part(config.test)}
}
