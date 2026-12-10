import type { Geometry, Point, Region, Settings } from './types'

export type View = 'Puzzle' | 'Filled' | 'Original'
export function layout(g:Geometry, resolution:number) {
  const scale=resolution/Math.max(g.width,g.height), iw=g.width*scale, ih=g.height*scale
  const margin=resolution*.035, columns=g.palette.length>26?2:1, legendWidth=resolution*(columns===2?.23:.14), row=Math.max(resolution*.026,ih/Math.max(18,Math.ceil(g.palette.length/columns)+2))
  let width=iw+legendWidth+margin*3, height=Math.max(ih+margin*2,row*(Math.ceil(g.palette.length/columns)+1)+margin*2)
  const cap=Math.min(1,Math.sqrt(16500000/(width*height)));width=Math.floor(width*cap);height=Math.floor(height*cap)
  return {width,height,scale:scale*cap,margin:margin*cap,legendWidth:legendWidth*cap,row:row*cap,columns,iw:iw*cap,ih:ih*cap}
}
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')
type Label = { x:number; y:number; size:number; number:number; background:boolean }
function labelsForRegion(region:Region,settings:Settings,ctx:CanvasRenderingContext2D):Label[] {
  const path=new Path2D(region.path),number=region.color+1,text=String(number),labels:Label[]=[]
  const bounds=(size:number)=>{
    ctx.font=`${size}px Arial, Helvetica, sans-serif`
    const m=ctx.measureText(text),halfWidth=Math.max(m.width/2,m.actualBoundingBoxLeft,m.actualBoundingBoxRight),halfHeight=Math.max(size*.48,(m.actualBoundingBoxAscent+m.actualBoundingBoxDescent)/2)
    return {halfWidth,halfHeight}
  }
  const fits=(p:Point,size:number)=>{
    const {halfWidth,halfHeight}=bounds(size),padding=settings.line/2+.35
    for(const dx of [-halfWidth-padding,0,halfWidth+padding])for(const dy of [-halfHeight-padding,0,halfHeight+padding])if(!ctx.isPointInPath(path,p.x+dx,p.y+dy,'evenodd'))return false
    return true
  }
  let interior:Point|undefined
  for(const p of region.points){
    if(labels.length>=settings.labels)break
    if(!ctx.isPointInPath(path,p.x,p.y,'evenodd'))continue
    interior??=p
    const desired=Math.min(48,Math.max(5,p.radius*.9),16*settings.numberSize/100)
    let size=desired
    while(size>5&&!fits(p,size))size=Math.max(5,size*.85)
    if(fits(p,size))labels.push({x:p.x,y:p.y,size,number,background:false})
  }
  // Keep detail intact. When the region is narrower than the minimum readable
  // glyph, a white halo protects the label from the surrounding outlines.
  if(!labels.length&&interior)labels.push({x:interior.x,y:interior.y,size:5,number,background:true})
  return labels
}
function labelContext():CanvasRenderingContext2D {
  const ctx=document.createElement('canvas').getContext('2d')!
  ctx.textAlign='center';ctx.textBaseline='middle'
  return ctx
}
export function svgSheet(g:Geometry,s:Settings,view:View='Puzzle',original?:string):string {
  const l=layout(g,s.resolution), x=l.margin+l.legendWidth+l.margin, y=l.margin, stroke=Math.max(.7,s.line*l.scale), font='Arial, Helvetica, sans-serif'
  let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${l.width}" height="${l.height}" viewBox="0 0 ${l.width} ${l.height}"><rect width="100%" height="100%" fill="white"/>`
  if(view==='Original'&&original) svg+=`<image href="${esc(original)}" x="${x}" y="${y}" width="${l.iw}" height="${l.ih}" preserveAspectRatio="none"/>`
  else {
    svg+=`<g transform="translate(${x} ${y}) scale(${l.scale})" stroke-linejoin="round" stroke-linecap="round">`
    for(const r of g.regions)svg+=`<path d="${r.path}" fill="${view==='Filled'?g.palette[r.color]:'white'}" fill-rule="evenodd" stroke="${view==='Filled'?'#333':'#000'}" stroke-width="${view==='Filled'?.35:s.line}"/>`
    if(view==='Puzzle'){const ctx=labelContext();for(const r of g.regions)for(const p of labelsForRegion(r,s,ctx)){const halo=p.background?' stroke="white" stroke-width="1.5" stroke-linejoin="round" paint-order="stroke fill"':'';svg+=`<text x="${p.x}" y="${p.y}" text-anchor="middle" dominant-baseline="central" font-family="${font}" font-size="${p.size}" fill="black"${halo}>${p.number}</text>`}}
    svg+='</g>'
  }
  svg+=`<rect x="${x}" y="${y}" width="${l.iw}" height="${l.ih}" fill="none" stroke="black" stroke-width="${stroke}"/>`
  const perColumn=Math.ceil(g.palette.length/l.columns), colWidth=l.legendWidth/l.columns
  g.palette.forEach((color,i)=>{const col=Math.floor(i/perColumn), row=i%perColumn, lx=l.margin+col*colWidth, ly=l.margin+l.row*(row+.35), sw=Math.min(l.row*.58,colWidth*.38), fs=Math.min(l.row*.48,colWidth*.22)
    svg+=`<text x="${lx+colWidth*.04}" y="${ly+sw/2}" dominant-baseline="central" font-family="${font}" font-size="${fs}" fill="black">${i+1}</text><rect x="${lx+colWidth*.34}" y="${ly}" width="${sw}" height="${sw}" rx="${sw*.13}" fill="${color}" stroke="#555" stroke-width="${Math.max(.7,l.scale*.35)}"/>`})
  return svg+'</svg>'
}
export async function canvasSheet(g:Geometry,s:Settings,view:View='Puzzle',original?:string, cancelled:()=>boolean=()=>false):Promise<HTMLCanvasElement> {
  const l=layout(g,s.resolution), canvas=document.createElement('canvas');canvas.width=l.width;canvas.height=l.height
  const ctx=canvas.getContext('2d')!;ctx.fillStyle='white';ctx.fillRect(0,0,l.width,l.height)
  const x=l.margin+l.legendWidth+l.margin,y=l.margin
  if(view==='Original'&&original){const image=new Image();image.src=original;await image.decode();if(cancelled())throw new Error('cancelled');ctx.drawImage(image,x,y,l.iw,l.ih)}
  else {ctx.save();ctx.translate(x,y);ctx.scale(l.scale,l.scale);ctx.lineJoin='round';ctx.lineCap='round'
    for(let i=0;i<g.regions.length;i++){if(cancelled())throw new Error('cancelled');const r=g.regions[i],p=new Path2D(r.path);ctx.fillStyle=view==='Filled'?g.palette[r.color]:'white';ctx.fill(p,'evenodd');ctx.strokeStyle=view==='Filled'?'#333':'#000';ctx.lineWidth=view==='Filled'?.35:s.line;ctx.stroke(p);if(i%150===0)await new Promise<void>(resolve=>setTimeout(resolve,0))}
    if(view==='Puzzle'){ctx.textAlign='center';ctx.textBaseline='middle';const measure=labelContext();for(const r of g.regions)for(const p of labelsForRegion(r,s,measure)){ctx.font=`${p.size}px Arial, Helvetica, sans-serif`;if(p.background){ctx.strokeStyle='white';ctx.lineWidth=1.5;ctx.lineJoin='round';ctx.strokeText(String(p.number),p.x,p.y)}ctx.fillStyle='black';ctx.fillText(String(p.number),p.x,p.y)}}ctx.restore()}
  ctx.strokeStyle='black';ctx.lineWidth=Math.max(.7,s.line*l.scale);ctx.strokeRect(x,y,l.iw,l.ih)
  const perColumn=Math.ceil(g.palette.length/l.columns),colWidth=l.legendWidth/l.columns
  g.palette.forEach((color,i)=>{const col=Math.floor(i/perColumn),row=i%perColumn,lx=l.margin+col*colWidth,ly=l.margin+l.row*(row+.35),sw=Math.min(l.row*.58,colWidth*.38),fs=Math.min(l.row*.48,colWidth*.22);ctx.font=`${fs}px Arial, Helvetica, sans-serif`;ctx.fillStyle='black';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(String(i+1),lx+colWidth*.04,ly+sw/2);ctx.beginPath();ctx.roundRect(lx+colWidth*.34,ly,sw,sw,sw*.13);ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#555';ctx.lineWidth=Math.max(.7,l.scale*.35);ctx.stroke()})
  return canvas
}
