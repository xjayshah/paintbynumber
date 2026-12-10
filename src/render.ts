import type { Geometry, Point, Region, Settings } from './types'

export type View = 'Puzzle' | 'Filled' | 'Original'
export function layout(g:Geometry, resolution:number, maxArea=16500000) {
  const scale=resolution/Math.max(g.width,g.height), iw=g.width*scale, ih=g.height*scale
  const margin=resolution*.035, columns=g.palette.length>26?2:1, legendWidth=resolution*(columns===2?.23:.14), row=Math.max(resolution*.026,ih/Math.max(18,Math.ceil(g.palette.length/columns)+2))
  let width=iw+legendWidth+margin*3, height=Math.max(ih+margin*2,row*(Math.ceil(g.palette.length/columns)+1)+margin*2)
  const cap=Math.min(1,Math.sqrt(maxArea/(width*height)),16384/Math.max(width,height));width=Math.floor(width*cap);height=Math.floor(height*cap)
  return {width,height,scale:scale*cap,margin:margin*cap,legendWidth:legendWidth*cap,row:row*cap,columns,iw:iw*cap,ih:ih*cap}
}
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')
export type Label = { x:number; y:number; size:number; number:number; bold:boolean }
export function labelsForRegion(region:Region,settings:Settings,ctx:CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D):Label[] {
  const path=new Path2D(region.path),number=region.color+1,text=String(number),labels:Label[]=[]
  const bounds=(size:number,bold:boolean)=>{
    ctx.font=`${bold?'bold ':''}${size}px Arial, Helvetica, sans-serif`
    const m=ctx.measureText(text),halfWidth=Math.max(m.width/2,m.actualBoundingBoxLeft,m.actualBoundingBoxRight),halfHeight=Math.max(size*.48,(m.actualBoundingBoxAscent+m.actualBoundingBoxDescent)/2)
    return {halfWidth,halfHeight}
  }
  const fits=(p:Point,size:number,padding:number,bold:boolean)=>{
    const {halfWidth,halfHeight}=bounds(size,bold),w=halfWidth+padding,h=halfHeight+padding
    for(let i=0;i<=8;i++){const t=i/4-1;for(const [dx,dy] of [[t*w,-h],[t*w,h],[-w,t*h],[w,t*h]])if(!ctx.isPointInPath(path,p.x+dx,p.y+dy,'evenodd'))return false}
    if(!ctx.isPointInPath(path,p.x,p.y,'evenodd'))return false
    return true
  }
  if(settings.maxNumberSize){
    const padding=settings.line/2+.15,chosen:Label[]=[],baseBounds=new Map<boolean,{halfWidth:number;halfHeight:number}>()
    for(const bold of [false,true])baseBounds.set(bold,bounds(100,bold))
    const fastFits=(p:Point,size:number,clearance:number,bold:boolean)=>{
      const metrics=baseBounds.get(bold)!,w=metrics.halfWidth*size/100+clearance,h=metrics.halfHeight*size/100+clearance
      for(let i=0;i<=4;i++){const t=i/2-1;for(const [dx,dy] of [[t*w,-h],[t*w,h],[-w,t*h],[w,t*h]])if(!ctx.isPointInPath(path,p.x+dx,p.y+dy,'evenodd'))return false}
      return true
    }
    const fitAt=(p:Point,bold:boolean,clearance:number)=>{
      if(!ctx.isPointInPath(path,p.x,p.y,'evenodd')||!fastFits(p,.01,clearance,bold))return 0
      let low=.01,high=Math.max(4,Math.min(4096,(p.radius+1)*4))
      while(high<4096&&fastFits(p,high,clearance,bold))high=Math.min(4096,high*2)
      for(let i=0;i<9;i++){const mid=(low+high)/2;if(fastFits(p,mid,clearance,bold))low=mid;else high=mid}
      return low
    }
    for(const seed of region.points){
      const bold=seed.radius<12
      let best:Point={...seed},size=fitAt(best,bold,padding)
      const evaluate=(x:number,y:number)=>{const p={x,y,radius:seed.radius};if(chosen.some(v=>Math.hypot(v.x-x,v.y-y)<Math.max(v.size,size)*1.2))return;const candidate=fitAt(p,bold,padding);if(candidate>size+1e-4){best=p;size=candidate}}
      // Search across plateaus in the distance transform as well as around its
      // initial pole, then refine locally for a better text-shaped fit.
      const span=Math.max(2,Math.min(24,seed.radius*1.5+2))
      for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)evaluate(seed.x+x*span,seed.y+y*span)
      for(let step=span/2;step>=.5;step/=2){const center={...best};for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]])evaluate(center.x+dx*step,center.y+dy*step)}
      let clearance=padding
      if(!size){clearance=0;size=fitAt(best,bold,0);if(!size&&ctx.isPointInPath(path,best.x,best.y,'evenodd'))size=.01}
      while(size>.01&&!fits(best,size,clearance,bold))size*=.95
      if(size){chosen.push({x:best.x,y:best.y,size,number,bold});if(chosen.length>=settings.labels)break}
    }
    return chosen
  }
  let fallback:Point|undefined
  for(const p of region.points){
    if(labels.length>=settings.labels)break
    if(!ctx.isPointInPath(path,p.x,p.y,'evenodd'))continue
    fallback??=p
    const desired=Math.min(320,16*settings.numberSize/100),bold=p.radius<12
    // Fill compact regions by default while respecting deliberately small settings.
    const limit=bold&&settings.numberSize>=100?Math.max(desired,Math.min(32,p.radius*4)):desired
    const padding=settings.line/2+.15
    const minimum=Math.min(.05,limit)
    if(fits(p,limit,padding,bold))labels.push({x:p.x,y:p.y,size:limit,number,bold})
    else if(fits(p,minimum,padding,bold)){
      let low=minimum,high=limit
      for(let i=0;i<14;i++){const middle=(low+high)/2;if(fits(p,middle,padding,bold))low=middle;else high=middle}
      labels.push({x:p.x,y:p.y,size:low,number,bold})
    }
  }
  // If the outline itself fills a very narrow region, still emit a small label
  // centred inside its path instead of discarding its number.
  if(!labels.length&&fallback){const bold=fallback.radius<12;let low=.01,high=Math.max(1,Math.min(32,fallback.radius*4));for(let i=0;i<14;i++){const middle=(low+high)/2;if(fits(fallback,middle,0,bold))low=middle;else high=middle}labels.push({x:fallback.x,y:fallback.y,size:low,number,bold})}
  return labels
}
export async function prepareLabels(g:Geometry,s:Settings,cancelled:()=>boolean=()=>false,progress?:(value:number)=>void):Promise<Label[][]> {
  const ctx=labelContext(),result:Label[][]=[]
  for(let i=0;i<g.regions.length;i++){
    if(cancelled())throw new Error('cancelled')
    result.push(labelsForRegion(g.regions[i],s,ctx))
    progress?.(Math.floor((i+1)/g.regions.length*100))
    await new Promise<void>(resolve=>setTimeout(resolve,0))
  }
  return result
}
function labelContext():CanvasRenderingContext2D {
  const ctx=document.createElement('canvas').getContext('2d')!
  ctx.textAlign='center';ctx.textBaseline='middle'
  return ctx
}
function colorMapCanvas(g:Geometry):HTMLCanvasElement|null {
  if(!g.colorMap)return null
  const canvas=document.createElement('canvas');canvas.width=g.width;canvas.height=g.height
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas unavailable')
  const image=ctx.createImageData(g.width,g.height),colors=g.palette.map(c=>[parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16)])
  for(let i=0;i<g.colorMap.length;i++){const c=colors[g.colorMap[i]],p=i*4;image.data[p]=c[0];image.data[p+1]=c[1];image.data[p+2]=c[2];image.data[p+3]=255}
  ctx.putImageData(image,0,0);return canvas
}
export function svgSheet(g:Geometry,s:Settings,view:View='Puzzle',original?:string,maxArea=16500000,fittedLabels?:Label[][]):string {
  const l=layout(g,s.resolution,maxArea), x=l.margin+l.legendWidth+l.margin, y=l.margin, stroke=Math.max(.7,s.line*l.scale), font='Arial, Helvetica, sans-serif'
  let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${l.width}" height="${l.height}" viewBox="0 0 ${l.width} ${l.height}"><rect width="100%" height="100%" fill="white"/>`
  if(view==='Original'&&original) svg+=`<image href="${esc(original)}" x="${x}" y="${y}" width="${l.iw}" height="${l.ih}" preserveAspectRatio="none"/>`
  else {
    svg+=`<g transform="translate(${x} ${y}) scale(${l.scale})" stroke-linejoin="round" stroke-linecap="round">`
    if(view==='Filled'){const underlay=colorMapCanvas(g);if(underlay)svg+=`<image href="${underlay.toDataURL('image/png')}" width="${g.width}" height="${g.height}" preserveAspectRatio="none"/>`}
    for(const r of g.regions)svg+=`<path d="${r.path}" fill="${view==='Filled'?g.palette[r.color]:'white'}" fill-rule="evenodd" stroke="${view==='Filled'?'#333':'#000'}" stroke-width="${view==='Filled'?.35:s.line}"/>`
    if(view==='Puzzle'){const ctx=labelContext();for(let i=0;i<g.regions.length;i++)for(const p of fittedLabels?.[i]??labelsForRegion(g.regions[i],s,ctx))svg+=`<text x="${p.x}" y="${p.y}" text-anchor="middle" dominant-baseline="central" font-family="${font}" font-size="${p.size}" font-weight="${p.bold?'bold':'normal'}" fill="black">${p.number}</text>`}
    svg+='</g>'
  }
  svg+=`<rect x="${x}" y="${y}" width="${l.iw}" height="${l.ih}" fill="none" stroke="black" stroke-width="${stroke}"/>`
  const perColumn=Math.ceil(g.palette.length/l.columns), colWidth=l.legendWidth/l.columns
  g.palette.forEach((color,i)=>{const col=Math.floor(i/perColumn), row=i%perColumn, lx=l.margin+col*colWidth, ly=l.margin+l.row*(row+.35), sw=Math.min(l.row*.58,colWidth*.38), fs=Math.min(l.row*.48,colWidth*.22)
    svg+=`<text x="${lx+colWidth*.04}" y="${ly+sw/2}" dominant-baseline="central" font-family="${font}" font-size="${fs}" fill="black">${i+1}</text><rect x="${lx+colWidth*.34}" y="${ly}" width="${sw}" height="${sw}" rx="${sw*.13}" fill="${color}" stroke="#555" stroke-width="${Math.max(.7,l.scale*.35)}"/>`})
  return svg+'</svg>'
}
export async function canvasSheet(g:Geometry,s:Settings,view:View='Puzzle',original?:string, cancelled:()=>boolean=()=>false,maxArea=16500000,fittedLabels?:Label[][]):Promise<HTMLCanvasElement> {
  const l=layout(g,s.resolution,maxArea), canvas=document.createElement('canvas');canvas.width=l.width;canvas.height=l.height
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas unavailable');ctx.fillStyle='white';ctx.fillRect(0,0,l.width,l.height)
  const x=l.margin+l.legendWidth+l.margin,y=l.margin
  if(view==='Original'&&original){const image=new Image();image.src=original;await image.decode();if(cancelled())throw new Error('cancelled');ctx.drawImage(image,x,y,l.iw,l.ih)}
  else {ctx.save();ctx.translate(x,y);ctx.scale(l.scale,l.scale);ctx.lineJoin='round';ctx.lineCap='round'
    if(view==='Filled'){const underlay=colorMapCanvas(g);if(underlay){ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(underlay,0,0);ctx.restore()}}
    for(let i=0;i<g.regions.length;i++){if(cancelled())throw new Error('cancelled');const r=g.regions[i],p=new Path2D(r.path);ctx.fillStyle=view==='Filled'?g.palette[r.color]:'white';ctx.fill(p,'evenodd');ctx.strokeStyle=view==='Filled'?'#333':'#000';ctx.lineWidth=view==='Filled'?.35:s.line;ctx.stroke(p);if(i%150===0)await new Promise<void>(resolve=>setTimeout(resolve,0))}
    if(view==='Puzzle'){ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='black';const measure=labelContext();for(let i=0;i<g.regions.length;i++){if(cancelled())throw new Error('cancelled');for(const p of fittedLabels?.[i]??labelsForRegion(g.regions[i],s,measure)){ctx.font=`${p.bold?'bold ':''}${p.size}px Arial, Helvetica, sans-serif`;ctx.fillText(String(p.number),p.x,p.y)}if(i%150===0)await new Promise<void>(resolve=>setTimeout(resolve,0))}}ctx.restore()}
  ctx.strokeStyle='black';ctx.lineWidth=Math.max(.7,s.line*l.scale);ctx.strokeRect(x,y,l.iw,l.ih)
  const perColumn=Math.ceil(g.palette.length/l.columns),colWidth=l.legendWidth/l.columns
  g.palette.forEach((color,i)=>{const col=Math.floor(i/perColumn),row=i%perColumn,lx=l.margin+col*colWidth,ly=l.margin+l.row*(row+.35),sw=Math.min(l.row*.58,colWidth*.38),fs=Math.min(l.row*.48,colWidth*.22);ctx.font=`${fs}px Arial, Helvetica, sans-serif`;ctx.fillStyle='black';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(String(i+1),lx+colWidth*.04,ly+sw/2);ctx.beginPath();ctx.roundRect(lx+colWidth*.34,ly,sw,sw,sw*.13);ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#555';ctx.lineWidth=Math.max(.7,l.scale*.35);ctx.stroke()})
  return canvas
}
