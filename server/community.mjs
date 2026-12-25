import {validate} from '../src/rating.js'

export const communitySchema = `
CREATE TABLE IF NOT EXISTS community_drafts (
 owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 track TEXT NOT NULL, data TEXT NOT NULL, updated INTEGER NOT NULL,
 PRIMARY KEY(owner,track)
);
CREATE TABLE IF NOT EXISTS community_reports (
 id TEXT PRIMARY KEY, post_id TEXT NOT NULL, reporter TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reason TEXT NOT NULL, created INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open',
 UNIQUE(post_id,reporter)
);
CREATE INDEX IF NOT EXISTS idx_community_reports_created ON community_reports(created DESC);
CREATE TABLE IF NOT EXISTS community_blocks (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 reason TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS community_limits (
 key TEXT PRIMARY KEY, hits INTEGER NOT NULL, reset INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_community_limits_reset ON community_limits(reset);
`

export function communityIsAdmin(user,env){
 return !!user?.id && typeof env?.ADMIN_USER_ID==='string' && !!env.ADMIN_USER_ID && user.id===env.ADMIN_USER_ID
}

export async function community(req,db,path,b,user,env){
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
 const fail=(status,message)=>reply({error:message},status)
 const q=(sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql)
 const method=req.method
 const isAdmin=communityIsAdmin(user,env)
 const routes=['/api/draft','/api/report','/api/admin','/api/moderate']
 const registration=path==='/api/register' && method==='POST'
 const posting=path==='/api/post' && method==='POST'
 if(!routes.includes(path)&&!registration&&!posting)return null
 if(method==='POST'){
  const url=new URL(req.url)
  if(req.headers.get('origin')!==url.origin || req.headers.get('content-type')?.split(';')[0]!=='application/json')
   return fail(403,'forbidden')
 }
 if(routes.includes(path)&&!['GET','POST'].includes(method))return fail(405,'method')
 if(!registration&&!user)return fail(401,'login')
 const now=Date.now()
 const limit=async(key,max,window)=>{
  if(Math.random()<0.05)await q('DELETE FROM community_limits WHERE reset<=?',now).run()
  const row=await q(`INSERT INTO community_limits(key,hits,reset) VALUES(?,1,?)
   ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN reset<=? THEN 1 ELSE hits+1 END,
   reset=CASE WHEN reset<=? THEN excluded.reset ELSE reset END RETURNING hits`,
   key,now+window,now,now).first()
  return row.hits<=max
 }
 const hashed=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('')
 if(registration){
  const ip=await hashed(req.headers.get('cf-connecting-ip')||'local')
  if(!await limit('register:'+ip,20,900000))return fail(429,'limit')
  return null
 }
 if(posting){
  if(await q('SELECT 1 FROM community_blocks WHERE user_id=?',user.id).first())return fail(403,'posting blocked')
  if(!await limit('post:'+user.id,30,60000))return fail(429,'limit')
  return null
 }
 if(path==='/api/draft'){
  if(method==='GET'){
   const track=new URL(req.url).searchParams.get('track')
   if(!track||!/^[a-z0-9-]{1,70}$/.test(track))return fail(400,'track')
   const row=await q('SELECT data,updated FROM community_drafts WHERE owner=? AND track=?',user.id,track).first()
   return reply({draft:row?{...JSON.parse(row.data),updated:row.updated}:null})
  }
  if(b.owner!==undefined&&b.owner!==user.id)return fail(403,'forbidden')
  const track=b?.track, duration=track?.duration
  if(!track||typeof track.id!=='string'||!/^[a-z0-9-]{1,70}$/.test(track.id)||
    !Number.isFinite(duration)||duration<1||duration>14400||
    !Array.isArray(b.segments)||b.segments.length>2400||!validate(duration,b.segments)||
    !Number.isFinite(b.at)||b.at<0||b.at>duration||
    !(b.value===null||(Number.isInteger(b.value)&&b.value>=0&&b.value<=10)))return fail(400,'draft')
  if(!await limit('draft:'+user.id,120,60000))return fail(429,'limit')
  const data={segments:b.segments,at:b.at,value:b.value,duration}
  await q(`INSERT INTO community_drafts(owner,track,data,updated) VALUES(?,?,?,?)
   ON CONFLICT(owner,track) DO UPDATE SET data=excluded.data,updated=excluded.updated`,
   user.id,track.id,JSON.stringify(data),now).run()
  return reply({draft:{...data,updated:now}})
 }
 if(path==='/api/report'){
  if(method!=='POST')return fail(405,'method')
  if(typeof b?.postId!=='string'||!b.postId||b.postId.length>280||
     typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>1000)return fail(400,'report')
  if(!await q('SELECT 1 FROM posts WHERE id=?',b.postId).first())return fail(404,'missing')
  if(!await limit('report:'+user.id,20,3600000))return fail(429,'limit')
  const id=crypto.randomUUID()
  const inserted=await q(`INSERT INTO community_reports(id,post_id,reporter,reason,created)
   VALUES(?,?,?,?,?) ON CONFLICT(post_id,reporter) DO NOTHING RETURNING id`,
   id,b.postId,user.id,b.reason.trim(),now).first()
  return inserted?reply({ok:true,id},201):fail(409,'already reported')
 }
 if(!isAdmin)return fail(403,'forbidden')
 if(path==='/api/admin'){
  if(method!=='GET')return fail(405,'method')
  const reports=(await q(`SELECT r.*,p.owner,p.kind,p.body FROM community_reports r
   LEFT JOIN posts p ON p.id=r.post_id ORDER BY r.created DESC LIMIT 200`).all()).results
  const notices=(await q('SELECT * FROM notices ORDER BY created DESC LIMIT 200').all()).results
  const blocks=(await q('SELECT * FROM community_blocks ORDER BY created DESC LIMIT 200').all()).results
  return reply({reports,notices,blocks})
 }
 if(method!=='POST')return fail(405,'method')
 if(typeof b?.id!=='string'||!b.id||b.id.length>280)return fail(400,'id')
 if(b.action==='remove'){
  const removed=await q('DELETE FROM posts WHERE id=? RETURNING id',b.id).first()
  return removed?reply({ok:true}):fail(404,'missing')
 }
 if(b.action==='resolve'||b.action==='dismiss'){
  const changed=await q('UPDATE community_reports SET status=? WHERE id=? RETURNING id',
   b.action==='resolve'?'resolved':'dismissed',b.id).first()
  return changed?reply({ok:true}):fail(404,'missing')
 }
 if(b.action==='delete-notice'){
  const removed=await q('DELETE FROM notices WHERE id=? RETURNING id',b.id).first()
  return removed?reply({ok:true}):fail(404,'missing')
 }
 if(b.action==='block'){
  if(b.id===user.id)return fail(400,'cannot block self')
  if(b.reason!==undefined&&(typeof b.reason!=='string'||b.reason.length>1000))return fail(400,'reason')
  if(!await q('SELECT 1 FROM users WHERE id=?',b.id).first())return fail(404,'missing')
  await q(`INSERT INTO community_blocks(user_id,reason,created) VALUES(?,?,?)
   ON CONFLICT(user_id) DO UPDATE SET reason=excluded.reason,created=excluded.created`,
   b.id,b.reason||'',now).run()
  return reply({ok:true})
 }
 if(b.action==='unblock'){
  await q('DELETE FROM community_blocks WHERE user_id=?',b.id).run()
  return reply({ok:true})
 }
 return fail(400,'action')
}
