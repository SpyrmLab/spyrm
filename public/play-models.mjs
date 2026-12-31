// SPDX-License-Identifier: MIT
// Both sides always point to distinct checkpoints from the same dataset.
export function selectPair(models, ids=[], side=0){
  const keys=[...new Set(models.map(m=>m.id))]
  if(!keys.length)return []
  const first=models.find(m=>m.champion)?.id??keys[0]
  const keep=keys.includes(ids[side])?ids[side]:first
  if(keys.length===1)return [keep]
  const alt=ids[1-side]
  const other=keys.includes(alt)&&alt!==keep?alt:[first,...keys].find(id=>id!==keep)
  return side?[other,keep]:[keep,other]
}

export function compare(text,models,predict){
  const results=models.map(m=>predict(text,m))
  // No vocabulary match yields a uniform softmax in the engine, but no
  // evidence. Distinguish that state from a real low-confidence prediction.
  const list=models[0].labels.map(label=>({
    label,scores:results.map(r=>r.features?r.scores[label]:null)
  }))
  list.sort((a,b)=>Math.max(...b.scores)-Math.max(...a.scores))
  return {results,list}
}

export function modelUrl(id,download,isStatic=false){
  if(isStatic){
    if(!/^[a-f0-9]{64}$/.test(id))throw Error('Invalid model id')
    return '/data/'+id+(download==='app'?'.html':'.json')
  }
  return '/api/playground/model?'+new URLSearchParams({id,...(download?{download}:{})})
}

export function checkedModel(model,item,labels){
  if(model.format!=='spyrm-router-v1'||model.mode!==item.mode||model.cut!==item.cut||
    !Array.isArray(model.labels)||model.labels.length!==labels.length||
    !labels.every(l=>model.labels.includes(l))||model.weights.length!==model.scale.length*labels.length)
    throw Error('Mismatched checkpoint')
  return model
}

// This release checkpoint is separate from the rotating agent gallery. Keep
// the gallery's held-out scores and selected marker attached to their owners.
export const placesModel=Object.freeze({
  id:'5b6ab3c49a9cde3c677c8d0453a64b1d19cf02be5417c90daedc32485e59c10a',
  mode:'Mixed',name:'ID EN ES FR',cut:0.7,correct:89,total:110
})

export function withPlaces(catalog,fieldKey){
  const places=catalog.find(group=>fieldKey(group)==='places')
  if(places){
    return catalog.map(group=>group===places?
      {...group,models:[placesModel,...group.models.filter(m=>m.id!==placesModel.id)]}:group)
  }
  return [...catalog,{
    id:'places',name:'Places & directions',
    description:'Find places, request directions and check the weather.',
    labels:['BookRestaurant','GetDirections','GetPlaceDetails','GetWeather','SearchPlace'],
    source:{key:'places',name:'Spyrm',license:'MIT',url:'https://github.com/SpyrmLab/spyrm/blob/main/datasets/places.mjs'},
    models:[placesModel],sample:'Where is the nearest restaurant?'
  }]
}
