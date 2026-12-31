// SPDX-License-Identifier: MIT
// Optional Studio controls. The planning API returns its raw proposals
// unchanged. The writer can accept a subset after reviewing the quotes.
import {letterGoal} from './repetition.mjs'

const comma=/\b(?:commas?|comas?|virgules?|kommata|kommas?|vírgulas?|koma)\b|逗号|逗號|コンマ|読点|쉼표|["“'‘「][，、,]["”'’」]/iu
const capitals=/upper[\s-]?case|lower[\s-]?case|capital(?:ized|ised|ization|isation| letters|s)|all caps|minuscul|majuscul|minúscul|mayúscul|maiúscul|gro[ßs]s?|klein|huruf (?:besar|kecil)|大文字|小文字|大写|小写|대문자|소문자/iu
function relevant({kind,quote,change}){
  if(kind==='noComma')return comma.test(quote)
  if(kind==='upper'||kind==='lower')return capitals.test(quote)
  if(kind==='frequency'){
    const goal=letterGoal(quote)
    // Word-level frequency counts whole words. A letter quota has its
    // own advisory meter beneath the draft, independent of these choices.
    if(goal&&change.term?.toLowerCase()===goal.letter)return false
  }
  return true
}
const parents={numbers:['json','keys'],keys:['json']}
export function offerChoices(items){
  return items.map(item=>({...item,checked:relevant(item)}))
}
export function chooseCheck(offers,item,value){
  item.checked=value
  for(const other of offers){
    if(value&&parents[item.kind]?.includes(other.kind))other.checked=true
    if(!value&&parents[other.kind]?.includes(item.kind))other.checked=false
  }
}
export function selectedChecks(offers){
  const rules={}
  for(const {kind,change,checked} of offers){
    if(!checked)continue
    if(kind==='must'||kind==='avoid'){
      // Planner arrays include earlier terms, even if they were unchecked.
      rules[kind]=[...(rules[kind]||[]),change[kind].at(-1)]
    }else Object.assign(rules,change)
  }
  return rules
}
