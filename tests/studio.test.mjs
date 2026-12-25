import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {videoId,beatClock,distribution} from '../src/studio.js'
import {existsSync} from 'node:fs'

test('YouTube URLs retain only a single video ID and reject unrelated hosts',()=>{
 const id='TESTId_1234'
 for(const base of ['www.youtube.com/watch?v=','youtu.be/','music.youtube.com/watch?v=','youtube.com/shorts/','www.youtube-nocookie.com/embed/']){
  assert.equal(videoId('https://'+base+id+'#fragment'),id)
 }
 for(const url of ['https://youtube.com.example.org/watch?v='+id,'https://youtu.be/'+id+'/more','https://user@youtube.com/watch?v='+id,'https://youtu.be/short','javascript:alert(1)'])assert.equal(videoId(url),'')
})
test('manual pulse follows tap phase and playback after a seek',()=>{
 let beats=0
 const clock=beatClock(()=>beats++)
 assert.equal(clock.tap(0,100),null)
 assert.equal(clock.tap(.6,700),100)
 clock.tick(.8);assert.equal(beats,2)
 clock.tick(1.25);clock.tick(1.3);assert.equal(beats,3)
 clock.tick(110);assert.equal(beats,4)
})
test('profile histogram counts artists and only rated seconds',()=>{
 const d=distribution([0,5.6,10].map(average=>({body:{average,track:{artist:'One'},segments:[[1,3,7],[7,10,3]]}})))
 assert.equal(d.artists,1);assert.equal(d.seconds,15)
 assert.deepEqual(d.buckets,[1,0,0,0,0,0,1,0,0,0,1])
})
test('Pages migrates once over v1, serves concurrent state requests and protects admin',{skip:!existsSync('pages/_worker.js')},async()=>{
 const worker=(await import('../pages/_worker.js')).default
 const sql=new DatabaseSync(':memory:')
 sql.exec("CREATE TABLE sonarate_v1(version INTEGER); CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT NOT NULL UNIQUE,created INTEGER NOT NULL); INSERT INTO users VALUES('test-id','tester',1);")
 let batches=0
 const db={prepare(s){
  const stmt=()=>sql.prepare(s)
  const bind=(...args)=>({first:async()=>stmt().get(...args)??null,run:async()=>stmt().run(...args),all:async()=>({results:stmt().all(...args)})})
  return {bind,...bind()}
 },async batch(stmts){batches++;for(const stmt of stmts)await stmt.run()}}
 const call=path=>worker.fetch(new Request('https://example.test/api/'+path),{DB:db})
 const responses=await Promise.all(Array.from({length:100},()=>call('state')))
 for(const r of responses){assert.equal(r.status,200);assert.deepEqual(await r.json(),{user:null,posts:[],more:false})}
 assert.equal(batches,1)
 assert.equal(sql.prepare('SELECT username FROM users').get().username,'tester')
 assert.equal((await call('admin')).status,401)
 sql.close()
})
