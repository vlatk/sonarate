import {youtubeSearch} from './youtube.mjs'
import {authSchema,auth,current} from './auth.mjs'
import {Rating,validate} from '../src/rating.js'
import {communitySchema,community,communityIsAdmin} from './community.mjs'

export const schema = authSchema + `
CREATE TABLE IF NOT EXISTS notices (
 id TEXT PRIMARY KEY, reply TEXT NOT NULL, message TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS posts (
 id TEXT PRIMARY KEY, owner TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
 kind TEXT NOT NULL, ref TEXT NOT NULL, body TEXT NOT NULL, ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_posts_sort ON posts(ts DESC);
CREATE INDEX IF NOT EXISTS idx_posts_owner ON posts(owner,kind);
CREATE INDEX IF NOT EXISTS idx_posts_ref ON posts(ref);
CREATE TRIGGER IF NOT EXISTS clean_posts AFTER DELETE ON posts BEGIN
 DELETE FROM posts WHERE ref=OLD.id AND kind IN ('comment','like','entry');
END;
CREATE TRIGGER IF NOT EXISTS clean_users BEFORE DELETE ON users BEGIN
 DELETE FROM posts WHERE kind='follow' AND ref=OLD.username;
END;` + communitySchema
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
function check(ok,msg='invalid',status=400){if(!ok)throw Object.assign(Error(msg),{status})}
const str=(v,n=100,required=true)=>{check(typeof v==='string' && (!required||v.trim()) && v.length<=n);return v.trim()}
export function cleanTrack(t){
 check(t && typeof t.id==='string' && /^[a-z0-9-]{1,70}$/.test(t.id) && Number.isFinite(t.duration)&&t.duration>=1&&t.duration<=14400)
 const track={id:t.id,title:str(t.title,140),artist:str(t.artist,140),duration:t.duration,album:str(t.album||'',140,false),art:Math.abs(parseInt(t.art)||0)%12}
 if(t.release!==undefined&&t.release!==''){
  check(typeof t.release==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t.release),'release')
  track.release=t.release.toLowerCase()
 }
 return track
}
export async function makePost(owner,username,post,get){
 const {kind,body:b={},ref=''}=post
 let data={},key=ref
 str(ref,180,false)
 if(kind==='rating'||kind==='entry'){
   const t=cleanTrack(b.track)
   data.track=t
   if(kind==='rating'){
    check(t.id===ref&&Array.isArray(b.segments)&&b.segments.length<=2400&&validate(t.duration,b.segments))
    let stats=new Rating(t.duration,b.segments).stats()
    check(stats.coverage>=.8,'coverage')
    data.segments=b.segments;data.average=stats.average
   }else{
    const list=await get(ref)
    check(list?.kind==='list'&&(list.owner===owner||list.body.editors.includes(username)),'forbidden',403)
    key+=':'+t.id
   }
 }else if(kind==='list'){
   check(Array.isArray(b.editors)&&b.editors.length<=20&&!ref)
   data={name:str(b.name,70),editors:b.editors.map(x=>str(x,32).toLowerCase())}
   key=crypto.randomUUID()
 }else if(kind==='comment'||kind==='like'){
   check((await get(ref))?.kind==='rating','missing',404)
   if(kind==='comment'){data.text=str(b.text,400);key=crypto.randomUUID()}
 }else if(kind==='profile'){
   check(!ref);data.bio=str(b.bio,240,false);data.hue=Math.max(0,Math.min(360,parseInt(b.hue)||0))
  if(b.photo!==undefined){
   check(typeof b.photo==='string'&&b.photo.length<=26000&&
    (b.photo===''||/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(b.photo)&&
     (b.photo.length-'data:image/jpeg;base64,'.length)%4===0),'photo')
   data.photo=b.photo
  }
 }else if(kind==='follow'){
   check(/^[a-z0-9_]{3,32}$/.test(ref)&&ref!==username)
 }else check(false)
 return {id:kind+':'+owner+':'+key,owner,username,kind,ref,body:data,ts:Date.now()}
}
export async function api(req,db,env={}){
 try{
 const u=new URL(req.url),path=u.pathname,post=req.method==='POST'
 check(post||req.method==='GET','method',405)
 if(path==='/api/youtube')return youtubeSearch(req,db,env)
 let b={}
 if(post){
   check(req.headers.get('origin')===u.origin && req.headers.get('content-type')?.split(';')[0]==='application/json','forbidden',403)
   check(Number(req.headers.get('content-length')||0)<128000,'size',413)
   const raw=await req.text();check(raw.length<120000,'size',413)
   try{b=JSON.parse(raw)}catch{check(false)}
   check(b&&typeof b==='object'&&!Array.isArray(b))
 }
 const user=await current(req,db)
 const c=await community(req,db,path,b,user,env);if(c)return c
 const a=await auth(req,db,path,b);if(a)return a
 const q=(s,...args)=>args.length?db.prepare(s).bind(...args):db.prepare(s)
 if(post&&path==='/api/contact'){
   const reply=str(b.reply,160),message=str(b.message,2000)
   check(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(reply))
   const now=Date.now(),key='notice:'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(req.headers.get('cf-connecting-ip')||'local')))).join('-')
   const hits=await q('INSERT INTO auth_limits(key,hits,reset) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN reset<=? THEN 1 ELSE hits+1 END,reset=CASE WHEN reset<=? THEN excluded.reset ELSE reset END RETURNING hits',key,now+3600000,now,now).first()
   check(hits.hits<=5,'limit',429)
   await q('DELETE FROM notices WHERE created<?',now-7776000000).run()
   await q('INSERT INTO notices(id,reply,message,created) VALUES(?,?,?,?)',crypto.randomUUID(),reply,message,now).run()
   return json({ok:true})
 }
 const parse=p=>p&&({...p,body:JSON.parse(p.body)})
 const get=async id=>parse(await q('SELECT * FROM posts WHERE id=?',id).first())
 if(!post&&path==='/api/state'){
   const page=Math.max(0,Math.min(1000,parseInt(u.searchParams.get('page'))||0))
   const rows=(await q('SELECT p.*,u.username FROM posts p JOIN users u ON u.id=p.owner ORDER BY p.ts DESC,p.id LIMIT 151 OFFSET ?',150*page).all()).results
   return json({user:user?{...user,admin:communityIsAdmin(user,env)}:null,posts:rows.slice(0,150).map(parse),more:rows.length>150})
 }
 if(!post&&path==='/api/export'&&user){
  const cloudDrafts=(await q('SELECT track,data,updated FROM community_drafts WHERE owner=? ORDER BY track',user.id).all()).results
   .map(row=>({track:row.track,...JSON.parse(row.data),updated:row.updated}))
  return json({user,posts:(await q('SELECT * FROM posts WHERE owner=?',user.id).all()).results.map(parse),cloudDrafts})
 }
 check(post&&user,'login',401)
 if(path==='/api/remove'){
   const entry=await get(str(b.id,280))
   check(entry&&(entry.owner===user.id||(['entry','comment'].includes(entry.kind)&&(await get(entry.ref))?.owner===user.id)),'forbidden',403)
   await q('DELETE FROM posts WHERE id=?',entry.id).run()
   return json({ok:true})
 }
 check(path==='/api/post','missing',404)
 const p=await makePost(user.id,user.username,b,get)
 if(p.kind==='follow')check(await q('SELECT 1 FROM users WHERE username=?',p.ref).first(),'missing',404)
 await q('INSERT INTO posts(id,owner,kind,ref,body,ts) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,ts=excluded.ts',p.id,p.owner,p.kind,p.ref,JSON.stringify(p.body),p.ts).run()
 return json({post:p})
 }catch(e){if(!e.status)console.error('Sonarate API:',e.message);return json({error:e.status?e.message:'server'},e.status||500)}
}
export default {fetch(req,env){return new URL(req.url).pathname.startsWith('/api/')?api(req,env.DB,env):env.ASSETS.fetch(req)}}

