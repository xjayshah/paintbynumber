export function sampleImage(): Promise<Blob> {
  const c=document.createElement('canvas');c.width=1200;c.height=850;const x=c.getContext('2d')!
  const sky=x.createLinearGradient(0,0,0,850);sky.addColorStop(0,'#829bc9');sky.addColorStop(.55,'#d2b9cf');sky.addColorStop(1,'#efd9b4');x.fillStyle=sky;x.fillRect(0,0,1200,850)
  x.fillStyle='#f8d993';x.beginPath();x.arc(864,190,92,0,Math.PI*2);x.fill()
  const shape=(color:string,points:number[][])=>{x.fillStyle=color;x.beginPath();x.moveTo(points[0][0],points[0][1]);for(const p of points.slice(1))x.lineTo(p[0],p[1]);x.closePath();x.fill()}
  shape('#8d83a6',[[0,510],[225,238],[405,450],[580,250],[850,520],[1200,320],[1200,850],[0,850]])
  shape('#dcd5dd',[[151,327],[225,238],[290,314],[260,302],[237,318],[216,294],[192,321]])
  shape('#ede0dc',[[497,340],[580,250],[670,350],[626,328],[602,342],[577,310],[552,337]])
  shape('#605d81',[[0,580],[170,420],[360,610],[570,390],[760,570],[980,425],[1200,560],[1200,850],[0,850]])
  shape('#558481',[[0,660],[220,540],[460,650],[720,520],[1000,625],[1200,550],[1200,850],[0,850]])
  shape('#83a78b',[[0,710],[240,610],[470,715],[740,600],[1020,700],[1200,625],[1200,850],[0,850]])
  shape('#d6bb91',[[520,850],[595,750],[660,700],[698,645],[730,630],[714,690],[675,755],[655,850]])
  for(const [tx,ty,sc] of [[120,600,1],[270,650,.8],[990,630,1.1],[1080,700,.8],[780,640,.55]]){x.fillStyle='#67574f';x.fillRect(tx-7*sc,ty,14*sc,75*sc);for(let j=0;j<3;j++)shape(j===1?'#315b59':'#3d6e67',[[tx,ty-110*sc+j*30*sc],[tx-50*sc,ty+15*sc+j*20*sc],[tx+50*sc,ty+15*sc+j*20*sc]])}
  for(let i=0;i<28;i++){const px=(i*167)%1200,py=760+(i*47)%90;x.fillStyle=i%2?'#ecd2b1':'#dca9a5';x.beginPath();x.arc(px,py,4+(i%3)*2,0,Math.PI*2);x.fill()}
  return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error('Sample failed')),'image/png'))
}
