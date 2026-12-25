import {test} from 'node:test'
import assert from 'node:assert/strict'
import {youtubeTrack,youtubeId,videoClock,mountYoutube} from '../src/youtube.js'
import {Rating} from '../src/rating.js'
import {cleanTrack} from '../server/api.mjs'

test('ratings retain case-sensitive recording identities and searchable song tags',()=>{
 const videoId='aB1_cdE-F23'
 const t=youtubeTrack({videoId,title:'Some Artist – Some Song [Official Video]',channel:'Demo',duration:210})
 assert.equal(t.artist,'Some Artist')
 assert.equal(t.title,'Some Song')
 assert.equal(youtubeId(cleanTrack(t).id),videoId)
 assert.notEqual(youtubeId(t.id),videoId.toLowerCase())
 assert.equal(youtubeId('yt-0000000000000000000000'),'')
 assert.equal(youtubeTrack({videoId,title:'Track',channel:'Name - Topic',duration:12}).artist,'Name')
})

test('paused, buffered and skipped video do not fill in timeline gaps',()=>{
 const c=videoClock(),r=new Rating(60)
 function read(time,state,now,speed=1){
  const s=c.sample({time,state,speed},now)
  if(!s)return
  if(s.count)r.tick(s.time)
  else r.seek(s.time)
 }
 r.rate(0,4)
 read(0,1,0);read(2,1,2000);read(3,2,3000)
 read(3,2,6000);read(3,1,6100);read(4,3,7100)
 read(20,1,7900);r.rate(20,8);read(24,1,9900,2)
 read(50,1,10000)
 assert.deepEqual(r.segments,[[0,4,4],[20,24,8]])
 assert.equal(r.stats().average,6)
 c.seek(10,11000);read(51,1,11200);read(10,1,11500);read(11,2,12500)
 assert.deepEqual(r.segments,[[0,4,4],[10,11,8],[20,24,8]])
})

test('embedded playback waits for visibility, works in both directions and cleans up',async t=>{
 let options,visibility,position=0,destroyed=0,plays=0,pauses=0,blocked=0
 const states=[]
 const id='aB1_cdE-F23'
 const previous=globalThis.location,observer=globalThis.IntersectionObserver
 t.after(()=>{globalThis.location=previous;globalThis.IntersectionObserver=observer})
 globalThis.location={origin:'https://example.test'}
 globalThis.IntersectionObserver=class{constructor(cb){visibility=cb} observe(){}disconnect(){}}
 class Player{
  constructor(el,o){options=o}
  getIframe(){return {}}
  getCurrentTime(){return position}
  getPlaybackRate(){return 1}
  getVideoUrl(){return 'https://www.youtube.com/watch?v='+id}
  getPlayerState(){return 1}
  playVideo(){plays++}
  pauseVideo(){pauses++}
  seekTo(time){position=time}
  destroy(){destroyed++}
 }
 const p=mountYoutube({},id,{position:()=>12,ready(){},blocked(){blocked++},error(){assert.fail()},update:s=>states.push(s)},async()=>({Player}))
 await Promise.resolve()
 options.events.onReady()
 assert.equal(options.videoId,id)
 assert.equal(position,12)
 visibility([{intersectionRatio:.1}]);assert.equal(plays,0)
 visibility([{intersectionRatio:.95}]);assert.equal(plays,1)
 options.events.onStateChange({data:1})
 p.seek(31);p.read();assert.equal(states.at(-1).time,31)
 p.pause();assert.equal(pauses,1)
 options.events.onAutoplayBlocked();assert.equal(blocked,1)
 p.destroy();p.destroy();assert.equal(destroyed,1)
 options.events.onStateChange({data:1});assert.equal(states.length,2)
})
