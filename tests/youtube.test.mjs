import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {adapter} from '../server/local.mjs'
import {youtubeSearch} from '../server/youtube.mjs'

const a='AbCdEf_12-3',b='zYXwvUT9876',c='12345678901'
const video=(id,changes={})=>({
 id,snippet:{title:'Title '+id,channelTitle:'Channel',liveBroadcastContent:'none'},
 status:{privacyStatus:'public',embeddable:true,uploadStatus:'processed'},
 contentDetails:{duration:'PT3M12S'},...changes
})
function fixture(){
 const sql=new DatabaseSync(':memory:'),db=adapter(sql)
 const calls=[]
 const request=async (url,options)=>{
  const u=new URL(url)
  calls.push({url:u,options})
  assert.equal(u.origin,'https://www.googleapis.com')
  assert.equal(options.headers['X-Goog-Api-Key'],'secret')
  assert.ok(!url.includes('secret'))
  const items=u.pathname.endsWith('/search')?
   [a,b,a,c,'bad'].map(videoId=>({id:{videoId}})):
   [video(c,{status:{privacyStatus:'private',embeddable:true,uploadStatus:'processed'}}),video(b),video(a)]
  return Response.json({items})
 }
 const call=(query,transport=request,env={YOUTUBE_API_KEY:'secret'},ip='192.0.2.1')=>
  youtubeSearch(new Request('https://example.test/api/youtube?'+query,{headers:{'cf-connecting-ip':ip}}),db,env,transport)
 return {sql,db,calls,call}
}

test('search verifies videos and preserves search order with bounded official requests',async()=>{
 const {sql,call,calls}=fixture()
 try{
  const res=await call('q=Some+track')
  assert.equal(res.status,200)
  assert.deepEqual(await res.json(),{items:[a,b].map(videoId=>({videoId,title:'Title '+videoId,channel:'Channel',duration:192}))})
  assert.equal(calls.length,2)
  const search=calls[0].url.searchParams
  for(const [k,v] of Object.entries({type:'video',videoEmbeddable:'true',videoSyndicated:'true',maxResults:'12',q:'Some track'}))assert.equal(search.get(k),v)
  assert.equal(calls[1].url.searchParams.get('id'),[a,b,c].join(','))
  assert.equal(calls[1].url.searchParams.get('part'),'snippet,status,contentDetails')
  const row=sql.prepare('SELECT key FROM community_limits').get()
  assert.match(row.key,/^youtube:[a-f0-9]{64}$/)
 }finally{sql.close()}
})

test('id lookup skips search and rejects unplayable, live and invalid durations',async()=>{
 const {sql,call,calls}=fixture()
 try{
  assert.equal((await (await call('id='+a)).json()).items[0].videoId,a)
  assert.equal(calls.length,1)
  assert.ok(calls[0].url.pathname.endsWith('/videos'))
  for(const change of [
   {snippet:{title:'Live',channelTitle:'C',liveBroadcastContent:'live'}},
   {snippet:{title:'Upcoming',channelTitle:'C',liveBroadcastContent:'upcoming'}},
   {status:{privacyStatus:'public',embeddable:false,uploadStatus:'processed'}},
   {contentDetails:{duration:'PT4H1S'}},{contentDetails:{duration:'PT0S'}},
   {contentDetails:{duration:'invalid'}}
  ]){
   const res=await call('id='+a,async()=>Response.json({items:[video(a,change)]}))
   assert.deepEqual(await res.json(),{items:[]})
  }
  const max=await call('id='+a,async()=>Response.json({items:[video(a,{contentDetails:{duration:'PT4H'}})]}))
  assert.equal((await max.json()).items[0].duration,14400)
 }finally{sql.close()}
})

test('invalid input, missing configuration and upstream failure have safe errors',async()=>{
 const {sql,call,calls}=fixture()
 try{
  for(const query of ['','q=','id=bad','q=a&id='+a,'q=a&q=b','q=a&extra=x','q='+'x'.repeat(151),'q=%00']){
   const res=await call(query)
   assert.equal(res.status,400,query)
   assert.deepEqual(await res.json(),{error:'invalid'})
  }
  const missing=await call('q=test',undefined,{})
  assert.equal(missing.status,503)
  assert.deepEqual(await missing.json(),{error:'unconfigured'})
  assert.equal(calls.length,0)
  for(const request of [async()=>{throw Error('secret')},async()=>new Response('secret',{status:403}),async()=>Response.json({bad:'secret'})]){
   const res=await call('q=test',request)
   assert.equal(res.status,502)
   assert.deepEqual(await res.json(),{error:'unavailable'})
  }
 }finally{sql.close()}
})

test('rate limit is per hashed IP and expires',async()=>{
 const {sql,call}=fixture()
 try{
  for(let i=0;i<30;i++)assert.equal((await call('id='+a)).status,200)
  const limited=await call('id='+a)
  assert.equal(limited.status,429)
  assert.deepEqual(await limited.json(),{error:'limit'})
  assert.equal((await call('id='+a,undefined,undefined,'192.0.2.2')).status,200)
  sql.exec("UPDATE community_limits SET reset=0 WHERE key LIKE 'youtube:%'")
  assert.equal((await call('id='+a)).status,200)
 }finally{sql.close()}
})

test('short cache uses opaque keys and still enforces the limit',async()=>{
 const {sql,call,calls}=fixture()
 const previous=Object.getOwnPropertyDescriptor(globalThis,'caches')
 const entries=new Map()
 Object.defineProperty(globalThis,'caches',{configurable:true,value:{default:{
  match:async key=>entries.get(key.url)?.clone(),
  put:async(key,res)=>{assert.match(key.url,/\/[a-f0-9]{64}$/);assert.match(res.headers.get('cache-control'),/max-age=120/);entries.set(key.url,res)}
 }}})
 try{
  await call('q=private+query')
  await call('q=private+query')
  assert.equal(calls.length,2)
  sql.exec("UPDATE community_limits SET hits=30 WHERE key LIKE 'youtube:%'")
  assert.equal((await call('q=private+query')).status,429)
 }finally{
  if(previous)Object.defineProperty(globalThis,'caches',previous)
  else delete globalThis.caches
  sql.close()
 }
})
