export function videoId(value){
 try{
  const url=new URL(value)
  if(url.protocol!=='https:'||url.port||url.username||url.password)return ''
  const host=url.hostname.replace(/^www\./,'')
  const id=host==='youtu.be'?url.pathname.slice(1):
    ['youtube.com','m.youtube.com','music.youtube.com','youtube-nocookie.com'].includes(host)?
      (url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)\/?$/)?.[1]):''
  return /^[a-zA-Z0-9_-]{11}$/.test(id)?id:''
 }catch{return ''}
}

export function beatClock(emit){
 let taps=[],period=.5,origin=0,previous=-1
 return {
  reset(bpm=120){taps=[];origin=0;period=60/bpm;previous=-1},
  tap(at,now){
   const delta=now-taps.at(-1)
   if(delta>1600||delta<220)taps=[]
   taps.push(now);taps=taps.slice(-7)
   if(taps.length>1)period=(now-taps[0])/(taps.length-1)/1000
   origin=at;previous=0;emit()
   return taps.length>1?Math.round(60/period):null
  },
  tick(at){
   const n=Math.floor((at-origin)/period)
   if(n!==previous){emit();previous=n}
  }
 }
}

export async function thumbnail(file){
 if(!file || file.size>10*1024*1024||!/^image\/(?:png|jpeg|webp)$/.test(file.type))throw Error('JPEG, PNG, WebP · 10 MB')
 const img=await createImageBitmap(file)
 try{
  const canvas=document.createElement('canvas'),s=Math.min(img.width,img.height)
  canvas.width=canvas.height=144
  canvas.getContext('2d').drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,0,0,144,144)
  for(const quality of [.84,.65,.42]){
   const data=canvas.toDataURL('image/jpeg',quality)
   if(data.length<26000)return data
  }
  throw Error('Image too large')
 }finally{img.close()}
}

export function distribution(ratings){
 const buckets=Array(11).fill(0)
 for(const p of ratings)buckets[Math.round(p.body.average)]++
 return {buckets,seconds:ratings.reduce((sum,p)=>sum+p.body.segments.reduce((s,[a,b])=>s+b-a,0),0),
  artists:new Set(ratings.map(p=>p.body.track.artist.toLowerCase())).size}
}
