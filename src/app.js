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
const image=t=>pictures[t.id]||cover(t.art||0)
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
 const errors={'Invalid credentials':'Неверный логин или пароль','Invalid password':'Неверный пароль','Username unavailable':'Имя занято','Invalid recovery credentials':'Проверьте логин и код восстановления','Too many attempts. Try again later.':'Слишком много попыток. Попробуйте позже.',missing:'Не найдено',invalid:'Проверьте введённые данные',coverage:'Оцените 80% песни',forbidden:'Доступ запрещён',server:'Ошибка сервера',limit:'Слишком много запросов'}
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
function save(){
 if(!engine)return
 put(draftKey(),{segments:engine.segments,at,value:engine.value,duration:track.duration})
 put('now',track.id)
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
 source='';audio.pause();audio.removeAttribute('src');audio.load()
 if(t.local){
 const data=sessionFiles[t.id]||await localFile(t.id).catch(()=>null)
 if(g!==gen)return
 if(data){
 if(!media[t.id])media[t.id]=URL.createObjectURL(data.file)
 source=media[t.id];audio.src=source;audio.volume=gain
 if(data.image&&!pictures[t.id]){pictures[t.id]=URL.createObjectURL(data.image);colors[t.id]=await theme(pictures[t.id]).catch(()=>null)}
 }else notify(l('Файл недоступен. Добавьте его снова.','File missing. Import it again.'))
 }
 if(g!==gen)return
 restore();appearance();render()
}
function sample(){
 if(!playing)return
 const t=Math.max(0,Math.min(track.duration,source?audio.currentTime:base+performance.now()/1000))
 engine.tick(t);at=t
}
function pause(){
 if(!playing)return
 sample();playing=false;audio.pause();save();paint()
}
function seek(t){
 sample();at=Math.min(track.duration,Math.max(0,t));engine.seek(at)
 base=at-performance.now()/1000;if(source)audio.currentTime=at;save();paint()
}
async function play(){
 if(playing){pause();return}
 if(at>=track.duration)seek(0)
 if(track.local&&!source){notify(l('Добавьте локальный файл заново','Import your local file again'));return}
 if(source){audio.currentTime=at;try{await audio.play()}catch{return notify(l('Формат не поддерживается браузером','Format not supported'))}}
 base=at-performance.now()/1000;playing=true;paint()
}
function rate(v){
 sample();engine.rate(at,Math.min(10,Math.max(0,v)));save();paint()
}
function finish(){if(!playing)return;engine.tick(track.duration);at=track.duration;playing=false;audio.pause();save();paint()
 if(trial())notify(l('Демо завершено','Demo finished'));else publish()}
audio.onended=finish
audio.onpause=()=>{if(source&&!audio.ended&&playing&&audio.paused)pause()}
setInterval(()=>{if(!playing)return;sample();if(at>=track.duration)return finish();paint();if(Date.now()-lastSave>2000){save();lastSave=Date.now()}},120)
addEventListener('pagehide',()=>{sample();save()})
function go(url){modal.close();if(location.hash==='#'+url)render();else location.hash=url}
async function select(t){
 if(!t)return
 pause();save();track=t
 if(!queue.some(q=>q.id===t.id)){tracks.unshift(t);updateQueue()}
 modal.close();if(location.hash!=='#studio')history.replaceState(null,'','#studio')
 await loadTrack(t)
}
function updateQueue(){queue=[...tracks,...demos];put('tracks',tracks)}
function nav(){
 const items=[['studio','audio-lines',l('Студия','Studio')],['hot','flame',l('Горячее','Hot songs')],['lists','list-music',l('Подборки','Lists')]]
 $('#bar').innerHTML='<div class="navwrap"><button class="brand" data-do="go/studio">'+ico('audio-lines',34)+'Sonarate</button><nav>'+items.map(([url,ic,n])=>btn('go/'+url,ic,n,route===url?'current':'')).join('')+'</nav><div class="navtail">'+ib('search','search',l('Поиск','Search'))+btn('lang','',lang.toUpperCase(),'lang')+(user?btn('go/user/'+user.username,'user',user.username,'signin'):btn('account','user',l('Войти','Sign in'),'signin'))+'</div></div>'
 $('#bottom').innerHTML='<span>Sonarate &nbsp;·&nbsp; α 0.1</span>'+btn('legal','',l('Правила и конфиденциальность','Terms & privacy'))+btn('about','',l('О проекте','About'))+ib('settings','settings',l('Настройки','Settings'))
}
function render(){
 lyricsDestroy?.();lyricsDestroy=null
 document.documentElement.lang=lang
 const [tab,arg]=(location.hash.slice(1)||'studio').split('/')
 route=tab;nav()
 let content=tab==='hot'?hot():tab==='lists'?lists(arg):tab==='user'?profile(arg):tab==='song'?song(arg):studio()
 $('#view').innerHTML=content
 if($('#lyrics'))mountReader()
 if($('#scale'))bindScale()
 paint()
}
addEventListener('hashchange',()=>{render();scrollTo(0,0)})
function mountReader(){
 try{if(track.id==='demo-1'&&!localStorage.getItem('sonarate.lyrics.demo-1'))localStorage.setItem('sonarate.lyrics.demo-1',JSON.stringify({source:demoText,offset:0}))}catch{}
 lyricsDestroy=mountLyrics($('#lyrics'),{lang,key:track.id,getTime:()=>at,seek})
 const root=$('#lyrics')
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
 const now=trial()?l('Демо без звука','Silent demo'):track.local?l('Локальный файл','Local file'):l('Внешний таймер','External timer')
 const labels=ru?['Шедевр','Потрясающе','Отлично','Хорошо','Неплохо','Средне','Слабо','Плохо','Ужасно','Кошмар','Мимо']:['Perfect','Amazing','Great','Good','Decent','Okay','Weak','Bad','Awful','Terrible','Skip']
 return `<div class="studio"><section class="left">
 <div class="hero"><img class="cover" src="${image(track)}" alt=""><div class="meta">
 <button class="eyebrow" data-do="add">${ico(trial()?'audio-lines':track.local?'headphones':'timer',16)}${now}</button>
 <h1>${esc(track.title)}</h1><p>${esc(track.artist)}</p>
 <div class="credit">${l('Оценивает','Rating by')} <button data-do="${user?'go/user/'+user.username:'account'}">${esc(user?'@'+user.username:l('Гость','Guest'))}</button></div></div>
 <div class="overall"><span>Overall</span><div class="ring"><svg viewBox="0 0 112 112"><circle cx="56" cy="56" r="51"/><circle id="arc" cx="56" cy="56" r="51" pathLength="100"/></svg><strong id="score">–</strong><small>/ 10</small></div></div></div>
 <section class="scalearea"><div id="scale" role="slider" aria-label="${l('Оценка','Rating')}" aria-valuemin="0" aria-valuemax="10" tabindex="0"><div id="marker"></div>${labels.map((v,i)=>'<div class="cell" style="--level:'+i+'"><b>'+(10-i)+'</b><small>'+v+'</small></div>').join('')}</div></section>
 <div class="transport">${ib('prev','skip-back',l('Предыдущая','Previous'))}${ib('play','play',l('Воспроизвести','Play'),'play')}${ib('next','skip-forward',l('Следующая','Next'))}
 <time id="at"></time><div id="wave">${waveform()}<input type="range" min="0" max="${track.duration}" step="0.01" value="${at}" id="seek" aria-label="${l('Перемотка','Seek')}"></div><time>${time(track.duration)}</time>
 ${source?ib('volume',gain?'volume-2':'volume-x',l('Громкость','Volume')):ib('reset','rotate-ccw',l('Сбросить сессию','Reset session'))}</div>
 <div class="sectionline"><div class="tabs">${btn('queue','list-music',l('Треклист','Tracklist'),!showGraph?'selected':'')}${btn('graph','chart-spline',l('График','Graph'),showGraph?'selected':'')}</div>${btn('add','plus',l('Добавить','Add track'),'add')}</div>
 ${showGraph?'<div id="plot"></div>':'<div class="queue">'+queue.map((t,i)=>row(t,i)).join('')+'</div>'}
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
function avatar(name){return '<span class="avatar" style="--hue:'+(pp(name,'profile')[0]?.body.hue??27)+'">'+esc(name[0]?.toUpperCase())+'</span>'}
function review(p,withGraph=false){
 const likes=posts.filter(x=>x.kind==='like'&&x.ref===p.id),comments=posts.filter(x=>x.kind==='comment'&&x.ref===p.id).reverse()
 return `<article><div class="line"><button data-do="go/user/${p.username}">${avatar(p.username)}@${esc(p.username)}</button><small>${new Date(p.ts).toLocaleDateString(ru?'ru':'en')}</small>${own(p)?ib('remove/'+p.id,'trash-2',l('Удалить','Delete')):''}</div>
 <div class="line"><button class="songtitle" data-do="song/${p.ref}">${esc(p.body.track.title)} · ${esc(p.body.track.artist)}</button><b class="badge">${score(p.body.average)}</b></div>
 ${withGraph?graph(curve(p.body.track.duration,p.body.segments),p.body.track.duration):''}
 <div class="line">${btn('like/'+p.id,'heart',String(likes.length),likes.some(own)?'liked':'')}${btn('comment/'+p.id,'message-circle',String(comments.length))}${ib('share/song/'+p.ref,'share-2',l('Поделиться','Share'))}</div>
 ${comments.map(c=>'<div class="comment"><button data-do="go/user/'+c.username+'">@'+esc(c.username)+'</button> '+esc(c.body.text)+(own(c)||own(p)?ib('remove/'+c.id,'x',l('Удалить','Delete')):'')+'</div>').join('')}</article>`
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
 (artists.length?'<p>'+l('Избранные исполнители','Top artists')+' · '+esc(artists.join(', '))+'</p>':'')+
 (!personal&&user?'<p>'+l('Совместимость','Compatibility')+' · '+(match==null?l('Нет общих оценок','No shared ratings'):Math.round(match)+'% ('+overlap.length+')')+'</p>':'')+
 (personal?btn('settings','settings',l('Настройки','Settings')):'')+
 pp(name,'list').map(listCard).join('')+rs.map(p=>review(p)).join('')+'</section>'
}
function listCard(p){return '<button class="listcard" data-do="go/lists/'+p.id+'">'+ico('list-music',25)+'<b>'+esc(p.body.name)+'</b><small>@'+esc(p.username)+'</small>'+ico('chevron-right')+'</button>'}
function editable(p){return own(p)||p.body.editors.includes(user?.username)}
function lists(id){
 const all=posts.filter(p=>p.kind==='list'),p=all.find(p=>p.id===id)
 if(!p)return '<section class="page">'+heading(l('Подборки','Lists'),btn('newlist','plus',l('Создать','Create'),'primary'))+(all.map(listCard).join('')||empty(l('Создайте первую подборку и пригласите друзей по никнейму.','Create your first list and invite friends by username.')))+'</section>'
 return '<section class="page">'+heading(p.body.name,own(p)?ib('remove/'+p.id,'trash-2',l('Удалить','Delete')):'')+'<div class="line">'+esc([p.username,...p.body.editors].map(n=>'@'+n).join(' · '))+ib('share/lists/'+p.id,'share-2',l('Поделиться','Share'))+'</div>'+
 (editable(p)?btn('pick/'+p.id,'plus',l('Добавить трек','Add a track')):'')+posts.filter(x=>x.kind==='entry'&&x.ref===id).reverse().map((x,i)=>row(x.body.track,i,(own(x)||own(p))?ib('remove/'+x.id,'x',l('Удалить','Remove')):ib('song/'+x.body.track.id,'chevron-right',l('Открыть','Open')))).join('')+'</section>'
}
function add(){
 show(l('Добавить трек','Add a track'),'<div class="choices">'+btn('upload','folder-open',l('Выбрать аудиофайлы','Choose audio files'))+btn('search','search',l('Поиск по каталогу','Search catalog'))+btn('manual','timer',l('Таймер для внешнего плеера','External player timer'))+'</div><p>'+l('Файлы остаются в вашем браузере. Для музыки на другом устройстве запустите таймер одновременно с песней.','Files stay in this browser. Start the timer together with your song on another device.')+'</p>')
}
function search(){
 show(l('Поиск','Search'),form('search','<input name="q" type="search" autofocus required placeholder="'+l('Трек, исполнитель или @пользователь','Song, artist or @username')+'">',l('Искать','Search'))+'<div id="results"></div><small>'+l('Поиск по названию обращается к MusicBrainz. Запросы @ остаются в Sonarate.','Title searches use MusicBrainz. @ searches stay in Sonarate.')+'</small>')
}
let lastSearch=0
async function find(q){
 const res=$('#results'),lower=q.toLowerCase(),people=[...new Set(posts.map(p=>p.username))].filter(n=>n.includes(lower.replace(/^@/,'')))
 const known=Array.from(new Map([...queue,...rates().map(x=>x.body.track)].map(t=>[t.id,t])).values()).filter(t=>(t.title+' '+t.artist+' '+t.album).toLowerCase().includes(lower))
 res.innerHTML=people.map(n=>btn('go/user/'+n,'user','@'+n)).join('')+known.map((t,i)=>row(t,i,ico('chevron-right'))).join('')
 if(q.startsWith('@')){if(!people.length)res.innerHTML=empty(l('Нет публичных профилей','No public profiles'));return}
 const ext=document.createElement('div');res.append(ext)
 ext.innerHTML='<div class="line">'+['YouTube','Spotify'].map((n,i)=>'<a target="_blank" rel="noopener noreferrer" href="'+(i?'https://open.spotify.com/search/':'https://www.youtube.com/results?search_query=')+encodeURIComponent(q)+'">'+n+ico('arrow-up-right',15)+'</a>').join('')+'</div>'
 const found=document.createElement('div');res.append(found);found.textContent=l('Поиск в MusicBrainz…','Searching MusicBrainz…')
 try{
 if(Date.now()-lastSearch<1200)throw Error();lastSearch=Date.now()
 const r=await fetch('https://musicbrainz.org/ws/2/recording/?fmt=json&limit=12&query='+encodeURIComponent(q),{signal:AbortSignal.timeout(6200)})
 if(!r.ok)throw Error()
 const ts=(await r.json()).recordings.filter(t=>/^[a-f0-9-]{36}$/.test(t.id)&&t.length>=1000&&t.length<=14400000).map((t,i)=>({id:t.id,title:t.title.slice(0,140),artist:(t['artist-credit']||[]).map(a=>a.name).join(', ').slice(0,140)||'—',art:i%12,duration:t.length/1000,album:(t.releases?.[0]?.title||'').slice(0,140)}))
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
 show(l('Настройки','Settings'),'<div class="choices">'+btn('lang','languages',ru?'English':'Русский')+btn('export','download',l('Экспорт моих оценок','Export my ratings'))+(user?btn('password','lock-keyhole',l('Сменить пароль','Change password'))+btn('logout','log-out',l('Выйти','Sign out'))+btn('delete-account','trash-2',l('Удалить аккаунт','Delete account')):btn('account','user',l('Войти','Sign in')))+btn('legal','info',l('Правила и конфиденциальность','Terms & privacy'))+'</div>')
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
 localStorage.removeItem('sonarate.lyrics.'+k);localStorage.removeItem('sn.draft.'+(user?.id||'guest')+'.'+k);modal.close();render()
 }
 if(a==='album'&&t){
 const list=Array.from(new Map([...queue,...rates().map(x=>x.body.track),...searchHits.values()].filter(z=>z.album===t.album&&z.artist===t.artist).map(z=>[z.id,z])).values())
 show(t.album,'<p>'+esc(t.artist)+' · '+l('Доступные записи','Available tracks')+'</p>'+list.map((x,i)=>row(x,i,ico('chevron-right'))).join(''))
 }
 if(a==='graph'||a==='queue'){showGraph=a==='graph';render()}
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
 if(a==='edit'&&logged()){const p=mine('profile','')?.body;show(l('Профиль','Profile'),form('edit',input('bio',l('О себе','Bio'),p?.bio||'','maxlength="240"')+input('hue',l('Цвет аватара','Avatar hue'),p?.hue||27,'type="range" min="0" max="360"'),l('Сохранить','Save')))}
 if(a==='logout'){pause();save();await api('logout',{});user=null;restore();go('studio')}
 if(a==='password'||a==='delete-account'){
 show(a==='password'?l('Смена пароля','Change password'):l('Удалить аккаунт и все публикации?','Delete account and all posts?'),form(a,input('oldPassword',l('Текущий пароль','Current password'),'','type="password" required')+(a==='password'?input('password',l('Новый пароль, от 12 символов','New password, at least 12 characters'),'','type="password" minlength="12" required'):''),a==='password'?l('Сохранить','Save'):l('Удалить навсегда','Delete permanently')))
 }
 if(a==='export'){
 save();const data={...(user?await api('export'):{}),drafts:queue.map(t=>[t,get('draft.'+(user?.id||'guest')+'.'+t.id,null)])}
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));link.download='Sonarate.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
 }
 if(a==='legal')show(l('Правила Sonarate','Sonarate terms'),legal(ru)+(online?btn('contact','send',l('Написать оператору','Contact operator'),'primary'):''))
 if(a==='contact')show(l('Написать оператору','Contact operator'),form(a,input('reply',l('Почта для ответа','Reply email'),'','required type="email" maxlength="160"')+label(l('Обращение','Message'),'<textarea required name="message" maxlength="2000"></textarea>')+'<small>'+l('Текст и адрес получит только оператор приложения.','Only the operator can access your message and email.')+'</small>',l('Отправить','Submit')))
 if(a==='about')show('Sonarate', '<p>'+l('Выберите оценку от 10 до 0. Она действует до следующего изменения. Итог зависит от того, сколько времени вы слушали с каждой оценкой. Паузы и пропуски не учитываются.','Select a rating from 10 to 0. It holds until you change it. Overall is weighted by time. Pauses and skipped sections do not count.')+'</p><p>'+l('Демонстрационные записи вымышлены и работают без звука. Добавьте свой аудиофайл или включите таймер. Пробел — старт и пауза.','Demo tracks are fictional and silent. Import an audio file or start the external timer. Press Space to play or pause.')+'</p>'+btn('legal','info',l('Правила и лицензия','Terms and license')))
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-do]');if(!el||el.dataset.pending)return
 el.dataset.pending='1'
 try{await action(el.dataset.do)}catch(err){if(modal.open)show(l('Ошибка','Error'),empty(err.message));else notify(err.message)}finally{delete el.dataset.pending}
})
document.addEventListener('keydown',e=>{if(modal.open||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||!$('#scale')||e.ctrlKey||e.altKey||e.metaKey)return
 if(e.code==='Space'){e.preventDefault();if(!e.repeat)play()}
 if(/^\d$/.test(e.key))rate(+e.key)
})
modal.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target,[a,k]=f.dataset.form.split('/'),b=Object.fromEntries(new FormData(f))
 const submit=f.querySelector('.primary');submit.disabled=true
 try{
 if(a==='contact'){await api('contact',b);modal.close();notify(l('Обращение сохранено','Your message was received'));return}
 if(a==='search')return await find(b.q.trim())
 if(a==='manual'){
 const [m,s]=b.duration.split(':').map(Number);b.duration=m*60+s
 if(b.duration<1||b.duration>14400||!b.title.trim()||!b.artist.trim())throw Error(l('Проверьте данные','Check values'))
 b.id=trackId(b);b.art=tracks.length%12;return await select(trackOf(b.id)||b)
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
 if(prior?.id!==user?.id&&get(draftKey(),null))restore()
 modal.close();render()
 if(res.recovery)show(l('Сохраните код восстановления','Save your recovery code'),'<p>'+l('Без него забытый пароль восстановить нельзя. Код показывается один раз.','This is the only way to recover your account. This code is shown once.')+'</p><code>'+esc(res.recovery)+'</code>'+btn('close','check',l('Я сохранил код','I saved it'),'primary'))
 }catch(err){f.querySelector('.error').textContent=err.message}finally{submit.disabled=false}
})
async function start(){
 try{await sync()}catch{online=false;notify(l('Сервер недоступен. Студия работает локально.','Server unavailable. Studio is running locally.'))}
 await loadTrack(track)
}
start()
