// Read timestamped text from a local TTML file. Require absolute media times.
export function fromTTML(text){
 if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('TTML')
 const xml=new DOMParser().parseFromString(text,'application/xml')
 if(xml.documentElement.localName!=='tt'||xml.querySelector('parsererror'))throw Error('TTML')
 function clock(time){
  if(!time||!/^(?:\d+:){0,2}\d+(?:\.\d+)?(?:ms|s)?$/.test(time))return null
  let ms=Math.round(time.replace(/m?s$/,'').split(':').reduce((n,x)=>n*60+Number(x),0)*(time.endsWith('ms')?1:1000))
  return Math.floor(ms/60000)+':'+String(Math.floor(ms%60000/1000)).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0')
 }
 const lines=[]
 for(const p of xml.getElementsByTagNameNS('*','p')){
 let start=clock(p.getAttribute('begin')),line=''
 for(const node of Array.from(p.childNodes)){
  if(node.nodeType!==3&&node.nodeType!==1)continue
  if(node.nodeType===1&&[...node.attributes].some(a=>a.localName==='role'&&/x-(translation|roman|bg)/.test(a.value)))continue
  const txt=node.textContent.replace(/[<>\[\]]/g,'').replace(/\s+/g,' ')
  const t=clock(node.getAttribute?.('begin'))
  if(t){start??=t;line+='<'+t+'>'}
  line+=txt
 }
 const end=clock(p.getAttribute('end'))
 if(start&&line.trim())lines.push('['+start+']'+line.trim()+(end&&line.includes('<')?'<'+end+'>':''))
 }
 if(!lines.length)throw Error('TTML')
 return lines.join('\n')
}
