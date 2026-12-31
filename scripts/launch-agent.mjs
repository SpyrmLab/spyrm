// SPDX-License-Identifier: MIT
// Print the per-user service definition. This script does not install it.
import {homedir} from 'node:os'
import {resolve,join} from 'node:path'
import {existsSync,realpathSync} from 'node:fs'

const root=resolve(import.meta.dirname,'..')
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const binary=['/opt/homebrew/bin/node','/usr/local/bin/node'].find(p=>existsSync(p)&&realpathSync(p)===realpathSync(process.execPath))||process.execPath
const path=['/opt/homebrew/bin','/usr/local/bin','/usr/bin','/bin','/usr/sbin','/sbin'].join(':')
console.log(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>org.spyrm.studio</string>
<key>ProgramArguments</key><array><string>${escape(binary)}</string><string>${escape(join(root,'server.mjs'))}</string></array>
<key>EnvironmentVariables</key><dict>
  <key>PATH</key><string>${path}</string>
  <key>PORT</key><string>4937</string>
  <key>SPYRM_MANAGED</key><string>1</string>
</dict>
<key>KeepAlive</key><true/>
<key>RunAtLoad</key><true/>
<key>ThrottleInterval</key><integer>15</integer>
<key>Nice</key><integer>5</integer>
<key>StandardOutPath</key><string>${escape(join(homedir(),'Library/Logs/org.spyrm.studio.log'))}</string>
<key>StandardErrorPath</key><string>${escape(join(homedir(),'Library/Logs/org.spyrm.studio.log'))}</string>
</dict></plist>`)
