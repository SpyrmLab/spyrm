// SPDX-License-Identifier: MIT
import {join} from 'node:path'
// Print a mergeable VS Code config, never replace the user's settings.
console.log(JSON.stringify({servers:{spyrm:{
  type:'stdio',command:process.execPath,args:[join(import.meta.dirname,'mcp.mjs')]
}}},null,2))
