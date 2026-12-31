// SPDX-License-Identifier: MIT
import { teach } from '/engine/teach.mjs'

import { teachGpu } from '/engine/gpu-teach.mjs'

self.onmessage = async ({data}) => {
  const reply=payload=>self.postMessage(Number.isSafeInteger(data?.id)?{id:data.id,...payload}:payload)
  try {
    const emit = data?.progress === true ? ({step,total,mode,accuracy,epoch,correct,known,unknown}) =>
      reply({progress:{step,total,mode,accuracy,epoch,correct,validationRows:known+unknown}}) : undefined
    reply(data?.gpu===true?await teachGpu(data.rows,emit):teach(data?.rows, emit))
  } catch (err) {
    reply({error:err.message || 'Could not train this model.'})
  }
}
