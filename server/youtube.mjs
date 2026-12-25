export async function youtubeSearch(req,db,env,request=fetch){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}})
 const fail=(error,status)=>reply({error},status)
 const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(id)
 const url=new URL(req.url),params=url.searchParams
 const query=params.get('q')?.trim(),id=params.get('id')
 if(req.method!=='GET'||url.pathname!=='/api/youtube'||
    [...params.keys()].some(k=>k!=='q'&&k!=='id')||
    params.getAll('q').length+params.getAll('id').length!==1||
    (id!==null?!validId(id):!query||query.length>150||/[\u0000-\u001f\u007f]/.test(query)))
  return fail('invalid',400)
 const key=env?.YOUTUBE_API_KEY
 if(typeof key!=='string'||!key.trim())return fail('unconfigured',503)
 try{
  const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),v=>v.toString(16).padStart(2,'0')).join('')
  const ip=await digest(req.headers.get('cf-connecting-ip')||'local')
  const now=Date.now()
  if(Math.random()<0.05)await db.prepare('DELETE FROM community_limits WHERE reset<=?').bind(now).run()
  const limit=await db.prepare(`INSERT INTO community_limits(key,hits,reset) VALUES(?,1,?)
   ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN reset<=? THEN 1 ELSE hits+1 END,
   reset=CASE WHEN reset<=? THEN excluded.reset ELSE reset END RETURNING hits`)
   .bind('youtube:'+ip,now+60000,now,now).first()
  if(!limit)return fail('unavailable',502)
  if(limit.hits>30)return fail('limit',429)
  const cache=globalThis.caches?.default
  const cacheKey=new Request(url.origin+'/api/cache/youtube/v1/'+await digest(id!==null?'id:'+id:'q:'+query))
  if(cache){
   try{
    const hit=await cache.match(cacheKey)
    if(hit){
     const data=await hit.json()
     if(Array.isArray(data.items))return reply(data)
    }
   }catch{}
  }
  if(query){
   const count=await db.prepare(`INSERT INTO community_limits(key,hits,reset) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN reset<=? THEN 1 ELSE hits+1 END,
    reset=CASE WHEN reset<=? THEN excluded.reset ELSE reset END RETURNING hits`)
    .bind('yt-query:'+ip,now+60000,now,now).first()
   if(count.hits>6)return fail('limit',429)
  }
  const upstream=async (path,params)=>{
   const target=new URL('https://www.googleapis.com/youtube/v3/'+path)
   target.search=new URLSearchParams(params).toString()
   const res=await request(target.toString(),{headers:{'X-Goog-Api-Key':key},signal:AbortSignal.timeout(8000),redirect:'error'})
   if(!res.ok){
    if(res.status===429||res.status===403&&['quotaExceeded','dailyLimitExceeded','rateLimitExceeded'].includes((await res.json()).error?.errors?.[0]?.reason))throw Error('quota')
    throw Error()
   }
   const data=await res.json()
   if(!Array.isArray(data.items))throw Error()
   return data.items
  }
  let ids
  if(id!==null)ids=[id]
  else{
   const found=await upstream('search',{part:'snippet',type:'video',videoEmbeddable:'true',videoSyndicated:'true',maxResults:'12',q:query})
   ids=[...new Set(found.slice(0,12).map(v=>v?.id?.videoId).filter(validId))]
  }
  const items=[]
  if(ids.length){
   const videos=await upstream('videos',{part:'snippet,status,contentDetails',id:ids.join(',')})
   const byId=new Map(videos.slice(0,12).filter(v=>validId(v?.id)).map(v=>[v.id,v]))
   for(const videoId of ids){
    const v=byId.get(videoId),s=v?.snippet,st=v?.status
    if(!s||st?.privacyStatus!=='public'||st.embeddable!==true||
       st.uploadStatus!=='processed'||s.liveBroadcastContent!=='none')continue
    const d=v.contentDetails?.duration
    const m=typeof d==='string'&&/^PT(?:(\d{1,5})H)?(?:(\d{1,5})M)?(?:(\d{1,5})S)?$/.exec(d)
    if(!m)continue
    const duration=Number(m[1]||0)*3600+Number(m[2]||0)*60+Number(m[3]||0)
    if(duration<1||duration>14400||typeof s.title!=='string'||!s.title.trim()||
       typeof s.channelTitle!=='string'||!s.channelTitle.trim())continue
    items.push({videoId,title:s.title.trim().slice(0,300),channel:s.channelTitle.trim().slice(0,200),duration})
   }
  }
  const data={items}
  if(cache){
   try{await cache.put(cacheKey,Response.json(data,{headers:{'Cache-Control':'public, max-age=120'}}))}catch{}
  }
  return reply(data)
 }catch(e){return e.message==='quota'?fail('quota',429):fail('unavailable',502)}
}
