export const demos=[
 {id:'demo-1',title:'Afterglow',artist:'Nova Lane',album:'Horizon',duration:222,art:0},
 {id:'demo-2',title:'Lunar Waves',artist:'Echo Vale',album:'Orbit',duration:197,art:1},
 {id:'demo-3',title:'Slow Motion',artist:'Vesper Bloom',album:'Rose',duration:246,art:2},
 {id:'demo-4',title:'Violet Hours',artist:'Nova Lane',album:'Horizon',duration:203,art:3}
]
// Original sample text to demonstrate the reader without audio or third-party lyrics.
export const demoText=`[00:00.00]Out on the last train
[00:08.00]Watching the streets fade
[00:16.00]We took the long way
[00:24.00]Over the bridge
[00:32.00]Somewhere past the city
[00:38.00]Where the river bends
[00:44.00]I saw your reflection
[00:50.00]In the window again
[00:56.00]The sky turns to amber
[01:02.00]And time moves slow
[01:08.00]<01:08.00>We're <01:09.50>lost <01:10.50>in <01:11.00>the <01:12.00>afterglow<01:15.00>
[01:16.00]Hold on a little longer
[01:23.00]Before we let it go
[01:30.00]Before the morning comes
[01:37.00]Over the ridge
[01:44.00]I trace the horizon
[01:50.00]With my fingertips
[01:58.00]Somewhere past the city
[02:05.00]Where the river bends
[02:12.00]I saw your reflection
[02:19.00]In the window again
[02:26.00]The sky turns to amber
[02:34.00]And time moves slow
[02:42.00]We're lost in the afterglow
[02:50.00]Hold on a little longer
[02:58.00]Before we let it go
[03:06.00]Before the morning comes
[03:14.00]Stay here in the quiet
[03:22.00]No need to hurry home
[03:30.00]We're still in the afterglow
[03:39.00]`
export function trackId(t){
 const s=[t.artist,t.title,Math.round(t.duration)].join('|').toLowerCase().normalize('NFC')
 let a=5381,b=7;for(const x of s){a=Math.imul(a,33)^x.codePointAt(0);b=Math.imul(b,31)+x.codePointAt(0)|0}
 return 'local-'+(a>>>0).toString(36)+'-'+(b>>>0).toString(36)
}
export async function readTags(file){
 const bytes=new Uint8Array(await file.slice(0,6000000).arrayBuffer())
 const asc=b=>new TextDecoder('latin1').decode(b),asInt=(b,m)=>b.reduce((a,x)=>a*m+x,0)
 const tags={}
 if(asc(bytes.slice(0,3))!=='ID3'||![3,4].includes(bytes[3]))return tags
 let pos=10
 while(pos+10<bytes.length){
  const type=asc(bytes.slice(pos,pos+4)),len=asInt(bytes.slice(pos+4,pos+8),bytes[3]===4?128:256)
  if(!/^[A-Z0-9]{4}$/.test(type)||!len||pos+10+len>bytes.length)break
  const p=bytes.subarray(pos+10,pos+10+len);pos+=10+len
  const key={TIT2:'title',TPE1:'artist',TALB:'album'}[type]
  if(key&&p[0]<=3)tags[key]=new TextDecoder(['windows-1252',p[1]===254?'utf-16be':'utf-16le','utf-16be','utf-8'][p[0]]).decode(p.slice(1)).replaceAll('\0','').trim().slice(0,140)
  if(type==='USLT'&&p.length>6&&p[0]<=3){
    const step=p[0]===1||p[0]===2?2:1
    let i=4;while(i<p.length&&(p[i]||(step===2&&p[i+1])))i+=step
    i+=step
    const enc=['windows-1252',p[i]===254?'utf-16be':'utf-16le','utf-16be','utf-8'][p[0]]
    tags.lyrics=new TextDecoder(enc).decode(p.slice(i)).replaceAll('\0','').trim().slice(0,200000)
  }
  if(type==='APIC'){
   let i=p.indexOf(0,1)+2;if(i<3)continue
   const step=p[0]===1||p[0]===2?2:1
   while(i<p.length&&(p[i]||(step===2&&p[i+1])))i+=step
   i+=step
   if(p[i]===255||p[i]===137) tags.image=new Blob([p.slice(i)],{type:p[i]===137?'image/png':'image/jpeg'})
  }
 }
 return tags
}
export function localFile(id,value){
 return new Promise((resolve,reject)=>{
  const conn=indexedDB.open('sonarate-media',1)
  conn.onupgradeneeded=()=>conn.result.createObjectStore('files')
  conn.onerror=()=>reject(conn.error)
  conn.onsuccess=()=>{
   const db=conn.result, tx=db.transaction('files',value===undefined?'readonly':'readwrite'), store=tx.objectStore('files')
   const r=value===undefined?store.get(id):value===null?store.delete(id):store.put(value,id)
   tx.oncomplete=()=>{resolve(r.result);db.close()};tx.onabort=()=>reject(tx.error)
  }
 })
}
export async function theme(url){
 const img=new Image();img.src=url;await img.decode()
 const can=document.createElement('canvas');can.width=can.height=20
 const ctx=can.getContext('2d');ctx.drawImage(img,0,0,20,20)
 let best=0,color='#ff9b48',data=ctx.getImageData(0,0,20,20).data
 for(let i=0;i<data.length;i+=4){
  const rgb=data.slice(i,i+3),v=Math.max(...rgb),lo=Math.min(...rgb),s=v-lo-Math.abs(205-v)
  if(s>best){best=s;color='#'+Array.from(rgb,x=>Math.min(255,Math.round(68+183*x/v)).toString(16).padStart(2,'0')).join('')}
 }return color
}
