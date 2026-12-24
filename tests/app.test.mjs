import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {adapter,serve} from '../server/local.mjs'
import {parseLyrics} from '../src/lyrics.js'
import {demoText,trackId,readTags} from '../src/library.js'
import {curve} from '../src/rating.js'
const origin='https://sonarate.example'
const db=adapter(new DatabaseSync(':memory:'))
async function call(path,b,cookie='',status=200,from=origin){
 const res=await serve(new Request(origin+'/api/'+path,{method:b?'POST':'GET',headers:{origin:from,'content-type':'application/json',cookie},body:b?JSON.stringify(b):undefined}),db)
 const data=await res.json()
 assert.equal(res.status,status,JSON.stringify(data).slice(0,200))
 return {...data,cookie:res.headers.get('set-cookie')?.split(';')[0]}
}
test('community actions with two independent sessions',async()=>{
 const password='For testing only 4321'
 const a=await call('register',{username:'alice',password},'',201)
 const b=await call('register',{username:'bobby',password},'',201)
 const post=(u,kind,ref,body,status)=>call('post',{kind,ref,body},u.cookie,status)
 const t={title:'Test Track',artist:'Test',duration:90};t.id=trackId(t)
 await call('post',{},'',401)
 await call('post',{},a.cookie,403,'https://other.invalid')
 await post(a,'rating',t.id,{track:t,segments:[[0,50,5]]},400)
 await post(a,'rating',t.id,{track:t,segments:[[0,90,11]]},400)
 const r=await post(a,'rating',t.id,{track:t,segments:[[0,30,4],[30,90,8]]})
 assert.equal(r.post.body.average.toFixed(1),'6.7')
 await post(a,'rating',t.id,{track:t,segments:[[0,90,8]]})
 await post(b,'rating',t.id,{track:t,segments:[[0,90,6]]})
 await post(b,'like',r.post.id,{})
 await post(b,'comment',r.post.id,{text:'Hello'})
 await post(b,'follow','alice',{})
 await post(b,'profile','',{bio:'Testing'})
 const list=(await post(a,'list','',{name:'Our songs',editors:['bobby']})).post
 await post(b,'entry',list.id,{track:t})
 const priv=(await post(a,'list','',{name:'Restricted',editors:[]})).post
 await post(b,'entry',priv.id,{track:t},403)
 await call('remove',{id:r.post.id},b.cookie,403)
 const state=await call('state')
 assert.equal(state.posts.filter(p=>p.kind==='rating').length,2)
 assert.equal(JSON.stringify(state).includes(password),false)
 assert.equal((await call('export',null,b.cookie)).posts.length,6)
 await call('delete-account',{oldPassword:password},a.cookie)
 const after=await call('state')
 assert.deepEqual(after.posts.map(p=>p.kind).sort(),['profile','rating'])
 assert.equal((await call('me',null,a.cookie)).user,null)
})
test('reader distinguishes line sync, word sync and plain text',()=>{
 const l=parseLyrics(demoText)
 assert.equal(l.lines[1].words.length,0)
 assert.equal(l.lines.find(r=>r.time===68).words[0].time,68)
 assert.equal(parseLyrics('[00:12.34]x').lines[0].time,12.34)
 assert.equal(parseLyrics('unsynced').timed,false)
 assert.equal(parseLyrics('[00:01.00][00:13.00]x').lines.length,2)
 assert.deepEqual(curve(100,[[0,50,0],[75,100,10]],4),[0,0,null,10])
})
test('reads text from a user file ID3 header',async()=>{
 const file=new Blob([new Uint8Array([73,68,51,3,0,0,0,0,0,14,84,73,84,50,0,0,0,4,0,0,3,65,66,67])])
 assert.equal((await readTags(file)).title,'ABC')
})
