import {mountYoutube,youtubeTrack,youtubeId} from './youtube.js'
import {lookupLyrics} from './providers.js'
import {createPulse} from './pulse.js'
import {videoId,beatClock,thumbnail,distribution} from './studio.js'
import {lookupCover,albumTracks,recordings} from './catalog.js'
import {icons} from './icons.js'
import {Rating,curve} from './rating.js'
import {mountLyrics} from './lyrics.js'
import {palette,cover} from './art.js'
import {trackId,demos,readTags,localFile,demoText,theme} from './library.js'
import {legal} from './legal.js'
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)]
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const ico=(name,size=19)=>name?'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[name]||'')+'</svg>':''
const btn=(a,icon,label='',cls='',title=label)=>'<button type="button" class="'+cls+'" data-do="'+esc(a)+'" aria-label="'+esc(title)+'" title="'+esc(title)+'">'+ico(icon)+esc(label)+'</button>'
const ib=(cmd,icon,hint,cls='')=>btn(cmd,icon,'','icon '+cls,hint)
const get=(k,d)=>{try{return JSON.parse(localStorage.getItem('sn.'+k))??d}catch{return d}}
const put=(k,v)=>{try{localStorage.setItem('sn.'+k,JSON.stringify(v))}catch{notify('Storage unavailable')}}
let lang=get('lang','ru'),ru=lang==='ru'
const l=(r,e)=>ru?r:e
const time=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
const score=v=>v==null?'–':v.toFixed(1)
const modal=$('#modal'),fileMode=location.protocol==='file:'
let posts=[],user=null,online=!fileMode,route='',period=7,following=false,lyricsDestroy=null,clearToast
const audio=new Audio(),media={},pictures={},colors={},searchHits=new Map(),sessionFiles={}
let tracks=get('tracks',[]),queue=[...tracks,...demos],track=queue.find(t=>t.id===get('now',''))||queue[0],at=0,playing=false,engine,base=0,source='',gain=get('gain',.85),lastSave=0,showGraph=false,gen=0
let trial=()=>track.id.startsWith('demo-'),draftKey=()=> 'draft.'+(user?.id||'guest')+'.'+track.id
const image=t=>pictures[t.id]||(youtubeId(t.id)?thumb(youtubeId(t.id)):cover(t.art||0))
const trackOf=id=>queue.find(t=>t.id===id)||posts.find(p=>p.body.track?.id===id)?.body.track||searchHits.get(id)
const rates=()=>posts.filter(p=>p.kind==='rating'),own=p=>user&&p.owner===user.id
const pp=(name,k)=>posts.filter(p=>p.kind===k&&p.username===name)
const mine=(k,ref)=>posts.find(p=>own(p)&&p.kind===k&&p.ref===ref)
const mean=arr=>arr.length?arr.reduce((a,b)=>a+b,0)/arr.length:null
function notify(msg){const el=$('#toast');el.textContent=msg;el.classList.add('on');clearTimeout(clearToast);clearToast=setTimeout(()=>el.classList.remove('on'),3600)}
function show(title,html){modal.innerHTML='<div class="dhead"><h2>'+esc(title)+'</h2>'+ib('close','x',l('Закрыть','Close'))+'</div>'+html
 if(!modal.open)modal.showModal()
 modal.scrollTop=0;modal.querySelector('[autofocus]')?.focus()}
modal.onclick=e=>{if(e.target===modal&&e.clientX<modal.getBoundingClientRect().left)modal.close()}
const label=(s,html)=>'<label class="field">'+esc(s)+html+'</label>'
const input=(name,caption,value='',extra='')=>label(caption,'<input name="'+name+'" value="'+esc(value)+'" '+extra+'>')
const form=(a,body,caption)=>'<form data-form="'+a+'">'+body+'<small class="error"></small><button class="primary">'+esc(caption)+'</button></form>'
async function api(path,body){
 if(fileMode)throw Error(l('Для аккаунтов нужен сервер Sonarate.','Accounts require the Sonarate server.'))
 const r=await fetch('./api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
 const data=await r.json()
 if(!r.ok){
 const errors={'already reported':'Вы уже пожаловались на эту публикацию','posting blocked':'Публикации ограничены модератором','Invalid credentials':'Неверный логин или пароль','Invalid password':'Неверный пароль','Username unavailable':'Имя занято','Invalid recovery credentials':'Проверьте логин и код восстановления','Too many attempts. Try again later.':'Слишком много попыток. Попробуйте позже.',missing:'Не найдено',invalid:'Проверьте введённые данные',coverage:'Оцените 80% песни',forbidden:'Доступ запрещён',server:'Ошибка сервера',limit:'Слишком много запросов'}
 throw Error(ru?errors[data.error]||'Проверьте введённые данные':data.error)}
 return data
}
async function sync(){
 if(fileMode)return
 let state=await api('state'),all=state.posts,i=0
 while(state.more&&i<100){state=await api('state?page='+(++i));all.push(...state.posts)}
 posts=all;user=state.user;online=true
}
async function post(kind,ref='',body={}){const data=await api('post',{kind,ref,body});await sync();return data.post}
async function remove(id){await api('remove',{id});await sync()}
function logged(){if(user)return true;account();return false}
let pending=null,lastCloud=0,debounce,revision=0
function flush(){
 clearTimeout(debounce)
 if(!pending)return
 const d=pending;pending=null;lastCloud=Date.now()
 if(d.owner!==user?.id)return
 api('draft',d.body).catch(()=>notify(l('Черновик сохранён только на устройстве','Draft saved only on device')))
}
function save(changed=false){
 if(!engine)return
 if(changed){
  revision++
  const draft={segments:engine.segments,at,value:engine.value,duration:track.duration,updated:Date.now()}
  put(draftKey(),draft)
  if(user&&!trial()){
   pending={owner:user.id,body:{...draft,owner:user.id,track:{id:track.id,duration:track.duration}}}
   clearTimeout(debounce)
   if(Date.now()-lastCloud>15000)flush()
   else debounce=setTimeout(flush,playing?15000:1200)
  }
 }
 put('now',track.id)
}
async function recoverDraft(){
 if(!user||trial())return
 const key=draftKey(),rev=revision,g=gen
 try{
  const {draft}=await api('draft?track='+encodeURIComponent(track.id))
  if(youtube||g!==gen||key!==draftKey()||rev!==revision||playing||!draft||draft.duration!==track.duration)return
  const local=get(key,null)
  if(!local||draft.updated>(local.updated||0)){
   put(key,draft);restore();paint()
  }
 }catch{}
}
function restore(){
 let draft=get(draftKey(),null)
 if(trial()&&!draft&&track.id==='demo-1')draft={at:70,value:8,duration:222,segments:[[0,16,6],[16,34,8],[34,47,7],[47,58,9],[58,70,8]]}
 if(draft?.duration!==track.duration)draft=null
 try{engine=new Rating(track.duration,draft?.segments||[])}catch{engine=new Rating(track.duration);draft=null}
 at=Math.max(0,Math.min(track.duration,draft?.at||0));engine.seek(at)
 if(draft?.value!=null)engine.rate(at,draft.value)
 if(source)audio.currentTime=at
}
function appearance(){
 const a=colors[track.id]||palette[track.art||0]
 document.documentElement.style.setProperty('--accent',a)
 $('#ambient').style.backgroundImage='url("'+image(track)+'")'
}
async function loadTrack(t){
 const g=++gen
 pulse.reset();clock.reset(get('bpm.'+track.id,120))
 source='';audio.pause();audio.removeAttribute('src');audio.load()
 if(t.local){
 const data=sessionFiles[t.id]||await localFile(t.id).catch(()=>null)
 if(g!==gen)return
 if(data){
 if(!media[t.id])media[t.id]=URL.createObjectURL(data.file)
 source=media[t.id];audio.src=source;audio.volume=gain;if(t.duration<=1800)pulse.measure(data.file)
 if(data.image&&!pictures[t.id]){pictures[t.id]=URL.createObjectURL(data.image);colors[t.id]=await theme(pictures[t.id]).catch(()=>null)}
 }else notify(l('Файл недоступен. Добавьте его снова.','File missing. Import it again.'))
 }
 if(g!==gen)return
 restore();appearance();render();recoverDraft();autoLookup()
}
function sample(){
 if(youtube){youtube.read();return}
 if(!playing)return
 const t=Math.max(0,Math.min(track.duration,source?audio.currentTime:base+performance.now()/1000))
 engine.tick(t);at=t
}
function pause(){
 if(youtube){youtube.pause();if(playing){playing=false;save(true);flush();paint()}return}
 if(!playing)return
 sample();playing=false;audio.pause();save(true);flush();paint()
}
function seek(t){
 sample();at=Math.min(track.duration,Math.max(0,t));engine.seek(at)
 base=at-performance.now()/1000;if(source)audio.currentTime=at;youtube?.seek(at);save(true);paint()
}
async function play(){
 if(playing){pause();return}
 if(at>=track.duration)seek(0)
 if(!source&&youtubeId(track.id)){
  if(!youtube)runVideo()
  else{$('#screen').scrollIntoView({block:'nearest',behavior:'instant'});youtube.play()}
  return
 }
 if(track.local&&!source){notify(l('Добавьте локальный файл заново','Import your local file again'));return}
 if(source){pulse.activate();audio.currentTime=at;try{await audio.play()}catch{return notify(l('Формат не поддерживается браузером','Format not supported'))}}
 base=at-performance.now()/1000;playing=true;paint()
}
function rate(v){
 sample();engine.rate(at,Math.min(10,Math.max(0,v)));save(true);paint()
}
function finish(){if(!playing)return;engine.tick(track.duration);at=track.duration;playing=false;audio.pause();save(true);flush();paint()
 if(trial())notify(l('Демо завершено','Demo finished'));else publish()}
audio.onended=finish
audio.onpause=()=>{if(source&&!audio.ended&&playing&&audio.paused)pause()}
setInterval(()=>{if(youtube){youtube.read();return}if(!playing)return;sample();if(at>=track.duration)return finish();paint();if(Date.now()-lastSave>2000){save(true);lastSave=Date.now()}},120)
addEventListener('pagehide',()=>{sample();save(playing);flush()})
function go(url){modal.close();if(location.hash==='#'+url)render();else location.hash=url}
async function select(t){
 if(!t||!Number.isFinite(t.duration)||t.duration<1||t.duration>14400)return
 pause();releaseVideo();save();flush();track=t
 if(!queue.some(q=>q.id===t.id)){tracks.unshift(t);updateQueue()}
 modal.close();if(location.hash!=='#studio')history.replaceState(null,'','#studio')
 await loadTrack(t)
 if(t===track&&!t.local&&youtubeId(t.id))runVideo()
}
function updateQueue(){queue=[...tracks,...demos];put('tracks',tracks)}
function nav(){
 const items=[['studio','audio-lines',l('Студия','Studio')],['hot','flame',l('Горячее','Hot songs')],['discover','radio',l('Открытия','Discover')],['lists','list-music',l('Подборки','Lists')]]
 $('#bar').innerHTML='<div class="navwrap"><button class="brand" data-do="go/studio">'+ico('audio-lines',34)+'Sonarate</button><nav>'+items.map(([url,ic,n])=>btn('go/'+url,ic,n,route===url?'current':'')).join('')+'</nav><div class="navtail">'+ib('search','search',l('Поиск','Search'))+btn('lang','',lang.toUpperCase(),'lang')+(user?btn('go/user/'+user.username,'user',user.username,'signin'):btn('account','user',l('Войти','Sign in'),'signin'))+'</div></div>'
 $('#bottom').innerHTML='<span>Sonarate &nbsp;·&nbsp; α 0.3</span>'+btn('legal','',l('Правила и конфиденциальность','Terms & privacy'))+btn('about','',l('О проекте','About'))+ib('settings','settings',l('Настройки','Settings'))
}
function render(){
 const resume=!!youtube&&playing
 releaseVideo()
 lyricsDestroy?.();lyricsDestroy=null
 document.documentElement.lang=lang
 const [tab,arg]=(location.hash.slice(1)||'studio').split('/')
 route=tab;if(tab!=='studio')clean=false
 document.documentElement.classList.toggle('clean',clean);nav()
 let content=tab==='discover'?discover():tab==='hot'?hot():tab==='lists'?lists(arg):tab==='user'?profile(arg):tab==='song'?song(arg):studio()
 $('#view').innerHTML=content
 if($('#lyrics'))mountReader()
 if($('#scale'))bindScale()
 paint()
 if(resume&&route==='studio')runVideo()
}
addEventListener('hashchange',()=>{render();scrollTo(0,0)})
function mountReader(){
 try{if(track.id==='demo-1'&&!localStorage.getItem('sonarate.lyrics.demo-1'))localStorage.setItem('sonarate.lyrics.demo-1',JSON.stringify({source:demoText,offset:0}))}catch{}
 lyricsDestroy=mountLyrics($('#lyrics'),{lang,key:track.id,getTime:()=>at,seek,togglePlayback:play,isPlaying:()=>playing})
 const root=$('#lyrics')
 root.querySelector('.sr-lyrics-tools').insertAdjacentHTML('afterbegin',ib('lyrics','search',l('Найти текст','Find lyrics')))
 root.querySelector('.sr-lyrics-empty-actions').insertAdjacentHTML('afterbegin',btn('lyrics','search',l('Поиск','Search')))
 for(const [sel,name] of [['.sr-lyrics-mark','mic-vocal'],['.sr-lyrics-head [data-action=import]','upload'],['.sr-lyrics-head [data-action=edit]','pencil'],['.sr-lyrics-head [data-action=expand]','maximize-2']]){
 const el=root.querySelector(sel);if(!el)continue
 if(el.tagName==='BUTTON'){el.title=el.title||el.textContent;el.setAttribute('aria-label',el.title)}
 el.innerHTML=ico(name,sel.includes('mark')?21:17)
 }
}
function waveform(){
 let seed=68;const rand=()=>((seed=seed*16807%2147483647)/2147483647)
 return Array.from({length:110},(_,i)=>'<i style="height:'+Math.round(9+(14+rand()*74)*(.64+.36*Math.sin(i/7)**2))+'%"></i>').join('')
}
function studio(){
 const now=!track.local&&youtubeId(track.id)?'YouTube':trial()?l('Демо без звука','Silent demo'):track.local?l('Локальный файл','Local file'):l('Внешний таймер','External timer')
 const labels=ru?['Шедевр','Потрясающе','Отлично','Хорошо','Неплохо','Средне','Слабо','Плохо','Ужасно','Кошмар','Мимо']:['Perfect','Amazing','Great','Good','Decent','Okay','Weak','Bad','Awful','Terrible','Skip']
 return `<div class="studio"><section class="left">
 ${youtubeForm(true)}
 <div class="hero"><img class="cover" src="${image(track)}" alt=""><div class="meta">
 <button class="eyebrow" data-do="add">${ico(trial()?'audio-lines':track.local?'headphones':youtubeId(track.id)?'play':'timer',16)}${now}</button>
 <h1>${esc(track.title)}</h1><p>${esc(track.artist)}</p>
 <div class="credit">${l('Оценивает','Rating by')} <button data-do="${user?'go/user/'+user.username:'account'}">${esc(user?'@'+user.username:l('Гость','Guest'))}</button></div></div>
 <div class="overall"><span>Overall</span><div class="ring"><svg viewBox="0 0 112 112"><circle cx="56" cy="56" r="51"/><circle id="arc" cx="56" cy="56" r="51" pathLength="100"/></svg><strong id="score">–</strong><small>/ 10</small></div></div></div>
 <section class="scalearea"><div id="scale" role="slider" aria-label="${l('Оценка','Rating')}" aria-valuemin="0" aria-valuemax="10" tabindex="0"><div id="marker"></div>${labels.map((v,i)=>'<div class="cell" style="--level:'+i+'"><b>'+(10-i)+'</b><small>'+v+'</small></div>').join('')}</div></section>
 <div class="transport">${ib('prev','skip-back',l('Предыдущая','Previous'))}${ib('play','play',l('Воспроизвести','Play'),'play')}${ib('next','skip-forward',l('Следующая','Next'))}
 <time id="at"></time><div id="wave">${waveform()}<input type="range" min="0" max="${track.duration}" step="0.01" value="${at}" id="seek" aria-label="${l('Перемотка','Seek')}"></div><time>${time(track.duration)}</time>
 ${source?ib('volume',gain?'volume-2':'volume-x',l('Громкость','Volume')):ib('reset','rotate-ccw',l('Сбросить сессию','Reset session'))}</div>
 <div class="toolsline">${btn('options','disc-3',l('Обложка и текст','Artwork & lyrics'))}${!source?'<button data-do="bpm">'+ico('audio-waveform',16)+'<span id="tempo">'+esc(get('bpm.'+track.id,120))+' BPM</span></button>':''}${get('video.'+track.id,'')?ib('old-video','link-2','YouTube'):''}${ib('clean',clean?'minimize-2':'maximize-2',clean?l('Выйти','Exit'):l('Чистый режим','Clean mode'))}</div>
 <section id="video" hidden></section>
 <div class="sectionline"><div class="tabs">${btn('queue','list-music',l('Треклист','Tracklist'),!showGraph?'selected':'')}${btn('graph','chart-spline',l('График','Graph'),showGraph?'selected':'')}</div>${btn('add','plus',l('Добавить','Add track'),'add')}</div>
 <div id="trackrows">${trackRows()}</div>
 ${!trial()?'<div class="commit"><small id="progress"></small>'+btn('reset','rotate-ccw',l('Сбросить','Reset'))+btn('publish','check',l('Опубликовать','Publish'),'primary')+'</div>':''}
 </section><aside id="lyrics"></aside></div>`
}
function row(t,i,custom='',act='choose'){
 const active=track.id===t.id&&act==='choose'
 return '<div class="row '+(active?'active':'')+'"><button class="rowbody" data-do="'+act+'/'+t.id+'"><small>'+(active?ico('audio-lines'):String(i+1).padStart(2,'0'))+'</small><img alt="" src="'+image(t)+'"><span class="trackname"><b>'+esc(t.title)+'</b><small>'+esc(t.artist)+'</small></span><time>'+time(t.duration)+'</time></button>'+ (custom||'<span '+(active?'id="row-score"':'')+' class="badge">'+score(mine('rating',t.id)?.body.average)+'</span>'+ib('more/'+t.id,'ellipsis',l('Действия','More')))+'</div>'
}
function bindScale(){
 const el=$('#scale')
 const change=e=>{const r=el.getBoundingClientRect();const v=10-Math.floor((e.clientX-r.left-5)/(r.width-10)*11);if(engine.value!==v)rate(v)}
 el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);change(e);el.focus()}
 el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))change(e)}
 el.onkeydown=e=>{if(['ArrowRight','ArrowDown','ArrowUp','ArrowLeft'].includes(e.key)){e.preventDefault();rate((engine.value??5)+(['ArrowRight','ArrowDown'].includes(e.key)?-1:1))}}
 $('#seek').oninput=e=>seek(+e.target.value)
}
function paint(){
 if(!$('#scale'))return
 const stats=engine.stats(),v=engine.value,p=at/track.duration
 pulse.paint(p);if(!source&&playing)clock.tick(at)
 $('#score').textContent=score(stats.average);$('#arc').style.strokeDasharray=(stats.average||0)*10+' 100'
 $('#marker').style.opacity=v==null?0:1;$('#marker').style.transform='translateX('+(10-v)*100+'%)'
 $('#scale').setAttribute('aria-valuenow',v??5)
 $$('.cell').forEach((el,i)=>el.classList.toggle('picked',10-i===v))
 $('#at').textContent=time(at);$('#seek').value=at
 $$('#wave i').forEach((el,i)=>el.classList.toggle('lit',i/110<p))
 const playBtn=$('.play');if(playBtn.dataset.state!==String(playing)){playBtn.innerHTML=ico(playing?'pause':'play',22);playBtn.dataset.state=playing;playBtn.title=playing?l('Пауза','Pause'):l('Старт','Play');playBtn.setAttribute('aria-label',playBtn.title)}
 if($('#row-score'))$('#row-score').textContent=score(stats.average)
 if($('#progress'))$('#progress').textContent=l('Оценено ','Rated ')+Math.floor(stats.coverage*100)+'%'+(stats.coverage<.8?l(' · минимум 80%',' · 80% required'):'')
 if($('#plot'))$('#plot').innerHTML=graph(curve(track.duration,engine.segments),track.duration)
}
function graph(values,duration,second){
 const lines=(vs,color)=>vs.map((v,i)=>v==null?'':'<path d="M'+i*8+' '+(145-13*v)+'h8'+(vs[i+1]==null?'':'V'+(145-13*vs[i+1]))+'" stroke="'+color+'" stroke-width="3" fill="none"/>').join('')
 return '<div class="chart"><svg viewBox="-25 0 675 158">'+[0,5,10].map(v=>'<text x="-24" y="'+(150-v*13)+'" fill="currentColor" font-size="12">'+v+'</text><path d="M0 '+(145-v*13)+'h640" stroke="#fff2"/>').join('')+lines(values,'var(--accent)')+(second?lines(second,'#fdf6e3'):'')+'</svg><div><time>0:00</time><time>'+time(duration/2)+'</time><time>'+time(duration)+'</time></div></div>'
}
function heading(name,extra=''){return '<div class="sectionline"><h2>'+esc(name)+'</h2>'+extra+'</div>'}
const empty=s=>'<p class="empty">'+esc(s)+'</p>'
function hot(){
 let grouped=Object.create(null)
 const recent=rates().filter(p=>!period||p.ts>Date.now()-period*86400000)
 for(const p of recent)(grouped[p.ref]??=[]).push(p)
 const top=Object.values(grouped).sort((a,b)=>b.length-a.length)
 return '<section class="page">'+heading(l('Горячие песни','Hot songs'),ib('refresh','refresh-ccw',l('Обновить','Refresh')))+'<div class="filters">'+[1,7,30,0].map((n,i)=>btn('period/'+n,'',(ru?['Сутки','Неделя','Месяц','Всё время']:['Today','Week','Month','All time'])[i],period===n?'selected':'')).join('')+'</div>'+
 (top.map((arr,i)=>row(arr[0].body.track,i,'<small>'+arr.length+' '+ico('users',15)+'</small><b class="badge">'+score(mean(arr.map(p=>p.body.average)))+'</b>','song')).join('')||empty(l('Пока нет опубликованных оценок за этот период.','No published ratings in this period yet.')))+
 heading(l('Последние оценки','Latest ratings'),btn('feed','user-check',l('Подписки','Following'),following?'selected':''))+rates().filter(p=>!following||mine('follow',p.username)).slice(0,40).map(p=>review(p)).join('')+'</section>'
}
function avatar(name){const photo=pp(name,'profile')[0]?.body.photo;if(photo)return '<img class="avatar" alt="" src="'+esc(photo)+'">';return '<span class="avatar" style="--hue:'+(pp(name,'profile')[0]?.body.hue??27)+'">'+esc(name[0]?.toUpperCase())+'</span>'}
function review(p,withGraph=false){
 const likes=posts.filter(x=>x.kind==='like'&&x.ref===p.id),comments=posts.filter(x=>x.kind==='comment'&&x.ref===p.id).reverse()
 return `<article><div class="line"><button data-do="go/user/${p.username}">${avatar(p.username)}@${esc(p.username)}</button><small>${new Date(p.ts).toLocaleDateString(ru?'ru':'en')}</small>${own(p)?ib('remove/'+p.id,'trash-2',l('Удалить','Delete')):ib('report/'+p.id,'info',l('Пожаловаться','Report'))}</div>
 <div class="line"><button class="songtitle" data-do="song/${p.ref}">${esc(p.body.track.title)} · ${esc(p.body.track.artist)}</button><b class="badge">${score(p.body.average)}</b></div>
 ${withGraph?graph(curve(p.body.track.duration,p.body.segments),p.body.track.duration):''}
 <div class="line">${btn('like/'+p.id,'heart',String(likes.length),likes.some(own)?'liked':'')}${btn('comment/'+p.id,'message-circle',String(comments.length))}${ib('share/song/'+p.ref,'share-2',l('Поделиться','Share'))}</div>
 ${comments.map(c=>'<div class="comment"><button data-do="go/user/'+c.username+'">@'+esc(c.username)+'</button> '+esc(c.body.text)+(own(c)||own(p)?ib('remove/'+c.id,'x',l('Удалить','Delete')):ib('report/'+c.id,'info',l('Пожаловаться','Report')))+'</div>').join('')}</article>`
}
function song(id){
 const t=trackOf(id);if(!t)return empty(l('Запись не найдена','Recording not found'))
 const rs=rates().filter(p=>p.ref===id),curves=rs.map(p=>curve(p.body.track.duration,p.body.segments))
 const avg=Array.from({length:80},(_,i)=>mean(curves.map(c=>c[i]).filter(x=>x!=null))),me=curves[rs.findIndex(own)]
 return '<section class="page">'+heading(t.title,btn('choose/'+id,'audio-lines',l('Оценить','Rate'),'primary'))+'<div class="line">'+esc(t.artist)+' · '+time(t.duration)+' '+btn('addlist/'+id,'list-plus',l('В подборку','Add to list'))+'</div>'+
 (t.album?btn('album/'+id,'disc-3',t.album):'')+heading(l('Реакция сообщества','Community reaction'),'<b class="badge">'+score(mean(rs.map(p=>p.body.average)))+'</b>')+
 (rs.length?graph(avg,t.duration,me)+'<small>'+l('Цветная линия — средняя оценка','Color shows community ratings')+(me?l(' · белая — ваша',' · white shows yours'):'')+'</small>':empty(l('Оценок пока нет','No ratings yet')))+rs.map(p=>review(p,true)).join('')+'</section>'
}
function profile(name){
 const personal=user?.username===name,rs=pp(name,'rating'),all=rs.map(x=>x.body.average),bio=pp(name,'profile')[0]?.body.bio||''
 const overlap=rs.filter(p=>mine('rating',p.ref)),match=mean(overlap.map(p=>100-10*Math.abs(p.body.average-mine('rating',p.ref).body.average)))
 const artists=[...new Set(rs.slice().sort((a,b)=>b.body.average-a.body.average).map(p=>p.body.track.artist))].slice(0,3)
 return '<section class="page">'+heading('@'+name,personal?btn('edit','pencil',l('Изменить','Edit')):btn('follow/'+esc(name),'user-plus',mine('follow',name)?l('Отписаться','Unfollow'):l('Подписаться','Follow'),'primary'))+
 '<div class="line">'+avatar(name)+esc(bio)+ib('share/user/'+esc(name),'share-2',l('Поделиться','Share'))+'</div><p>'+rs.length+l(' оценок · средняя ',' ratings · average ')+score(mean(all))+' · '+posts.filter(p=>p.kind==='follow'&&p.ref===name).length+l(' подписчиков',' followers')+'</p>'+
 statsPanel(rs)+(artists.length?'<p>'+l('Избранные исполнители','Top artists')+' · '+esc(artists.join(', '))+'</p>':'')+
 (!personal&&user?'<p>'+l('Совместимость','Compatibility')+' · '+(match==null?l('Нет общих оценок','No shared ratings'):Math.round(match)+'% ('+overlap.length+')')+'</p>':'')+
 (personal?btn('settings','settings',l('Настройки','Settings')):pp(name,'profile').length?ib('report/'+pp(name,'profile')[0].id,'info',l('Пожаловаться','Report')):'')+
 pp(name,'list').map(listCard).join('')+rs.map(p=>review(p)).join('')+'</section>'
}
function listCard(p){return '<button class="listcard" data-do="go/lists/'+p.id+'">'+ico('list-music',25)+'<b>'+esc(p.body.name)+'</b><small>@'+esc(p.username)+'</small>'+ico('chevron-right')+'</button>'}
function editable(p){return own(p)||p.body.editors.includes(user?.username)}
function lists(id){
 const all=posts.filter(p=>p.kind==='list'),p=all.find(p=>p.id===id)
 if(!p)return '<section class="page">'+heading(l('Подборки','Lists'),btn('newlist','plus',l('Создать','Create'),'primary'))+(all.map(listCard).join('')||empty(l('Создайте первую подборку и пригласите друзей по никнейму.','Create your first list and invite friends by username.')))+'</section>'
 return '<section class="page">'+heading(p.body.name,own(p)?ib('remove/'+p.id,'trash-2',l('Удалить','Delete')):ib('report/'+p.id,'info',l('Пожаловаться','Report')))+'<div class="line">'+esc([p.username,...p.body.editors].map(n=>'@'+n).join(' · '))+ib('share/lists/'+p.id,'share-2',l('Поделиться','Share'))+'</div>'+
 (editable(p)?btn('pick/'+p.id,'plus',l('Добавить трек','Add a track')):'')+posts.filter(x=>x.kind==='entry'&&x.ref===id).reverse().map((x,i)=>row(x.body.track,i,(own(x)||own(p))?ib('remove/'+x.id,'x',l('Удалить','Remove')):ib('song/'+x.body.track.id,'chevron-right',l('Открыть','Open')))).join('')+'</section>'
}
let searchGeneration=0,ytItems=new Map()
function youtubeForm(inline=false,value=''){
 const hint=l('Песня, исполнитель или ссылка YouTube','Song, artist or YouTube link')
 return '<form class="yt-find" data-form="youtube"'+(inline?' id="quick-search"':'')+'>'+ico('search',20)+'<input type="search" name="q" value="'+esc(value)+'" maxlength="400" required aria-label="'+hint+'" placeholder="'+hint+'" '+(inline?'':'autofocus')+'><button type="submit" class="primary" aria-label="'+l('Искать на YouTube','Search YouTube')+'">'+ico('arrow-right',19)+'</button></form>'
}
function add(){search()}
function search(value=''){
 ++searchGeneration
 show(l('Найти песню','Find a song'),youtubeForm(false,value)+'<div class="sources">'+btn('upload','folder-open',l('Мой файл','My file'))+btn('catalog','library',l('Каталог','Catalog'))+btn('manual','timer',l('Таймер','Timer'))+'</div><div id="yt-results" aria-live="polite"></div><small>'+l('Поиск и видео через YouTube. Поиск по @нику остаётся в Sonarate.','Search and video by YouTube. @username searches stay in Sonarate.')+'</small>')
}
function thumb(id){return 'https://i.ytimg.com/vi/'+id+'/mqdefault.jpg'}
async function findYoutube(raw){
 const q=raw.trim()
 if(!q)return
 if(q.startsWith('@')){catalog();modal.querySelector('[name=q]').value=q;return find(q)}
 const box=$('#yt-results'),seq=++searchGeneration,id=videoId(q)
 if(!id&&(/^https?:\/\//i.test(q)||q.length>150)){box.textContent=l('Проверьте ссылку или введите название песни.','Check the link or enter a song name.');return}
 if(fileMode){box.innerHTML='<a href="https://sonarate.vlatk.com" target="_blank" rel="noopener">'+l('Для поиска YouTube откройте Sonarate в интернете','Open Sonarate online for YouTube search')+ico('external-link')+'</a>';return}
 box.textContent=l('Ищу на YouTube…','Searching YouTube…')
 const errors={
  limit:l('Слишком много запросов. Попробуйте через минуту.','Too many requests. Try again in a minute.'),
  quota:l('Дневной лимит поиска исчерпан. Вставьте ссылку на видео.','Daily search limit reached. Try a video link.'),
  unconfigured:l('Поиск YouTube не настроен на этом сервере.','YouTube search is not configured on this server.'),
  unavailable:l('YouTube временно недоступен. Повторите поиск позже.','YouTube is unavailable. Try again later.')
 }
 try{
  const response=await fetch('./api/youtube?'+(id?'id='+id:'q='+encodeURIComponent(q)),{signal:AbortSignal.timeout(18000)})
  const data=await response.json()
  if(seq!==searchGeneration||!modal.open||box!==$('#yt-results'))return
  if(!response.ok){box.textContent=errors[data.error]||errors.unavailable;return}
  ytItems=new Map(data.items.map(item=>[item.videoId,item]))
  if(!ytItems.size){box.textContent=id?l('Видео недоступно для встраивания. Попробуйте другую версию.','Video unavailable for embedding. Try another version.'):l('Нет доступных видео. Попробуйте другое название.','No playable matches. Try another title.');return}
  if(id)return startItem(id)
  box.innerHTML='<div class="yt-caption">YouTube · '+data.items.length+'</div>'+data.items.map(item=>{
   const vid=item.videoId
   if(!/^[A-Za-z0-9_-]{11}$/.test(vid))return ''
   return '<div class="yt-result"><button class="yt-pick" data-do="ytplay/'+vid+'" type="button" aria-label="'+esc(l('Включить ','Play ')+item.title)+'"><span class="yt-shot"><img src="'+thumb(vid)+'" alt="" loading="lazy"><time>'+time(item.duration)+'</time></span><span class="yt-meta"><b>'+esc(item.title)+'</b><small>'+esc(item.channel)+'</small></span>'+ico('play',17)+'</button>'+ib('ytqueue/'+vid,'list-plus',l('В треклист','Add to tracklist'))+'</div>'
  }).join('')
 }catch{if(seq===searchGeneration)box.textContent=errors.unavailable}
}
async function startItem(id,enqueue=false){
 const item=ytItems.get(id)
 if(!item)return
 const t=youtubeTrack(item)
 const existing=tracks.find(x=>x.id===t.id)
 if(!existing){tracks.unshift(t);updateQueue()}
 if(enqueue){
  notify(existing?l('Уже в треклисте','Already in tracklist'):l('Добавлено в треклист','Added to tracklist'))
  if($('#trackrows')&&!showGraph)$('#trackrows').innerHTML=trackRows()
  return
 }
 clean=false
 await select(existing||t)
}
function catalog(){
 show(l('Каталог','Catalog'),form('search','<input name="q" type="search" autofocus required placeholder="'+l('Трек, исполнитель или @пользователь','Song, artist or @username')+'">',l('Искать','Search'))+'<div id="results"></div><small>'+l('Поиск по названию обращается к MusicBrainz. Запросы @ остаются в Sonarate.','Title searches use MusicBrainz. @ searches stay in Sonarate.')+'</small>')
}
async function find(q){
 const res=$('#results'),lower=q.toLowerCase(),people=[...new Set(posts.map(p=>p.username))].filter(n=>n.includes(lower.replace(/^@/,'')))
 const known=Array.from(new Map([...queue,...rates().map(x=>x.body.track)].map(t=>[t.id,t])).values()).filter(t=>(t.title+' '+t.artist+' '+t.album).toLowerCase().includes(lower))
 res.innerHTML=people.map(n=>btn('go/user/'+n,'user','@'+n)).join('')+known.map((t,i)=>row(t,i,ico('chevron-right'))).join('')
 if(q.startsWith('@')){if(!people.length)res.innerHTML=empty(l('Нет публичных профилей','No public profiles'));return}
 const ext=document.createElement('div');res.append(ext)
 ext.innerHTML='<div class="line">'+['YouTube','Spotify'].map((n,i)=>'<a target="_blank" rel="noopener noreferrer" href="'+(i?'https://open.spotify.com/search/':'https://www.youtube.com/results?search_query=')+encodeURIComponent(q)+'">'+n+ico('arrow-up-right',15)+'</a>').join('')+'</div>'
 const found=document.createElement('div');res.append(found);found.textContent=l('Поиск в MusicBrainz…','Searching MusicBrainz…')
 try{
 const ts=(await recordings(q)).filter(t=>t.duration>=1&&t.duration<=14400)
 ts.forEach(t=>searchHits.set(t.id,t))
 found.innerHTML=ts.map((t,i)=>row(t,i,ico('timer'))).join('')||empty(l('Нет совпадений','No matches'))
 }catch{found.textContent=l('Каталог недоступен. Можно добавить трек вручную.','Catalog unavailable. Add the song manually.')}
 res.appendChild(Object.assign(document.createElement('div'),{innerHTML:btn('manual','plus',l('Ввести вручную','Enter manually'))}))
}
let bindTo=null
$('#files').onchange=async e=>{
 const files=[...e.target.files];e.target.value='';const target=bindTo;bindTo=null
 let first=null
 for(const file of files){
 try{
 const url=URL.createObjectURL(file),a=new Audio()
 const duration=await new Promise((ok,no)=>{a.onloadedmetadata=()=>ok(a.duration);a.onerror=no;a.src=url});URL.revokeObjectURL(url)
 if(!Number.isFinite(duration)||duration<1||duration>14400)throw Error()
 const {image:img,lyrics,...tags}=await readTags(file),parts=file.name.replace(/\.[^.]*$/,'').split(/\s+[-–—]\s+/)
 const t={artist:parts.length>1?parts.shift():'—',title:parts.join(' - '),duration,art:tracks.length%12,...tags,local:true}
 if(target){
 if(Math.abs(target.duration-duration)>2)throw Error()
 Object.assign(t,target,{local:true,duration})
 }else t.id=trackId(t)
 if(lyrics){try{const k='sonarate.lyrics.'+t.id;if(!localStorage.getItem(k))localStorage.setItem(k,JSON.stringify({source:lyrics,offset:0}))}catch{}}
 const data={file,image:img}
 sessionFiles[t.id]=data
 try{await localFile(t.id,data)}catch{notify(l('Файл доступен только в этой вкладке','File available only in this tab'))}
 if(media[t.id])URL.revokeObjectURL(media[t.id]);if(pictures[t.id])URL.revokeObjectURL(pictures[t.id])
 delete media[t.id];delete pictures[t.id]
 tracks=tracks.filter(x=>x.id!==t.id);tracks.push(t);first??=t
 }catch{notify(l('Не удалось открыть файл. Проверьте формат и длительность.','Check file format and duration.'))}
 }
 updateQueue();if(first)await select(first)
}
function account(mode='login'){
 if(!online)return show('Sonarate',empty(l('Локальная версия. Для регистрации, публикаций и совместных подборок откройте серверную версию Sonarate.','Local edition. Open the hosted app for accounts, publishing and shared lists.')))
 const reg=mode==='register',rec=mode==='recover',title=reg?l('Регистрация','Register'):rec?l('Восстановление','Recover account'):l('Войти','Sign in')
 show(title,form(mode,input('username',l('Никнейм','Username'),'','autocomplete="username" required autofocus pattern="[a-zA-Z0-9_]{3,32}" placeholder="name_01"')+(rec?input('recovery',l('Код восстановления','Recovery code'),'','required'):'')+input('password',rec?l('Новый пароль','New password'):l('Пароль','Password'),'','type="password" required minlength="12" maxlength="256" placeholder="'+l('Минимум 12 символов','At least 12 characters')+'"')+(reg?'<p>'+l('Опубликованные оценки, графики и комментарии видны всем. Регистрируясь, вы принимаете ','Published ratings, graphs and comments are public. By registering, you accept the ')+btn('legal','',l('правила','terms'))+'</p>':''),title)+'<div class="line">'+(reg||rec?btn('account','',l('Войти','Sign in')):btn('register','',l('Регистрация','Register'))+btn('recover','',l('Забыли пароль?','Forgot password?')))+'</div>')
}
function settings(){
 show(l('Настройки','Settings'),'<div class="choices">'+btn('options','disc-3',l('Обложки и тексты','Artwork and lyrics'))+(user?.admin?btn('admin','lock-keyhole',l('Модерация','Moderation')):'')+btn('lang','languages',ru?'English':'Русский')+btn('export','download',l('Экспорт моих оценок','Export my ratings'))+(user?btn('password','lock-keyhole',l('Сменить пароль','Change password'))+btn('logout','log-out',l('Выйти','Sign out'))+btn('delete-account','trash-2',l('Удалить аккаунт','Delete account')):btn('account','user',l('Войти','Sign in')))+btn('legal','info',l('Правила и конфиденциальность','Terms & privacy'))+'</div>')
}
function publish(){
 if(trial())return
 if(engine.stats().coverage<.8)return notify(l('Для публикации оцените не менее 80% песни','Rate at least 80% before publishing'))
 pause()
 if(!logged())return
 show(l('Опубликовать оценку?','Publish rating?'),'<h3>'+esc(track.title)+' · '+score(engine.stats().average)+'</h3>'+graph(curve(track.duration,engine.segments),track.duration)+'<p>'+l('Оценка и график станут публичными. Прошлая оценка этой записи будет заменена.','Your score and graph will be public and replace your previous rating for this recording.')+'</p>'+btn('confirm','check',l('Опубликовать','Publish'),'primary'))
}
async function action(cmd){
 const [a,k,j]=cmd.split('/'),t=trackOf(k)
 if(a==='options')options()
 if(a==='auto'){
  put('auto',!external());modal.close()
  if(external())autoLookup()
  notify(external()?l('Автопоиск включён','Auto search enabled'):l('Автопоиск отключён','Auto search disabled'))
 }
 if(a==='artwork'){modal.close();await fetchArt(true)}
 if(a==='lyrics')lyricSearch()
 if(a==='version'&&versionTrack===track.id&&versions[k]){
  if(hasText(track.id)&&!confirm(l('Заменить текущий текст?','Replace current lyrics?')))return
  applyText(versions[k]);modal.close()
 }
 if(a==='ytplay'||a==='ytqueue')return startItem(k,a==='ytqueue')
 if(a==='old-video'){const url='https://youtu.be/'+get('video.'+track.id,'');search(url);return findYoutube(url)}
 if(a==='catalog')catalog()
 if(a==='clean')setClean(!clean)
 if(a==='bpm'){
  const bpm=clock.tap(at,performance.now())
  if(bpm){put('bpm.'+track.id,bpm);$('#tempo').textContent=bpm+' BPM';const tap=$('.video-controls [data-do=bpm]');if(tap)tap.textContent=bpm+' BPM'}
 }
 if(a==='enqueue'){
  tracks=[...tracks,...albumQueue.filter(x=>!queue.some(q=>q.id===x.id))]
  updateQueue();modal.close();go('studio')
 }
 if(a==='report'&&logged())show(l('Жалоба','Report'),form(cmd,'<textarea name="reason" autofocus required maxlength="1000" placeholder="'+l('Что произошло?','What happened?')+'"></textarea>',l('Отправить модератору','Send to moderator')))
 if(a==='admin'&&user?.admin)await admin()
 if(a==='moderate'&&user?.admin&&confirm(l('Подтвердить действие?','Confirm action?'))){
  await api('moderate',{action:k,id:j});await sync();render();await admin()
 }
 if(a==='go'){go(cmd.slice(3));return}
 if(a==='close')modal.close()
 if(a==='account'||a==='register'||a==='recover')account(a==='account'?'login':a)
 if(a==='settings')settings()
 if(a==='lang'){lang=ru?'en':'ru';ru=!ru;put('lang',lang);modal.close();render()}
 if(a==='play')await play()
 if(['next','prev'].includes(a))await select(queue[(queue.findIndex(t=>t.id===track.id)+(a==='next'?1:-1)+queue.length)%queue.length])
 if(a==='choose'&&t)await select(queue.find(q=>q.id===k)||t)
 if(a==='reset'&&confirm(l('Начать оценку заново?','Start this rating over?'))){pause();engine=new Rating(track.duration);seek(0)}
 if(a==='volume'){
 show(l('Громкость','Volume'),'<input type="range" min="0" max="1" step=".01" id="gain" value="'+gain+'">')
 $('#gain').oninput=e=>{gain=audio.volume=+e.target.value;put('gain',gain)}
 }
 if(a==='add')add()
 if(a==='upload'||a==='bind'){bindTo=a==='bind'?t:null;$('#files').multiple=!bindTo;$('#files').click()}
 if(a==='search')search()
 if(a==='manual')show(l('Внешний таймер','External timer'),form(a,input('title',l('Название','Title'),'','autofocus required maxlength="140"')+input('artist',l('Исполнитель','Artist'),'','required maxlength="140"')+input('album',l('Альбом','Album'),'','maxlength="140"')+input('duration',l('Длительность (мин:сек)','Duration (min:sec)'),'','placeholder="3:30" required pattern="[0-9]{1,3}:[0-5][0-9]"'),l('Добавить','Add')))
 if(a==='more'&&t)show(t.title,'<div class="choices">'+(k.startsWith('demo-')?btn('choose/'+k,'audio-lines',l('Демо без звука','Silent demo')):btn('song/'+k,'disc-3',l('Страница песни','Song page'))+btn('addlist/'+k,'list-plus',l('В подборку','Add to list'))+btn('bind/'+k,'file-music',l('Привязать аудиофайл','Attach audio file'))+btn('forget/'+k,'trash-2',l('Убрать с устройства','Remove from device')))+(t.album?btn('album/'+k,'library',t.album):'')+'</div>')
 if(a==='forget'&&t&&confirm(l('Удалить файл, текст и черновик с этого устройства?','Remove file, lyrics and draft from this device?'))){
 if(track.id===k)await select(demos[0])
 tracks=tracks.filter(x=>x.id!==k);updateQueue()
 await localFile(k,null).catch(()=>{});delete sessionFiles[k];for(const d of [pictures,media]){if(d[k])URL.revokeObjectURL(d[k]);delete d[k]}
 localStorage.removeItem('sonarate.lyrics.'+k);localStorage.removeItem('sn.video.'+k);localStorage.removeItem('sn.bpm.'+k);localStorage.removeItem('sn.draft.'+(user?.id||'guest')+'.'+k);modal.close();render()
 }
 if(a==='album'&&t)await album(t)
 if(a==='graph'||a==='queue'){
  showGraph=a==='graph'
  $('#trackrows').innerHTML=trackRows()
  for(const name of ['graph','queue'])$('[data-do='+name+']').classList.toggle('selected',a===name)
  paint()
 }
 if(a==='publish')publish()
 if(a==='confirm'&&logged()){
 const {local,...meta}=track
 await post('rating',track.id,{track:meta,segments:engine.segments})
 go('song/'+track.id)
 }
 if(a==='period'){period=+k;render()}
 if(a==='feed'&&logged()){following=!following;render()}
 if(a==='song')go('song/'+k)
 if(a==='refresh'){await sync();render()}
 if(a==='comment'&&logged())show(l('Комментарий','Comment'),form(cmd,'<textarea name="text" autofocus required maxlength="400"></textarea>',l('Отправить','Post')))
 if((a==='like'||a==='follow')&&logged()){const prev=mine(a,k);if(prev)await remove(prev.id);else await post(a,k);render()}
 if(a==='newlist'&&logged())show(l('Новая подборка','New list'),form(cmd,input('name',l('Название','Name'),'','autofocus required maxlength="70"')+input('editors',l('Кто может добавлять треки (ники через запятую)','Contributors (comma-separated usernames)'))+'<small>'+l('Подборка видна всем.','Lists are public.')+'</small>',l('Создать','Create')))
 if(a==='addlist'&&logged())show(l('В подборку','Add to list'),'<div class="choices">'+posts.filter(p=>p.kind==='list'&&editable(p)).map(p=>btn('entry/'+k+'/'+p.id,'list-plus',p.body.name)).join('')+btn('newlist/'+k,'plus',l('Новая подборка','New list'))+'</div>')
 if(a==='pick'&&logged())show(l('Из треклиста','From tracklist'),tracks.length?tracks.map((x,i)=>row(x,i,btn('entry/'+x.id+'/'+k,'plus',l('Добавить','Add')))).join(''):btn('add','plus',l('Добавить в треклист','Add to tracklist')))
 if(a==='entry'&&t&&logged()){const {local,...meta}=t;await post('entry',j,{track:meta});go('lists/'+j)}
 if(a==='remove'&&confirm(l('Удалить?','Delete?'))){await remove(k);render()}
 if(a==='share'){
 const url=location.href.split('#')[0]+'#'+cmd.slice(6)
 try{await navigator.clipboard.writeText(url);notify(l('Ссылка скопирована','Link copied'))}catch{prompt(l('Ссылка','Link'),url)}
 }
 if(a==='edit'&&logged()){const p=mine('profile','')?.body;show(l('Профиль','Profile'),form('edit',label(l('Фото профиля','Profile photo'),'<input type="file" name="image" accept="image/jpeg,image/png,image/webp">')+(p?.photo?'<label><input type="checkbox" name="clear"> '+l('Удалить фото','Remove photo')+'</label>':'')+input('bio',l('О себе','Bio'),p?.bio||'','maxlength="240"')+input('hue',l('Цвет аватара','Avatar hue'),p?.hue||27,'type="range" min="0" max="360"'),l('Сохранить','Save')))}
 if(a==='logout'){pause();save();flush();await api('logout',{});user=null;restore();go('studio')}
 if(a==='password'||a==='delete-account'){
 show(a==='password'?l('Смена пароля','Change password'):l('Удалить аккаунт и все публикации?','Delete account and all posts?'),form(a,input('oldPassword',l('Текущий пароль','Current password'),'','type="password" required')+(a==='password'?input('password',l('Новый пароль, от 12 символов','New password, at least 12 characters'),'','type="password" minlength="12" required'):''),a==='password'?l('Сохранить','Save'):l('Удалить навсегда','Delete permanently')))
 }
 if(a==='export'){
 save();const data={...(user?await api('export'):{}),drafts:queue.map(t=>[t,get('draft.'+(user?.id||'guest')+'.'+t.id,null)])}
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));link.download='Sonarate.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
 }
 if(a==='legal')show(l('Правила Sonarate','Sonarate terms'),legal(ru)+(online?btn('contact','send',l('Написать оператору','Contact operator'),'primary'):''))
 if(a==='contact')show(l('Написать оператору','Contact operator'),form(a,input('reply',l('Почта для ответа','Reply email'),'','required type="email" maxlength="160"')+label(l('Обращение','Message'),'<textarea required name="message" maxlength="2000"></textarea>')+'<small>'+l('Текст и адрес получит только оператор приложения.','Only the operator can access your message and email.')+'</small>',l('Отправить','Submit')))
 if(a==='about')show('Sonarate', '<p>'+l('Выберите оценку от 10 до 0. Она действует до следующего изменения. Итог зависит от того, сколько времени вы слушали с каждой оценкой. Паузы и пропуски не учитываются.','Select a rating from 10 to 0. It holds until you change it. Overall is weighted by time. Pauses and skipped sections do not count.')+'</p><p>'+l('Введите название или ссылку YouTube и выберите видео. Оценка и текст следуют за плеером. Для музыки на другом устройстве есть отдельный таймер. Демо без звука.','Enter a YouTube title or link and select a video. Ratings and lyrics follow playback. Use the timer for music on another device. Demos are silent.')+'</p>'+btn('legal','info',l('Правила и лицензия','Terms and license')))
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-do]');if(!el||el.dataset.pending)return
 el.dataset.pending='1'
 try{await action(el.dataset.do)}catch(err){if(modal.open)show(l('Ошибка','Error'),empty(err.message));else notify(err.message)}finally{delete el.dataset.pending}
})
document.addEventListener('keydown',e=>{if(modal.open||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||!$('#scale')||e.ctrlKey||e.altKey||e.metaKey)return
 if(e.key==='Escape'&&clean){setClean(false);return}
 if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();if(!e.repeat)play()}
 if(/^\d$/.test(e.key))rate(+e.key)
})
document.addEventListener('submit',e=>{
 if(e.target.id!=='quick-search')return
 e.preventDefault()
 const q=e.target.elements.q.value.trim()
 if(q){search(q);findYoutube(q)}
})
modal.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target,[a,k]=f.dataset.form.split('/'),b=Object.fromEntries(new FormData(f))
 const submit=f.querySelector('.primary');submit.disabled=true
 try{
 if(a==='youtube')return await findYoutube(b.q)
 if(a==='lyrics')return await searchText(true,b)
 if(a==='report'){await api('report',{postId:k,reason:b.reason});modal.close();notify(l('Жалоба отправлена','Report submitted'));return}
 if(a==='edit'){
  b.photo=b.image?.size?await thumbnail(b.image):b.clear?'':mine('profile','')?.body.photo||''
  delete b.image;delete b.clear
 }
 if(a==='contact'){await api('contact',b);modal.close();notify(l('Обращение сохранено','Your message was received'));return}
 if(a==='search')return await find(b.q.trim())
 if(a==='manual'){
 const [m,s]=b.duration.split(':').map(Number);b.duration=m*60+s
 if(b.duration<1||b.duration>14400||!b.title.trim()||!b.artist.trim())throw Error(l('Проверьте данные','Check values'))
 b.id=trackId(b);b.art=tracks.length%12
 await select(trackOf(b.id)||b)
 return
 }
 if(a==='newlist'){
 const p=await post('list','',{name:b.name,editors:b.editors.split(',').map(s=>s.trim().replace(/^@/,'')).filter(Boolean)})
 if(k)await action('entry/'+k+'/'+p.id);else go('lists/'+p.id);return
 }
 if(a==='comment'||a==='edit'){await post(a==='edit'?'profile':'comment',k||'',b);modal.close();render();return}
 pause();save()
 const res=await api(a,b);const prior=user
 await sync()
 if(a==='delete-account'){for(const name of Object.keys(localStorage))if(name.startsWith('sn.draft.'+prior.id+'.'))localStorage.removeItem(name);restore();go('studio');return}
 if(prior?.id!==user?.id){if(get(draftKey(),null))restore();recoverDraft()}
 modal.close();render()
 if(res.recovery)show(l('Сохраните код восстановления','Save your recovery code'),'<p>'+l('Без него забытый пароль восстановить нельзя. Код показывается один раз.','This is the only way to recover your account. This code is shown once.')+'</p><code>'+esc(res.recovery)+'</code>'+btn('close','check',l('Я сохранил код','I saved it'),'primary'))
 }catch(err){f.querySelector('.error').textContent=err.message}finally{submit.disabled=false}
})
let versions=[],versionTrack='',albumQueue=[],clean=false
const pulse=createPulse(audio),clock=beatClock(pulse.tap)
const external=()=>get('auto',false)
function options(){
 show(l('Обложки и тексты','Artwork and lyrics'),'<p>'+l('Автопоиск передаёт название, исполнителя, длительность и сетевой адрес внешним сервисам. Песни и тексты сохраняются в браузере. Встроенные обложки и ваши тексты имеют приоритет. Используйте материалы с разрешения правообладателей.','Auto search shares the title, artist, duration and network address with external services. Audio and lyrics stay in the browser. Embedded artwork and your lyrics take priority. Use authorized material.')+'</p><p>MusicBrainz · Cover Art Archive · Unison · LRCMux · LRC.red · LRCLIB · LyricsPlus</p><div class="choices">'+btn('auto','search',external()?l('Отключить автопоиск','Disable auto search'):l('Включить автопоиск','Enable auto search'),'primary')+btn('artwork','disc-3',l('Найти обложку сейчас','Find artwork now'))+btn('lyrics','mic-vocal',l('Найти текст сейчас','Find lyrics now'))+'</div>')
}
function hasText(id){
 try{return !!JSON.parse(localStorage.getItem('sonarate.lyrics.'+id))?.source?.trim()}catch{return false}
}
function autoLookup(){
 if(!external()||trial())return
 if(!pictures[track.id])fetchArt(false)
 if(!hasText(track.id))searchText(false)
}
async function fetchArt(manual){
 if(trial())return notify(l('Добавьте свою песню','Add your own track'))
 const t=track,g=gen
 if(manual)notify(l('Ищу обложку…','Looking for artwork…'))
 const result=await lookupCover(t).catch(()=>null)
 if(g!==gen||!manual&&(!external()||pictures[t.id]))return
 if(!result?.blob){if(manual)notify(l('Обложка не найдена','Artwork unavailable'));return}
 const url=URL.createObjectURL(result.blob)
 let color
 try{color=await theme(url)}catch{URL.revokeObjectURL(url);return}
 if(g!==gen){URL.revokeObjectURL(url);return}
 if(pictures[t.id])URL.revokeObjectURL(pictures[t.id])
 pictures[t.id]=url;colors[t.id]=color
 if(result.release)t.release=result.release
 if(result.album&&!t.album)t.album=result.album
 updateQueue();appearance()
 for(const img of $$('.cover,[data-do="choose/'+t.id+'"] img'))img.src=url
}
function lyricSearch(){
 show(l('Найти текст','Find lyrics'),form('lyrics',input('title',l('Название','Title'),track.title,'required maxlength="140"')+input('artist',l('Исполнитель','Artist'),track.artist,'required maxlength="140"')+'<small>'+l('Название, исполнитель, длительность и IP будут доступны этим сервисам. Выбирайте тексты, которые имеете право использовать.','These services receive title, artist, duration and IP. Choose lyrics you have permission to use.')+'<br>Unison · LRCMux · LRC.red · LRCLIB · LyricsPlus</small>',l('Проверить 5 источников','Search 5 sources'))+'<div id="variants" aria-live="polite"></div>'+btn('options','settings',l('Настроить автопоиск','Auto search settings')))
 if(versionTrack===track.id&&versions.length)showVersions($('#variants'))
}
function showVersions(out){
 out.innerHTML=versions.map((v,i)=>'<button type="button" class="variant" data-do="version/'+i+'"><b>'+esc(v.provider)+' · '+({word:l('по словам','word sync'),line:l('по строкам','line sync'),plain:l('без времени','plain')})[v.mode]+'</b><small>'+esc(v.artist)+' · '+esc(v.title)+'</small></button>').join('')||empty(l('Совпадений нет или сервисы недоступны. Уточните запрос либо импортируйте LRC или TTML.','No matches or services unavailable. Refine the query or import LRC or TTML.'))
}
function applyText(v){
 if(!v||versionTrack!==track.id)return
 const root=$('#lyrics')
 if(root)root.dispatchEvent(new CustomEvent('sonarate-lyrics',{detail:v.source}))
 else localStorage.setItem('sonarate.lyrics.'+track.id,JSON.stringify({source:v.source,offset:0}))
}
let lookupSeq=0
async function searchText(manual,query={}){
 const g=gen,seq=++lookupSeq,out=manual?$('#variants'):null
 if(out)out.textContent=l('Ищу варианты…','Checking sources…')
 const matches=await lookupLyrics({...track,...query}).catch(()=>[])
 if(g!==gen||seq!==lookupSeq)return
 versions=matches;versionTrack=track.id
 if(out)showVersions(out)
 else if(external()&&!hasText(track.id)&&!$('.sr-lyrics-editor:not([hidden])')){
  const normalize=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'')
  const match=versions.find(v=>normalize(v.title)===normalize(track.title)&&normalize(v.artist)===normalize(track.artist))
  if(match)applyText(match)
 }
}
let youtube=null
function releaseVideo(){
 if(!youtube)return
 const old=youtube;youtube=null
 if(playing){playing=false;save(true);flush()}
 old.destroy()
}
function runVideo(){
 const id=youtubeId(track.id)
 if(!id||source||!$('#video'))return
 if(fileMode)return notify(l('Для YouTube откройте веб-версию Sonarate','Use the hosted version for YouTube'))
 releaseVideo()
 const panel=$('#video')
 panel.hidden=false
 panel.innerHTML='<div id="screen"><div id="yt-host"></div></div><div class="line"><small id="yt-status" role="status"></small>'+btn('search','search',l('Другое видео','Another video'))+'</div>'
 const screen=$('#screen'),status=$('#yt-status')
 status.textContent=l('Подключаю YouTube…','Connecting to YouTube…')
 screen.scrollIntoView({block:'nearest',behavior:'instant'})
 const normal=l('YouTube · Оценка синхронизирована','YouTube · Ratings synced')
 youtube=mountYoutube($('#yt-host'),id,{
  position:()=>at>=track.duration?0:at,
  ready(){status.textContent=normal},
  blocked(){status.textContent=l('Нажмите ▶ на видео. Оценка начнётся автоматически.','Press ▶ in the video to start rating.')},
  error(){
   const wasPlaying=playing
   playing=false;youtube=null
   if(wasPlaying){save(true);flush()}
   screen.hidden=true
   status.textContent=l('Не удалось открыть плеер. Проверьте блокировку YouTube или выберите другое видео.','Player unavailable. Check your YouTube settings or try another video.')
   paint()
  },
  update(s){
   if(!youtube)return
   const wasPlaying=playing
   const pos=Math.max(0,Math.min(track.duration,s.time))
   if(s.count)engine.tick(pos);else engine.seek(pos)
   at=pos;playing=s.playing
   if(playing)status.textContent=normal
   if(wasPlaying&&!playing){save(true);flush()}
   if(playing&&Date.now()-lastSave>2000){save(true);lastSave=Date.now()}
   paint()
   if(s.ended&&engine.stats().coverage>=.8&&!modal.open)publish()
  }
 })
}
function trackRows(){
 return showGraph?'<div id="plot"></div>':'<div class="queue">'+queue.map((t,i)=>row(t,i)).join('')+'</div>'
}
function setClean(value){
 clean=value;document.documentElement.classList.toggle('clean',clean)
 const el=$('[data-do=clean]')
 if(el){el.innerHTML=ico(clean?'minimize-2':'maximize-2');el.title=clean?l('Выйти','Exit'):l('Чистый режим','Clean mode');el.setAttribute('aria-label',el.title)}
 scrollTo(0,0)
}
function discover(){
 const featured=new Map(),artists=new Set(),groups=new Map()
 for(const p of rates()){
  const t=p.body.track
  if(t.album)featured.set(t.release||t.album+' '+t.artist,t)
  artists.add(p.username)
  if(!groups.has(p.ref))groups.set(p.ref,[])
  groups.get(p.ref).push(p.body.average)
 }
 return '<section class="page">'+heading(l('Открытия','Discover'),btn('search','search',l('Поиск','Search')))+
 heading(l('Слушатели','Listeners'),'')+'<div class="listeners">'+([...artists].slice(0,20).map(n=>'<button data-do="go/user/'+n+'">'+avatar(n)+'@'+esc(n)+'</button>').join('')||empty(l('Здесь появятся авторы первых оценок.','The first reviewers will appear here.')))+'</div>'+
 heading(l('Альбомы','Albums'),'')+([...featured.values()].slice(0,20).map(t=>btn('album/'+t.id,'disc-3',t.album+' · '+t.artist,'listcard')).join('')||empty(l('Альбомы появятся после публикации оценок.','Albums appear when tracks are rated.')))+
 heading(l('Новые подборки','New lists'),btn('go/lists','arrow-right',l('Все','All')))+posts.filter(p=>p.kind==='list').slice(0,6).map(listCard).join('')+
 heading(l('Высокие оценки','Top rated'),'')+[...groups].map(([id,values])=>({id,avg:mean(values)})).sort((a,b)=>b.avg-a.avg).slice(0,12).map(({id,avg},i)=>row(trackOf(id),i,'<b class="badge">'+score(avg)+'</b>','song')).join('')+'</section>'
}
async function album(t){
 const local=Array.from(new Map([...queue,...rates().map(x=>x.body.track),...searchHits.values()].filter(z=>z.album===t.album&&z.artist===t.artist).map(z=>[z.id,z])).values())
 show(t.album,'<div id="album"></div>')
 const el=$('#album')
 function display(ts,caption){
  albumQueue=ts
  ts.forEach(x=>searchHits.set(x.id,x))
  const averages=ts.map(x=>mean(rates().filter(p=>p.ref===x.id).map(p=>p.body.average))).filter(n=>n!=null)
  el.innerHTML='<p>'+esc(t.artist)+' · '+caption+'</p><div class="line">'+btn('enqueue','list-plus',l('В треклист','Queue album'))+'<b>'+l('Средняя','Average')+' · '+score(mean(averages))+' ('+averages.length+'/'+ts.length+')</b></div>'+ts.map((x,i)=>row(x,i,ico('chevron-right'))).join('')
 }
 const demo=t.id.startsWith('demo-')
 display(local,demo?l('Демо','Demo'):'MusicBrainz…')
 if(demo)return
 const ts=(await albumTracks(t).catch(()=>[])).filter(x=>x.duration>=1&&x.duration<=14400)
 if($('#album')!==el)return
 display(ts.length?ts:local,ts.length?'MusicBrainz':l('Только доступные записи','Available tracks only'))
}
function statsPanel(rs){
 if(!rs.length)return ''
 const {artists,seconds,buckets}=distribution(rs)
 return '<article><div class="line"><strong>'+l('Распределение оценок','Rating distribution')+'</strong><small>'+artists+l(' исполнителей',' artists')+' · '+time(seconds)+'</small></div><div class="histogram">'+buckets.map((n,i)=>'<div><small>'+n+'</small><i style="height:'+Math.round(52*n/Math.max(...buckets))+'px"></i>'+i+'</div>').join('')+'</div></article>'
}
async function admin(){
 const {notices,reports,blocks}=await api('admin')
 const mod=(a,id,caption)=>btn('moderate/'+a+'/'+id,'',caption)
 const open=reports.filter(r=>r.status==='open')
 show(l('Модерация','Moderation'),heading(l('Обращения','Inbox'),String(notices.length))+notices.map(n=>'<article><b>'+esc(n.reply)+'</b><p>'+esc(n.message)+'</p>'+mod('delete-notice',n.id,l('Удалить','Delete'))+'</article>').join('')+
 heading(l('Жалобы','Reports'),String(open.length))+open.map(r=>{
 const p=posts.find(p=>p.id===r.post_id)
 return '<article><b>'+esc(r.reason)+'</b><p>'+esc(p?'@'+p.username+' · '+(p.body.text||p.body.track?.title||p.body.bio||p.body.name||p.kind):l('Удалено','Removed'))+'</p><div class="filters">'+(p?mod('remove',p.id,l('Удалить','Remove'))+mod('block',p.owner,l('Запретить публикации','Block posts')):'')+mod('resolve',r.id,l('Закрыть','Resolve'))+mod('dismiss',r.id,l('Отклонить','Dismiss'))+'</div></article>'
 }).join('')+heading(l('Ограничения','Blocks'),String(blocks.length))+blocks.map(b=>mod('unblock',b.user_id,l('Снять','Unblock')+' · '+(posts.find(p=>p.owner===b.user_id)?.username||b.user_id.slice(0,8)))).join(''))
}

async function start(){
 try{await sync()}catch{online=false;notify(l('Сервер недоступен. Студия работает локально.','Server unavailable. Studio is running locally.'))}
 await loadTrack(track)
}
start()
