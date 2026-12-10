/// <reference lib="webworker" />
import type { Geometry, Point, Region } from './types'

type Lab = [number, number, number]
const dist = (a: Lab, b: Lab) => (a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2
function lab(r: number, g: number, b: number): Lab {
  const linear = (v: number) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }
  r=linear(r); g=linear(g); b=linear(b)
  const f = (v: number) => v > .008856 ? Math.cbrt(v) : 7.787*v+16/116
  const x=f((r*.4124564+g*.3575761+b*.1804375)/.95047), y=f(r*.2126729+g*.7151522+b*.072175), z=f((r*.0193339+g*.119192+b*.9503041)/1.08883)
  return [116*y-16,500*(x-y),200*(y-z)]
}
function rgb(c: Lab): string {
  let y=(c[0]+16)/116, x=c[1]/500+y, z=y-c[2]/200
  const inv=(v:number)=>v**3>.008856?v**3:(v-16/116)/7.787
  x=.95047*inv(x); y=inv(y); z=1.08883*inv(z)
  const gamma=(v:number)=>Math.round(Math.max(0,Math.min(1,v<=.0031308?12.92*v:1.055*Math.pow(v,1/2.4)-.055))*255)
  return `#${[gamma(x*3.2404542-y*1.5371385-z*.4985314),gamma(-x*.969266+y*1.8760108+z*.041556),gamma(x*.0556434-y*.2040259+z*1.0572252)].map(v=>v.toString(16).padStart(2,'0')).join('')}`
}
function simplify(points: number[][], tolerance: number): number[][] {
  if(points.length<4) return points
  const keep=new Uint8Array(points.length); keep[0]=keep[points.length-1]=1
  const stack: number[][]=[[0,points.length-1]]
  while(stack.length){const [a,b]=stack.pop()!; const p=points[a],q=points[b], dx=q[0]-p[0],dy=q[1]-p[1], den=dx*dx+dy*dy; let max=tolerance*tolerance, idx=-1
    for(let i=a+1;i<b;i++){const t=den?Math.max(0,Math.min(1,((points[i][0]-p[0])*dx+(points[i][1]-p[1])*dy)/den)):0; const d=(points[i][0]-p[0]-t*dx)**2+(points[i][1]-p[1]-t*dy)**2;if(d>max){max=d;idx=i}}
    if(idx>=0){keep[idx]=1;stack.push([a,idx],[idx,b])}}
  return points.filter((_,i)=>keep[i])
}
function smoothContour(points: number[][]): string {
  const polygon=points.slice(0,-1)
  let corners:number[][]=[]
  // Limit the span of each cut so long, straight region edges keep their shape.
  for(let i=0;i<polygon.length;i++){
    const a=polygon[i],b=polygon[(i+1)%polygon.length]
    const segments=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/4))
    for(let j=0;j<segments;j++)corners.push([a[0]+(b[0]-a[0])*j/segments,a[1]+(b[1]-a[1])*j/segments])
  }
  for(let pass=0;pass<2;pass++){
    const next:number[][]=[]
    for(let i=0;i<corners.length;i++){
      const a=corners[i],b=corners[(i+1)%corners.length]
      next.push([a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25],[a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75])
    }
    corners=next
  }
  const last=corners[corners.length-1],first=corners[0]
  let path=`M${(last[0]+first[0])/2} ${(last[1]+first[1])/2}`
  for(let i=0;i<corners.length;i++){
    const current=corners[i],next=corners[(i+1)%corners.length]
    path+=`Q${current[0]} ${current[1]} ${(current[0]+next[0])/2} ${(current[1]+next[1])/2}`
  }
  return path+'Z'
}
self.onmessage = (event: MessageEvent<{pixels: Uint8ClampedArray; width:number; height:number; colors:number; detail:number; smoothing:number}>) => {
 try {
  const {pixels,width:w,height:h,colors,detail,smoothing}=event.data, n=w*h
  const stage=(s:string,progress:number)=>self.postMessage({stage:s,progress})
  stage('Quantizing colors',2)
  const labs=new Float32Array(n*3), sample: Lab[]=[]
  const stride=Math.max(1,Math.floor(n/50000))
  for(let i=0;i<n;i++){const c=lab(pixels[i*4],pixels[i*4+1],pixels[i*4+2]);labs.set(c,i*3);if(i%stride===0)sample.push(c)}
  const centers:Lab[]=[sample[Math.floor(sample.length/2)].slice() as Lab], nearest=new Float64Array(sample.length).fill(Infinity)
  for(let k=1;k<colors;k++){let sum=0;for(let i=0;i<sample.length;i++){nearest[i]=Math.min(nearest[i],dist(sample[i],centers[k-1]));sum+=nearest[i]} if(sum<1)break;let target=Math.random()*sum, idx=0;while(idx<sample.length-1 && (target-=nearest[idx])>0)idx++;centers.push([...sample[idx]] as Lab)}
  for(let iteration=0;iteration<9;iteration++){stage('Quantizing colors',8+iteration*2);const sums=centers.map(()=>[0,0,0,0]);for(const c of sample){let best=0,d=Infinity;centers.forEach((v,j)=>{const t=dist(c,v);if(t<d){d=t;best=j}});const s=sums[best];s[0]+=c[0];s[1]+=c[1];s[2]+=c[2];s[3]++}centers.forEach((c,j)=>{const s=sums[j];if(s[3]){c[0]=s[0]/s[3];c[1]=s[1]/s[3];c[2]=s[2]/s[3]}})}
  for(let i=centers.length-1;i>=0;i--)for(let j=0;j<i;j++)if(dist(centers[i],centers[j])<16){centers.splice(i,1);break}
  centers.sort((a,b)=>{const ca=Math.hypot(a[1],a[2]),cb=Math.hypot(b[1],b[2]);if(ca<12&&cb<12)return a[0]-b[0];if(ca<12)return -1;if(cb<12)return 1;return (Math.atan2(a[2],a[1])+Math.PI)-(Math.atan2(b[2],b[1])+Math.PI)})
  let map=new Uint8Array(n)
  for(let i=0;i<n;i++){if(i%(Math.max(1,Math.ceil(n/10)))===0)stage('Assigning colors',26+Math.floor(i/n*14));let best=0,d=Infinity;for(let j=0;j<centers.length;j++){const c=centers[j],t=(labs[i*3]-c[0])**2+(labs[i*3+1]-c[1])**2+(labs[i*3+2]-c[2])**2;if(t<d){d=t;best=j}}map[i]=best}
  stage('Cleaning regions',40)
  for(let pass=0;pass<smoothing;pass++){const out=map.slice(), counts=new Uint8Array(centers.length);for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){counts.fill(0);const i=y*w+x;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)counts[map[i+dy*w+dx]]++;let best=map[i];for(let k=0;k<counts.length;k++)if(counts[k]>counts[best])best=k;out[i]=best}map=out}
  const ids=new Int32Array(n), queue=new Int32Array(n); let components:{color:number; pixels:number[]}[]=[]
  function label(){ids.fill(-1);components=[];for(let start=0;start<n;start++){if(ids[start]!==-1)continue;const id=components.length,color=map[start],list:number[]=[];let head=0,tail=0;queue[tail++]=start;ids[start]=id;while(head<tail){const p=queue[head++];list.push(p);const x=p%w,y=(p/w)|0;for(const q of [x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1])if(q>=0&&ids[q]===-1&&map[q]===color){ids[q]=id;queue[tail++]=q}}components.push({color,pixels:list})}}
  const minArea=Math.max(12,Math.round(n*(0.000015+(100-detail)*0.0000012)))
  const distances=new Float32Array(n)
  function measureRegions():void{
    for(let p=0;p<n;p++){
      const x=p%w,y=(p/w)|0,id=ids[p]
      distances[p]=(x===0||y===0||x===w-1||y===h-1||ids[p-1]!==id||ids[p+1]!==id||ids[p-w]!==id||ids[p+w]!==id)?0:1e6
    }
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const p=y*w+x,id=ids[p];let d=distances[p]
      if(x>0&&ids[p-1]===id)d=Math.min(d,distances[p-1]+1)
      if(y>0&&ids[p-w]===id)d=Math.min(d,distances[p-w]+1)
      if(x>0&&y>0&&ids[p-w-1]===id)d=Math.min(d,distances[p-w-1]+1.414)
      if(x<w-1&&y>0&&ids[p-w+1]===id)d=Math.min(d,distances[p-w+1]+1.414)
      distances[p]=d
    }
    for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){
      const p=y*w+x,id=ids[p];let d=distances[p]
      if(x<w-1&&ids[p+1]===id)d=Math.min(d,distances[p+1]+1)
      if(y<h-1&&ids[p+w]===id)d=Math.min(d,distances[p+w]+1)
      if(x<w-1&&y<h-1&&ids[p+w+1]===id)d=Math.min(d,distances[p+w+1]+1.414)
      if(x>0&&y<h-1&&ids[p+w-1]===id)d=Math.min(d,distances[p+w-1]+1.414)
      distances[p]=d
    }
  }
  for(let pass=0;pass<8;pass++){label();let changed=0;for(let id=0;id<components.length;id++){const comp=components[id];if(comp.pixels.length>=minArea)continue;const neighbors=new Map<number,number>();for(const p of comp.pixels){const x=p%w,y=(p/w)|0;for(const q of [x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1])if(q>=0&&ids[q]!==id){const col=map[q];neighbors.set(col,(neighbors.get(col)||0)+1)}}let best=-1, bestDist=Infinity,border=0;neighbors.forEach((count,col)=>{const d=dist(centers[comp.color],centers[col]);if(d<bestDist || (d===bestDist&&count>border)){best=col;bestDist=d;border=count}});if(best>=0){for(const p of comp.pixels)map[p]=best;changed++}}if(!changed)break}
  label();measureRegions()
  stage('Tracing outlines',60)
  const regions:Region[]=[]
  for(let id=0;id<components.length;id++){
    if(id%Math.max(1,Math.ceil(components.length/40))===0)stage('Tracing outlines',60+Math.floor(id/components.length*35))
    const comp=components[id], edges=new Map<number,number[]>(), vertex=(x:number,y:number)=>y*(w+1)+x
    const add=(a:number,b:number)=>{const arr=edges.get(a);if(arr)arr.push(b);else edges.set(a,[b])}
    for(const p of comp.pixels){const x=p%w,y=(p/w)|0;if(y===0||ids[p-w]!==id)add(vertex(x,y),vertex(x+1,y));if(x===w-1||ids[p+1]!==id)add(vertex(x+1,y),vertex(x+1,y+1));if(y===h-1||ids[p+w]!==id)add(vertex(x+1,y+1),vertex(x,y+1));if(x===0||ids[p-1]!==id)add(vertex(x,y+1),vertex(x,y))}
    let path='';const loops:{path:string;points:number[][];area:number;parent:number;depth:number}[]=[]
    while(edges.size){const start=edges.keys().next().value as number;let v=start;const pts:number[][]=[];let guard=0;do{pts.push([v%(w+1),Math.floor(v/(w+1))]);const arr=edges.get(v);if(!arr?.length)break;const next=arr.pop()!;if(!arr.length)edges.delete(v);v=next}while(v!==start&&guard++<n*4)
      if(pts.length>=3){pts.push(pts[0]);let simple=simplify(pts,1.8);if(simple.length<4)simple=pts;let area=0;for(let i=0;i<pts.length-1;i++)area+=pts[i][0]*pts[i+1][1]-pts[i+1][0]*pts[i][1];loops.push({path:smoothContour(simple),points:pts,area:Math.abs(area),parent:-1,depth:0})}}
    // A four-connected region can contain multiple exterior loops joined at a
    // single vertex. Give each visible island its own label while retaining
    // nested loops as even-odd holes.
    const contains=(loop:number[][],x:number,y:number)=>{let inside=false;for(let i=0,j=loop.length-2;i<loop.length-1;j=i++){const a=loop[i],b=loop[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside}return inside}
    for(let i=0;i<loops.length;i++){
      const a=loops[i].points[0],b=loops[i].points[1],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy)||1
      const sign=(()=>{let sum=0;const pts=loops[i].points;for(let j=0;j<pts.length-1;j++)sum+=pts[j][0]*pts[j+1][1]-pts[j+1][0]*pts[j][1];return sum>=0?1:-1})()
      const x=(a[0]+b[0])/2-sign*dy/length*.1,y=(a[1]+b[1])/2+sign*dx/length*.1
      let parent=-1;for(let j=0;j<loops.length;j++)if(i!==j&&loops[j].area>loops[i].area&&contains(loops[j].points,x,y)&&(parent<0||loops[j].area<loops[parent].area))parent=j
      loops[i].parent=parent
    }
    for(const loop of loops){let parent=loop.parent;while(parent>=0){loop.depth++;parent=loops[parent].parent}}
    const candidates=comp.pixels.slice().sort((a,b)=>distances[b]-distances[a])
    for(let i=0;i<loops.length;i++)if(loops[i].depth%2===0){
      path=loops[i].path+loops.filter(loop=>loop.parent===i&&loop.depth%2===1).map(loop=>loop.path).join('')
      const islandPoints:Point[]=[]
      for(const p of candidates){const x=p%w+.5,y=Math.floor(p/w)+.5,r=distances[p];if(contains(loops[i].points,x,y)&&!loops.some(loop=>loop.parent===i&&contains(loop.points,x,y))&&islandPoints.every(v=>Math.hypot(v.x-x,v.y-y)>Math.max(v.radius,r)*2.5)){islandPoints.push({x,y,radius:r});if(islandPoints.length===4)break}}
      if(islandPoints.length)regions.push({color:comp.color,path,points:islandPoints})
    }
  }
  const used=[...new Set(map)].sort((a,b)=>a-b);const palette=used.map(i=>rgb(centers[i]));const remap=new Uint8Array(centers.length);used.forEach((color,index)=>{remap[color]=index});for(const r of regions)r.color=remap[r.color];for(let i=0;i<n;i++)map[i]=remap[map[i]]
  const result:Geometry={width:w,height:h,palette,regions,colorMap:map};self.postMessage({result},[map.buffer])
 }catch(error){self.postMessage({error:error instanceof Error?error.message:'Processing failed'})}
}
