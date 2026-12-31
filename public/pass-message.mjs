// SPDX-License-Identifier: MIT
// Use the same fixed text on both sides. The wallet never signs server-supplied prose.
export function message(origin,policy,{address,nonce,issued,preference}){
  const {chainId,token,week,snapshot,minimum}=policy
  const statement='Request one public Spyrm Tool router experiment for the week of '+week+
    ' UTC. Minimum '+minimum+' tokens at '+token+' on block '+snapshot+
    '. Strategy '+preference+'. No transfer or approval.'
  return [
    new URL(origin).host+' wants you to sign in with your Ethereum account:',
    address,'',statement,'','URI: '+origin+'/pass.html','Version: 1',
    'Chain ID: '+chainId,'Nonce: '+nonce,'Issued At: '+new Date(issued).toISOString(),
    'Expiration Time: '+new Date(issued+180000).toISOString()
  ].join('\n')
}
