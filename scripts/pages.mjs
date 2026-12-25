import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {schema} from '../server/api.mjs'
const unwrap=f=>fs.readFileSync(f,'utf8').replace(/^import .*$/gm,'').replace(/^export default .*/gm,'').replace(/^export /gm,'')
const statements=schema.trim().split(/;\s*(?=CREATE |$)/).filter(Boolean)
if(statements.some(x=>!/^CREATE (?:INDEX|TABLE|TRIGGER) IF NOT EXISTS/.test(x)))throw Error('Check migration')
const code=[unwrap('src/rating.js'),unwrap('server/auth.mjs'),unwrap('server/community.mjs'),unwrap('server/youtube.mjs'),unwrap('server/api.mjs'),
'const initSQL='+JSON.stringify(statements)+';',
`let ready
export default {
 async fetch(req,env){
  const u=new URL(req.url)
  if(!u.pathname.startsWith('/api/'))return env.ASSETS.fetch(req)
  if(!env.DB)return Response.json({error:'Database not configured'},{status:503})
  if(!ready)ready=env.DB.prepare("SELECT name FROM sqlite_master WHERE name='sonarate_v2'").first().then(async row=>{
    if(!row)await env.DB.batch([...initSQL, 'CREATE TABLE IF NOT EXISTS sonarate_v2 (version INTEGER)'].map(s=>env.DB.prepare(s)))
  }).catch(e=>{ready=null;throw e})
  await ready
  return api(req,env.DB,env)
 }
}`].join('\n')
fs.mkdirSync('pages',{recursive:true})
fs.cpSync('dist','pages',{recursive:true})
fs.writeFileSync('pages/_worker.js',code)
fs.rmSync('Sonarate-Pages.zip',{force:true})
execFileSync('zip',['-qr','../Sonarate-Pages.zip','.'],{cwd:'pages'})
console.log('Cloudflare Pages bundle ready')
