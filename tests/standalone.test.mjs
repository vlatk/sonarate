import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import vm from 'node:vm'
import {serve,adapter} from '../server/local.mjs'
import {DatabaseSync} from 'node:sqlite'

test('built files, license and server route isolation',{skip:!existsSync('dist/index.html')},async()=>{
 const db=adapter(new DatabaseSync(':memory:'))
 for(const [path,status] of [['',200],['app.js',200],['style.css',200],['source.zip',200],['LICENSE.txt',200],['api/me',200],['server/auth.mjs',404],['sonarate.sqlite',404]]){
 const r=await serve(new Request('https://example.org/'+path),db);assert.equal(r.status,status)
 }
})
test('bundled HTML initializes, switches tracks and languages, and seeks in a DOM test double',{skip:!existsSync('Sonarate.html')},async()=>{
 const html=readFileSync('Sonarate.html','utf8')
 const script=html.split('<script>')[1].split('</script>')[0]
 assert.ok(!script.includes('type="module"'))
 const noop=()=>{},nodes=new Map(),storage=new Map(),events={},listeners={}
 const ctx=new Proxy({createRadialGradient:()=>({addColorStop:noop}),getImageData:()=>({data:new Uint8Array(4)})},{get:(t,k)=>t[k]||noop})
 const element=()=>({style:{setProperty:noop},dataset:{},children:[],classList:{add:noop,toggle:noop,remove:noop},setAttribute:noop,insertAdjacentHTML:noop,append:noop,remove:noop,replaceChildren:noop,addEventListener:noop,removeEventListener:noop,querySelector:find,querySelectorAll:()=>[],getContext:()=>ctx,toDataURL:()=>'data:image/jpeg;base64,',close:noop,showModal:noop})
 function find(s){if(!nodes.has(s))nodes.set(s,element());return nodes.get(s)}
 const document={documentElement:element(),querySelector:find,querySelectorAll:()=>[],createElement:element,addEventListener:(k,cb)=>events[k]=cb,removeEventListener:noop}
 const env={document,clearTimeout:noop,setTimeout:noop,matchMedia:()=>({matches:false}),localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},location:{protocol:'file:',hash:''},scrollTo:noop,history:{replaceState:noop},requestAnimationFrame:noop,cancelAnimationFrame:noop,addEventListener:(k,v)=>listeners[k]=v,setInterval:noop,Audio:class{addEventListener(){}pause(){}removeAttribute(){}load(){}},performance}
 vm.runInNewContext(script,env)
 await new Promise(r=>setImmediate(r))
 assert.match(find('#view').innerHTML,/Afterglow/)
 assert.match(find('#bar').innerHTML,/Студия/)
 assert.equal(find('#score').textContent,'7.5')
 const click=async cmd=>events.click({target:{closest:()=>({dataset:{do:cmd}})}})
 await click('lang')
 assert.match(find('#bar').innerHTML,/Studio/)
 await click('next')
 assert.match(find('#view').innerHTML,/Lunar Waves/)
 assert.equal(find('#score').textContent,'–')
 find('#seek').oninput({target:{value:'30'}})
 assert.equal(find('#at').textContent,'0:30')
 env.location.hash='#hot';listeners.hashchange()
 assert.match(find('#view').innerHTML,/Hot songs/)
})

test('entry styles, scripts and nested imports share a build version',{skip:!existsSync('dist/index.html')},()=>{
 const entry=readFileSync('dist/index.html','utf8')
 const version=entry.match(/app\.js\?v=([a-f0-9]{16})"/)?.[1]
 assert.ok(version)
 for(const url of entry.matchAll(/(?:src|href)="(\.\/[^"]+)"/g))assert.ok(url[1].endsWith('?v='+version))
 for(const script of ['app','providers','lyrics']){
  const imports=[...readFileSync('dist/'+script+'.js','utf8').matchAll(/^import .*? from '([^']+)'/gm)]
  assert.ok(imports.length)
  for(const [,url] of imports)assert.ok(url.endsWith('?v='+version))
 }
})
