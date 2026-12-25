import {DatabaseSync} from 'node:sqlite'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {api,schema} from './api.mjs'
import {fileURLToPath} from 'node:url'
export function adapter(sql){
 sql.exec('PRAGMA foreign_keys=ON;'+schema)
 return {prepare(s){
 const stmt=sql.prepare(s)
 const bind=(...args)=>({first:async()=>stmt.get(...args)??null,run:async()=>stmt.run(...args),all:async()=>({results:stmt.all(...args)})})
 return {bind,...bind()}
 }}
}
export async function serve(req,db,env=process.env){
 const u=new URL(req.url)
 if(u.pathname.startsWith('/api/'))return api(req,db,env)
 let name=u.pathname==='/'?'index.html':u.pathname.slice(1)
 if(!/^[a-zA-Z0-9_-]+\.(js|html|css|txt|zip)$/.test(name))return new Response('',{status:404})
 const type={js:'text/javascript',css:'text/css',html:'text/html',txt:'text/plain',zip:'application/zip'}[name.split('.').pop()]
 try{return new Response(await readFile(new URL('../dist/'+name,import.meta.url)),{headers:{'content-type':type+'; charset=utf-8','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'}})}catch{return new Response('Run npm run build',{status:404})}
}
if(fileURLToPath(import.meta.url)===process.argv[1]){
 const db=adapter(new DatabaseSync('sonarate.sqlite')),port=Number(process.env.PORT||4188)
 createServer(async(incoming,res)=>{
 try{
 if(!['127.0.0.1:'+port,'localhost:'+port].includes(incoming.headers.host)){res.writeHead(403);res.end();return}
 const chunks=[];let size=0
 for await(const buf of incoming){size+=buf.length;if(size>128000){res.writeHead(413);res.end();return}chunks.push(buf)}
 const req=new Request('http://'+incoming.headers.host+incoming.url,{method:incoming.method,headers:{...incoming.headers,'cf-connecting-ip':'127.0.0.1'},body:size?Buffer.concat(chunks):undefined})
 const out=await serve(req,db)
 res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()))
 }catch{res.writeHead(500);res.end('Request failed')}
 }).listen(port,'127.0.0.1',()=>console.log('Sonarate → http://127.0.0.1:'+port))
}
