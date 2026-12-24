import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
function wrangler(...args){
 execFileSync(process.platform==='win32'?'npx.cmd':'npx',['--yes','wrangler@4',...args],{stdio:'inherit',shell:process.platform==='win32'})
}
// Private notices go to D1. A public contact is optional.
execFileSync(process.execPath,['scripts/build.mjs'],{stdio:'inherit'})
if(!fs.existsSync('wrangler.json'))fs.copyFileSync('wrangler.template.json','wrangler.json')
if(!fs.readFileSync('wrangler.json','utf8').includes('database_id')){
 wrangler('d1','create','sonarate-db','--binding','DB','--update-config')
}
if(!fs.readFileSync('wrangler.json','utf8').includes('database_id'))throw Error('Check DB binding in wrangler.json')
wrangler('d1','execute','DB','--remote','--file=schema.sql','--yes')
wrangler('deploy')
