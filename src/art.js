// Original on-device gallery. Deterministic covers for recordings without embedded artwork.
const cache=new Map()
export const palette=['#ff9b48','#93c4fc','#fa8474','#c0aaff','#f0c269','#8bdbbd','#f2a0be','#92ccd1','#ff8045','#acc281','#d696f5','#ffae79']
export function cover(id=0){
 if(cache.has(id))return cache.get(id)
 const n=620,canvas=document.createElement('canvas');canvas.width=canvas.height=n
 const c=canvas.getContext('2d'),colors=[['#210e10','#bd4216','#ff9e38','#fff3b1'],['#030a27','#3f62ac','#79cdfb','#d3ffed'],['#2a0311','#a3072d','#ff6248','#ffdcc9'],['#190538','#7346a6','#ec93f7','#ffe9e8'],['#33231c','#955128','#ffb627','#ffffce'],['#082b30','#0d7980','#7dd5ae','#eff98e']][id%6]
 let seed=81243+id*233
 function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 const x=[326,193,403,230,396,310][id%6],y=[273,199,390,454,244,222][id%6]
 const g=c.createRadialGradient(x,y,30,x,y,460)
 colors.slice().reverse().forEach((a,i)=>g.addColorStop([0,.31,.64,1][i],a))
 c.fillStyle=g;c.fillRect(0,0,n,n)
 for(let i=0;i<640;i++){c.fillStyle='rgba(255,244,210,'+rnd()*.65+')';c.fillRect(rnd()*n,rnd()*420,rnd()*2,rnd()*2)}
 const rad=[149,86,196,160,91,224][id%6]
 const circle=(r,color,xx=x,yy=y)=>{c.fillStyle=color;c.beginPath();c.arc(xx,yy,r,0,Math.PI*2);c.fill()}
 c.shadowColor=colors[2];c.shadowBlur=65
 circle(rad,colors[3]);c.shadowBlur=0
 if(id%3===1)circle(rad*.99,colors[0],x-rad*.29,y-19)
 if(id%3===2){c.globalAlpha=.6;for(let i=0;i<21;i++){c.strokeStyle=colors[0];c.lineWidth=1+i*.7;c.beginPath();c.moveTo(0,y+i*9);c.lineTo(n,y+i*9);c.stroke()}c.globalAlpha=1}
 // Atmospheric mountain ridges, with a bright river of reflected light.
 for(let k=0;k<8;k++){
   let f=Array.from({length:11},()=>rnd()*6.28),border=[]
   for(let j=0;j<=n;j++){
     let a=371+32*k-(.20+.025*k)*Math.abs(j-320)+18*Math.sin(j/96+k*3)
     for(let q=0;q<10;q++)a+=Math.sin(j*.012*Math.pow(1.95,q)+f[q])*(33/(1+.08*k))*Math.pow(.59,q)
     border.push(a)
   }
   c.fillStyle=k===0?colors[1]:colors[0];c.globalAlpha=k===7?1:.21+k*.074
   c.beginPath();c.moveTo(0,n);border.forEach((v,j)=>c.lineTo(j,v));c.lineTo(n,n);c.fill();c.globalAlpha=1
   for(let i=0;i<740;i++){let j=Math.floor(rnd()*n);c.fillStyle=colors[3];c.globalAlpha=rnd()*.14;c.fillRect(j,border[j]+rnd()*12,1,1)}c.globalAlpha=1
 }
 for(let i=0;i<2900;i++){
   let yy=rnd()*206,xx=322+Math.sin(yy/31)*yy*.24+(rnd()-.5)*(yy*.48+3)
   c.globalAlpha=rnd()*.68;c.fillStyle=colors[Math.floor(rnd()*3)+1];c.fillRect(xx,426+yy,rnd()*yy*.11+1,rnd()*1.7)
 }
 c.globalAlpha=1
 // grain
 const p=c.getImageData(0,0,n,n)
 for(let j=0;j<p.data.length;j+=4){let z=(rnd()+rnd()-1)*43;for(let k=0;k<3;k++)p.data[j+k]+=z}
 c.putImageData(p,0,0)
 const url=canvas.toDataURL('image/jpeg',.9);cache.set(id,url);return url
}
