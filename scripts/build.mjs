import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {schema} from '../server/api.mjs'
const read=f=>fs.readFileSync(f,'utf8')
fs.mkdirSync('dist',{recursive:true})
fs.cpSync('public','dist',{recursive:true})
fs.cpSync('src','dist',{recursive:true})
const contact=process.env.SONARATE_CONTACT||''
if(contact&&!/^[\p{L}\p{M}0-9 .@_+,-]{3,160}$/u.test(contact))throw Error('Use plain operator name and email')
if(contact)fs.writeFileSync('dist/legal.js',read('src/legal.js').replace('__OPERATOR_CONTACT__',contact))
fs.writeFileSync('schema.sql',schema)
fs.copyFileSync('LICENSE','dist/LICENSE.txt')
const files=['src','server','public','scripts','tests','.gitignore','package.json','schema.sql','LICENSE','README.md','wrangler.template.json','Start.command','Start.cmd','AGENTS.md','ROADMAP.md','CHANGELOG.md','SECURITY.md','CONTRIBUTING.md','.github/workflows'].filter(f=>fs.existsSync(f))
fs.rmSync('dist/source.zip',{force:true})
if(process.platform==='win32')execFileSync('tar',['-a','-cf','dist/source.zip',...files])
else execFileSync('zip',['-qr','dist/source.zip',...files])
const entry=read('public/index.html')
const modules=['icons','rating','ttml','lyrics','library','art','legal','catalog','providers','pulse','studio','youtube','app']
// Version the entire module graph together, including nested imports.
const assets=fs.readdirSync('src').filter(f=>/\.(js|css)$/.test(f)).sort()
const digest=createHash('sha256').update(entry)
for(const name of assets)digest.update(name).update(read('dist/'+name))
const version=digest.digest('hex').slice(0,16)
fs.writeFileSync('dist/index.html',entry.replace(/((?:src|href)="\.\/[\w-]+\.(?:js|css))"/g,'$1?v='+version+'"'))
for(const name of assets.filter(n=>n.endsWith('.js'))){
 const path='dist/'+name
 fs.writeFileSync(path,read(path).replace(/^(import .*? from '\.\/[\w-]+\.js)'/gm,"$1?v="+version+"'"))
}
let all=''
for(const m of modules){
 const js=read('src/'+m+'.js')
 const names=[...js.matchAll(/^export (?:async )?(?:class|function|const) (\w+)/gm)].map(x=>x[1]).join(',')
 const src=js.replace(/^import .*$/gm,'').replace(/^export /gm,'')
 all+=(names?'const {'+names+'}=':';')+'(()=>{\n'+src+'\nreturn {'+names+'}})();\n'
}
new Function(all)
fs.writeFileSync('Sonarate.html',entry.replace(/<link rel="stylesheet".+<\/head>/,()=>'<style>'+read('src/lyrics.css')+read('src/style.css')+read('src/pulse.css')+read('src/studio.css')+'</style></head>').replace(/<script type="module".+<\/script>/,()=>'<script>\n'+all+'\n</script>')+'\n<!--'+read('public/icons-license.txt').replaceAll('--','—')+'-->')
console.log('Built dist/, schema.sql and Sonarate.html')
