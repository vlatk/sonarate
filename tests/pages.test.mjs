import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
test('Pages worker bootstraps clean database and keeps reports private',{skip:!existsSync('pages/_worker.js')},async()=>{
 const worker=(await import('../pages/_worker.js')).default
 const sql=new DatabaseSync(':memory:')
 function prepare(s){
  const bind=(...args)=>({run:()=>sql.prepare(s).run(...args),first:async()=>sql.prepare(s).get(...args)||null,all:()=>({results:sql.prepare(s).all(...args)})})
  return {...bind(),bind}
 }
 const db={prepare,batch:async stmts=>stmts.map(stmt=>stmt.run())}
 const origin='https://sonarate.example'
 async function req(path,data){return worker.fetch(new Request(origin+'/api/'+path,data?{headers:{'content-type':'application/json',origin},body:JSON.stringify(data),method:'POST'}:{}),{DB:db})}
 assert.equal((await req('me')).status,200)
 assert.equal((await req('register',{username:'testname',password:'only a local test'})).status,201)
 assert.equal((await req('contact',{reply:'case@example.org',message:'private test message'})).status,200)
 assert.ok(!(await (await req('state')).text()).includes('private test message'))
 assert.equal(sql.prepare('SELECT count(*) AS n FROM notices').get().n,1)
})
