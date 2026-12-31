// SPDX-License-Identifier: MIT
// Dedicated private desktop session. Do not activate agents during a tool run.
process.env.SPYRM_LOCAL_TOOLS='1'
process.env.SPYRM_AUTONOMY='0'
const {main}=await import('../desktop/start.mjs')
main().catch(()=>{console.error('Could not open the private desktop workspace. Close other Spyrm desktop sessions first.');process.exitCode=1})
