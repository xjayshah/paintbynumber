import type { Geometry, Settings } from './types'

export type View = 'Puzzle' | 'Filled' | 'Original'
export function layout(g:Geometry, resolution:number) {
  const scale=resolution/Math.max(g.width,g.height), iw=g.width*scale, ih=g.height*scale
  const margin=resolution*.035, columns=g.palette.length>26?2:1, legendWidth=resolution*(columns===2?.23:.14), row=Math.max(resolution*.026,ih/Math.max(18,Math.ceil(g.palette.length/columns)+2))
  let width=iw+legendWidth+margin*3, height=Math.max(ih+margin*2,row*(Math.ceil(g.palette.length/columns)+1)+margin*2)
  const cap=Math.min(1,Math.sqrt(16500000/(width*height)));width=Math.floor(width*cap);height=Math.floor(height*cap)
  return {width,height,scale:scale*cap,margin:margin*cap,legendWidth:legendWidth*cap,row:row*cap,columns,iw:iw*cap,ih:ih*cap}
}
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')
export function svgSheet(g:Geometry,s:Settings,view:View='Puzzle',original?:string):string {
  const l=layout(g,s.resolution), x=l.margin+l.legendWidth+l.margin, y=l.margin, stroke=Math.max(.7,s.line*l.scale), font='Arial, Helvetica, sans-serif'
  let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${l.width}" height="${l.height}" viewBox="0 0 ${l.width} ${l.height}"><rect width="100%" height="100%" fill="white"/>`
  if(view==='Original'&&original) svg+=`<image href="${esc(original)}" x="${x}" y="${y}" width="${l.iw}" height="${l.ih}" preserveAspectRatio="none"/>`
  else {
    svg+=`<g transform="translate(${x} ${y}) scale(${l.scale})" stroke-linejoin="round" stroke-linecap="round">`
    for(const r of g.regions)svg+=`<path d="${r.path}" fill="${view==='Filled'?g.palette[r.color]:'white'}" fill-rule="evenodd" stroke="${view==='Filled'?'#333':'#000'}" stroke-width="${view==='Filled'?.35:s.line}"/>`
    if(view==='Puzzle')for(const r of g.regions)for(const p of r.points.slice(0,s.labels)){const size=Math.min(24, p.radius*.9, 16*s.numberSize/100);if(size>=3.3)svg+=`<text x="${p.x}" y="${p.y}" text-anchor="middle" dominant-baseline="central" font-family="${font}" font-size="${size}" fill="black">${r.color+1}</text>`}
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
    if(view==='Puzzle'){ctx.fillStyle='black';ctx.textAlign='center';ctx.textBaseline='middle';for(const r of g.regions)for(const p of r.points.slice(0,s.labels)){const size=Math.min(24,p.radius*.9,16*s.numberSize/100);if(size>=3.3){ctx.font=`${size}px Arial, Helvetica, sans-serif`;ctx.fillText(String(r.color+1),p.x,p.y)}}}ctx.restore()}
  ctx.strokeStyle='black';ctx.lineWidth=Math.max(.7,s.line*l.scale);ctx.strokeRect(x,y,l.iw,l.ih)
  const perColumn=Math.ceil(g.palette.length/l.columns),colWidth=l.legendWidth/l.columns
  g.palette.forEach((color,i)=>{const col=Math.floor(i/perColumn),row=i%perColumn,lx=l.margin+col*colWidth,ly=l.margin+l.row*(row+.35),sw=Math.min(l.row*.58,colWidth*.38),fs=Math.min(l.row*.48,colWidth*.22);ctx.font=`${fs}px Arial, Helvetica, sans-serif`;ctx.fillStyle='black';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(String(i+1),lx+colWidth*.04,ly+sw/2);ctx.beginPath();ctx.roundRect(lx+colWidth*.34,ly,sw,sw,sw*.13);ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#555';ctx.lineWidth=Math.max(.7,l.scale*.35);ctx.stroke()})
  return canvas
}
