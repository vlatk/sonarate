// IDs in the ratings API use lowercase ASCII. Encode the case-sensitive video ID losslessly.
export function youtubeTrack(item){
 const {videoId,title,channel,duration}=item
 if(!/^[a-zA-Z0-9_-]{11}$/.test(videoId)||!Number.isFinite(duration)||duration<1||duration>14400)throw Error('Invalid video')
 const id='yt-'+Array.from(videoId,c=>c.charCodeAt(0).toString(16)).join('')
 const cleaned=title.replace(/\s*[\[(](?:official\b|music video|video clip|lyrics?\b|audio\b|visuali[sz]er|клип\b|официальный|текст песни|4k\b|hd\b)[^\])]*[\])]/gi,'').trim()
 const parts=cleaned.split(/\s+[-–—]\s+/)
 const artist=parts.length>1?parts.shift():channel.replace(/\s*-\s*Topic$/i,'').replace(/VEVO$/i,'')
 return {id,title:(parts.join(' - ').trim()||title).slice(0,140),artist:(artist.trim()||channel).slice(0,140),duration,art:videoId.charCodeAt(0)%12,album:''}
}
export function youtubeId(id){
 if(!/^yt-(?:[a-f0-9]{2}){11}$/.test(id))return ''
 const raw=id.slice(3).match(/../g).map(x=>String.fromCharCode(parseInt(x,16))).join('')
 return /^[A-Za-z0-9_-]{11}$/.test(raw)?raw:''
}

// Use the player's timeline. A discontinuity must leave the skipped interval unrated.
export function videoClock(){
 let previous=null,requested=null
 return {
  seek(time,now){requested={time,now};previous=null},
  sample({time,state,speed=1},now){
   if(!Number.isFinite(time)||time<0||![0,1,2,3].includes(state))return null
   if(requested){
    if(Math.abs(time-requested.time)>.8 && now-requested.now<1800)return null
    requested=null
   }
   const delta=previous?time-previous.time:0
   const elapsed=previous?(now-previous.now)/1000:0
   const count=previous?.state===1 && delta>0 && delta<=elapsed*Math.max(speed,previous.speed)+.45
   // Some devices repeat the last reported time between updates.
   if(!previous||delta!==0||state!==previous.state)previous={time,state,speed,now}
   return {time,playing:state===1,ended:state===0,count:!!count}
  }
 }
}

let ytReady
function loadYT(){
 if(window.YT?.Player)return Promise.resolve(window.YT)
 if(!ytReady)ytReady=new Promise((resolve,reject)=>{
  const tag=document.createElement('script')
  function failed(){clearTimeout(limit);tag.remove();ytReady=null;reject(Error('YouTube'))}
  const limit=setTimeout(failed,15000)
  window.onYouTubeIframeAPIReady=()=>{clearTimeout(limit);resolve(window.YT)}
  tag.src='https://www.youtube.com/iframe_api'
  tag.onerror=failed
  document.head.append(tag)
 })
 return ytReady
}

export function mountYoutube(host,id,callbacks,load=loadYT){
 const clock=videoClock()
 let player,ready=false,disposed=false,watcher,timeout,failed=false,ended=false
 const stopWatching=()=>{watcher?.disconnect();watcher=null}
 const fail=()=>{
  if(disposed||failed)return
  failed=true;ready=false;stopWatching();clearTimeout(timeout)
  player?.destroy?.();callbacks.error()
 }
 function read(state){
  if(!ready||disposed||failed)return
  try{
   state=state??player.getPlayerState()
   const actual=player.getVideoUrl?.()
   if(actual&&new URL(actual).searchParams.get('v')!==id)return fail()
   const sample=clock.sample({time:player.getCurrentTime(),state,speed:player.getPlaybackRate()||1},performance.now())
   if(!sample||sample.ended&&ended)return
   ended=sample.ended
   callbacks.update(sample)
  }catch{fail()}
 }
 function start(){
  if(!ready||disposed||failed)return
  stopWatching()
  if(typeof IntersectionObserver==='undefined'){callbacks.blocked();return}
  watcher=new IntersectionObserver(entries=>{
   if(entries.some(e=>e.intersectionRatio>.5)&&ready&&!disposed&&watcher){
    stopWatching();player.playVideo()
   }
  },{threshold:[.51]})
  watcher.observe(player.getIframe())
 }
 const controller={
  read,
  pause(){stopWatching();if(ready)player.pauseVideo()},
  play(){if(ready)start()},
  seek(t){if(ready){clock.seek(t,performance.now());player.seekTo(t,true)}},
  destroy(){if(disposed)return;disposed=true;clearTimeout(timeout);stopWatching();if(!failed)player?.destroy?.()}
 }
 load().then(YT=>{
  if(disposed)return
  timeout=setTimeout(fail,15000)
  player=new YT.Player(host,{
   host:'https://www.youtube-nocookie.com',videoId:id,width:'100%',height:'100%',
   playerVars:{origin:location.origin,controls:1,playsinline:1,autoplay:0},
   events:{
    onReady(){
     if(disposed||failed)return
     clearTimeout(timeout);ready=true
     const pos=callbacks.position()
     if(pos>0)controller.seek(pos)
     callbacks.ready();start()
    },
    onStateChange(e){
     if(e.data===1)stopWatching()
     read(e.data)
    },
    onAutoplayBlocked(){if(!disposed&&!failed)callbacks.blocked()},
    onError:fail
   }
  })
 }).catch(fail)
 return controller
}
