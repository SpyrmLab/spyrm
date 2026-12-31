// SPDX-License-Identifier: MIT
import {buildShapes} from './echo-shape.mjs'
import {lightPixels} from './echo-glass.mjs'
const pixels=lightPixels()
const {shapes,transfer}=buildShapes()
postMessage({shapes,pixels},[...transfer,pixels.buffer])
close()
