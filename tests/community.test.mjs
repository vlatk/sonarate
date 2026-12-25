import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {adapter} from '../server/local.mjs'
import {api} from '../server/api.mjs'

function fixture(){
 const sql=new DatabaseSync(':memory:'),db=adapter(sql)
 const env={}
 const origin='https://example.test'
 async function call(path,body,cookie='',status=200,ip='127.0.0.1'){
  const req=new Request(origin+'/api/'+path,{
   method:body===undefined?'GET':'POST',
   headers:{origin,'content-type':'application/json',cookie,'cf-connecting-ip':ip},
   body:body===undefined?undefined:JSON.stringify(body)
  })
  const response=await api(req,db,env)
  const data=await response.json()
  assert.equal(response.status,status,JSON.stringify(data))
  return {...data,cookie:response.headers.get('set-cookie')?.split(';')[0]}
 }
 return {call,env,sql}
}

test('private drafts validate timeline and persist independently',async()=>{
 const {call}=fixture()
 const a=await call('register',{username:'alice',password:'long test password'},'',201)
 const b=await call('register',{username:'bobby',password:'long test password'},'',201)
 const draft={track:{id:'song-1',duration:100},segments:[[0,20,0],[20,50,10]],at:50,value:10}
 await call('draft',draft,'',401)
 const saved=await call('draft',draft,a.cookie)
 assert.deepEqual(saved.draft.segments,draft.segments)
 assert.equal(typeof saved.draft.updated,'number')
 assert.equal((await call('draft?track=song-1',undefined,b.cookie)).draft,null)
 assert.deepEqual((await call('draft?track=song-1',undefined,a.cookie)).draft,saved.draft)
 await call('draft',{...draft,segments:[[0,20,11]]},a.cookie,400)
 await call('draft',{...draft,segments:[[0,20,5],[19,30,2]]},a.cookie,400)
 await call('draft',{...draft,at:101},a.cookie,400)
 await call('draft',{...draft,value:-1},a.cookie,400)
 await call('draft?track=../bad',undefined,a.cookie,400)
})

test('reports, ID-based admin, removal and posting blocks',async()=>{
 const {call,env}=fixture()
 const a=await call('register',{username:'alice',password:'long test password'},'',201)
 const b=await call('register',{username:'bobby',password:'long test password'},'',201)
 const p=(await call('post',{kind:'profile',ref:'',body:{bio:'hello'}},a.cookie)).post
 await call('admin',undefined,a.cookie,403)
 env.ADMIN_USER_ID='alice'
 await call('admin',undefined,a.cookie,403)
 env.ADMIN_USER_ID=b.user.id
 const report=await call('report',{postId:p.id,reason:'Review this'},b.cookie,201)
 await call('report',{postId:p.id,reason:'Again'},b.cookie,409)
 await call('moderate',{action:'remove',id:p.id},a.cookie,403)
 assert.equal((await call('admin',undefined,b.cookie)).reports[0].id,report.id)
 await call('moderate',{action:'block',id:a.user.id,reason:'Review'},b.cookie)
 await call('post',{kind:'profile',ref:'',body:{bio:''}},a.cookie,403)
 await call('moderate',{action:'remove',id:p.id},b.cookie)
 await call('moderate',{action:'resolve',id:report.id},b.cookie)
 await call('moderate',{action:'unblock',id:a.user.id},b.cookie)
 await call('post',{kind:'profile',ref:'',body:{bio:''}},a.cookie)
 assert.equal((await call('admin',undefined,b.cookie)).reports[0].status,'resolved')
})

test('registration and posting limits leave normal public registration available',async()=>{
 const {call,sql}=fixture()
 const a=await call('register',{username:'alice',password:'long test password'},'',201)
 for(let i=0;i<30;i++)await call('post',{kind:'profile',ref:'',body:{bio:''}},a.cookie)
 await call('post',{kind:'profile',ref:'',body:{bio:''}},a.cookie,429)
 sql.exec("UPDATE community_limits SET hits=20 WHERE key LIKE 'register:%'")
 await call('register',{username:'bobby',password:'long test password'},'',429)
 await call('register',{username:'bobby',password:'long test password'},'',201,'192.0.2.1')
})

test('state exposes ID-based admin and export includes only owned cloud drafts',async()=>{
 const {call,env}=fixture()
 const a=await call('register',{username:'alice',password:'long test password'},'',201)
 const b=await call('register',{username:'bobby',password:'long test password'},'',201)
 env.ADMIN_USER_ID=b.user.id
 assert.equal((await call('state',undefined,a.cookie)).user.admin,false)
 assert.equal((await call('state',undefined,b.cookie)).user.admin,true)
 assert.equal((await call('state')).user,null)
 const draft={track:{id:'song-1',duration:30},segments:[[0,10,5]],at:10,value:5}
 const saved=(await call('draft',draft,a.cookie)).draft
 assert.deepEqual((await call('export',undefined,a.cookie)).cloudDrafts,[{track:'song-1',...saved}])
 assert.deepEqual((await call('export',undefined,b.cookie)).cloudDrafts,[])
})

test('draft writes and posts each have a single independent flood limit',async()=>{
 const {call,sql}=fixture()
 const a=await call('register',{username:'alice',password:'long test password'},'',201)
 const draft={track:{id:'song-1',duration:30},segments:[],at:0,value:null}
 await call('draft',draft,a.cookie)
 sql.exec("UPDATE community_limits SET hits=120 WHERE key LIKE 'draft:%'")
 await call('draft',draft,a.cookie,429)
 await call('draft?track=song-1',undefined,a.cookie)
 await call('post',{kind:'profile',ref:'',body:{bio:''}},a.cookie)
 assert.equal(sql.prepare("SELECT count(*) n FROM auth_limits WHERE key LIKE 'post:%'").get().n,0)
 sql.exec("UPDATE community_limits SET reset=0 WHERE key LIKE 'draft:%'")
 await call('draft',draft,a.cookie)
})

test('profile JPEG and MusicBrainz release validation',async()=>{
 const {call}=fixture()
 const a=await call('register',{username:'alice',password:'long test password'},'',201)
 const profile=photo=>({kind:'profile',ref:'',body:{bio:'',photo}})
 const photo='data:image/jpeg;base64,/9j/2Q=='
 assert.equal((await call('post',profile(photo),a.cookie)).post.body.photo,photo)
 assert.equal((await call('post',profile(''),a.cookie)).post.body.photo,'')
 await call('post',profile('data:image/svg+xml;base64,AAAA'),a.cookie,400)
 await call('post',profile('data:image/jpeg;base64,/9j/'+'A'.repeat(26000)),a.cookie,400)
 const track={id:'song-1',title:'Song',artist:'Artist',duration:10,release:'12345678-ABCD-1234-ABCD-123456789ABC'}
 const rating=()=>({kind:'rating',ref:track.id,body:{track,segments:[[0,10,7]]}})
 assert.equal((await call('post',rating(),a.cookie)).post.body.track.release,track.release.toLowerCase())
 track.release='bad'
 await call('post',rating(),a.cookie,400)
})
