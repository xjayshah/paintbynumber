const { spawn } = require('child_process')
const assert = require('assert')
const fs = require('fs')

const { chromium } = require('playwright')

async function main() {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '4186'], { stdio: 'ignore' })
  let browser
  try { browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) }) }
  catch(error) { server.kill(); throw error }
  const page = await browser.newPage({ acceptDownloads: true })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  try {
    await new Promise(resolve => setTimeout(resolve, 1400))
    await page.goto('http://127.0.0.1:4186/', { waitUntil: 'networkidle' })
    const result = await page.evaluate(async () => {
      const { default: PipelineWorker } = await import('/src/pipeline.worker.ts?worker')
      const { svgSheet, canvasSheet, layout } = await import('/src/render.ts')
      const { defaults } = await import('/src/types.ts')
      const run = (canvas, detail=100) => new Promise((resolve, reject) => {
        const worker = new PipelineWorker(), ctx = canvas.getContext('2d'), image = ctx.getImageData(0, 0, canvas.width, canvas.height)
        worker.onmessage = e => { if (e.data.result) { worker.terminate(); resolve(e.data.result) } else if (e.data.error) { worker.terminate(); reject(new Error(e.data.error)) } }
        worker.onerror = e => reject(new Error(e.message))
        worker.postMessage({ pixels: image.data, width: canvas.width, height: canvas.height, colors: 18, detail, smoothing: 0 }, [image.data.buffer])
      })
      const canvas = document.createElement('canvas'); canvas.width=300; canvas.height=220
      const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,300,220)
      ctx.fillStyle='#000000';ctx.fillRect(15,15,90,90);ctx.fillRect(120,15,150,50)
      ctx.fillRect(120,85,170,90);ctx.fillStyle='#ffffff';ctx.fillRect(170,115,55,35)
      ctx.fillStyle='#000000';ctx.fillRect(30,140,180,2);ctx.fillRect(250,10,2,180)
      for(let i=0;i<10;i++){ctx.fillStyle='#000000';ctx.fillRect(12+i*25,200,4,4)}
      const geometry=await run(canvas), settings={...defaults,labels:1,line:3,numberSize:60,resolution:2048}
      const svg=svgSheet(geometry,settings), doc=new DOMParser().parseFromString(svg,'image/svg+xml')
      const group=doc.querySelector('svg > g'), paths=[...group.querySelectorAll('path')], texts=[...group.querySelectorAll('text')]
      const testCtx=document.createElement('canvas').getContext('2d')
      const unmatched=[]
      for(let i=0;i<geometry.regions.length;i++){
        const region=geometry.regions[i],path=new Path2D(region.path)
        const found=texts.some(t=>Number(t.textContent)===region.color+1&&testCtx.isPointInPath(path,Number(t.getAttribute('x')),Number(t.getAttribute('y')),'evenodd'))
        if(!found)unmatched.push(i)
      }
      const tiny=document.createElement('canvas');tiny.width=1;tiny.height=1;tiny.getContext('2d').fillRect(0,0,1,1)
      const tinyGeometry=await run(tiny);const tinySvg=svgSheet(tinyGeometry,settings);const rendered=await canvasSheet(geometry,settings)
      const fixture={width:100,height:80,palette:['#d02020','#2070c0'],colorMap:new Uint8Array(8000),regions:[{color:0,path:'M0 0H45V80H0Z',points:[{x:20,y:40,radius:10}]},{color:1,path:'M55 0H100V80H55Z',points:[{x:80,y:40,radius:10}]}]};fixture.colorMap.fill(0);for(let y=0;y<80;y++)for(let x=50;x<100;x++)fixture.colorMap[y*100+x]=1
      const filled=await canvasSheet(fixture,{...settings,resolution:400},'Filled'),fl=layout(fixture,400),fc=filled.getContext('2d'),pixel=(x,y)=>[...fc.getImageData(Math.floor(fl.margin+fl.legendWidth+fl.margin+x*fl.scale),Math.floor(fl.margin+y*fl.scale),1,1).data].slice(0,3)
      const gapLeft=pixel(47,40),gapRight=pixel(53,40),svgFilled=svgSheet(fixture,{...settings,resolution:400},'Filled')
      const line=document.createElement('canvas');line.width=1;line.height=20;const lc=line.getContext('2d');lc.fillStyle='red';lc.fillRect(0,0,1,10);lc.fillStyle='blue';lc.fillRect(0,10,1,10);const lineGeometry=await run(line)
      const large={width:2000,height:2000,palette:['#000000'],regions:[{color:0,path:'M0 0H2000V2000H0Z',points:[{x:1000,y:1000,radius:900}]}]}
      const fontSize=numberSize=>Number(new DOMParser().parseFromString(svgSheet(large,{...defaults,labels:1,numberSize}), 'image/svg+xml').querySelector('g text').getAttribute('font-size'))
      const children=[...group.children],lastPath=children.reduce((last,el,i)=>el.tagName==='path'?i:last,-1),firstText=children.findIndex(el=>el.tagName==='text')
      return {regions:geometry.regions.length,paths:paths.length,labels:texts.length,minFont:Math.min(...texts.map(t=>Number(t.getAttribute('font-size')))),haloLabels:texts.filter(t=>t.getAttribute('stroke')==='white').length,labelsAbove:firstText>lastPath,smallFont:fontSize(1),normalFont:fontSize(100),largeFont:fontSize(2000),unmatched,palette:geometry.palette.length,legend:[...doc.querySelectorAll('svg > text')].map(t=>Number(t.textContent)),tinyRegions:tinyGeometry.regions.length,tinyHasLabel:tinySvg.includes('>1</text>'),lineRegions:lineGeometry.regions.length,canvasWidth:rendered.width,gapLeft,gapRight,svgUnderlay:svgFilled.includes('data:image/png;base64,')}
    })
    assert.equal(result.unmatched.length,0,JSON.stringify(result));assert.equal(result.regions,result.paths);assert.equal(result.labels,result.regions);assert(result.regions>=12,`Thin regions should remain present: ${result.regions}`);assert(result.minFont<5,'Labels should shrink for narrow regions');assert.equal(result.haloLabels,0,'Labels should not have white halos');assert(result.labelsAbove,'Existing SVG layer order must be preserved');assert(result.smallFont<result.normalFont/5,'1% must produce smaller labels');assert.equal(result.largeFont,result.normalFont*20,'2000% must enlarge labels in sufficiently large regions');assert.deepEqual(result.legend,Array.from({length:result.palette},(_,i)=>i+1));assert.equal(result.tinyRegions,1);assert(result.tinyHasLabel);assert(result.lineRegions>0);assert(result.canvasWidth>0);assert.deepEqual(result.gapLeft,[208,32,32]);assert.deepEqual(result.gapRight,[32,112,192]);assert(result.svgUnderlay);console.log('SYNTHETIC',result)
    assert.equal(await page.locator('#numberSize').inputValue(),'100');assert.equal(await page.locator('#numberSize').getAttribute('min'),'1');assert.equal(await page.locator('#numberSize').getAttribute('max'),'2000')
    await page.getByRole('button',{name:'Sample'}).click();await page.getByRole('progressbar',{name:'Generation progress'}).waitFor({timeout:10000});assert(await page.getByRole('button',{name:'Generate'}).isDisabled());const initialProgress=Number(await page.getByRole('progressbar').getAttribute('aria-valuenow'));assert(initialProgress>=0&&initialProgress<=100);await page.locator('.sheet').waitFor({timeout:120000});await page.getByRole('button',{name:'Generate'}).waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('.generate').disabled,{timeout:120000});const preview=await page.locator('.sheet').evaluate(async img=>{await img.decode();return {width:img.naturalWidth,height:img.naturalHeight}});const dimensions=(await page.locator('.stats').innerText()).match(/(\d+) × (\d+)/);assert.equal(preview.width,Number(dimensions[1]),'Preview must use the full export width');assert.equal(preview.height,Number(dimensions[2]),'Preview must use the full export height');console.log('SAMPLE',await page.locator('.stats').innerText())
    const puzzleSrc=await page.locator('.sheet').getAttribute('src');await page.getByRole('button',{name:'Filled',exact:true}).click();await page.waitForFunction(before=>document.querySelector('.sheet')?.getAttribute('src')!==before,puzzleSrc,{timeout:120000});const filledSample=await page.locator('.sheet').evaluate(async img=>{await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const p=ctx.getImageData(Math.floor(c.width*.75),Math.floor(c.height*.06),1,1).data;return [...p].slice(0,3)});assert(filledSample.some(v=>v<245),`Sample sky should be colored: ${filledSample}`);await page.getByRole('button',{name:'Puzzle',exact:true}).click();await page.waitForFunction(before=>document.querySelector('.sheet')?.getAttribute('src')===before,puzzleSrc,{timeout:120000})
    let previewBefore=await page.locator('.sheet').getAttribute('src');await page.locator('#numberSize').fill('1');await page.waitForTimeout(400);assert.equal(await page.locator('.sheet').getAttribute('src'),previewBefore,'Settings must not apply before Generate');await page.getByRole('button',{name:'Generate',exact:true}).click();await page.waitForFunction(before=>document.querySelector('.sheet')?.getAttribute('src')!==before,previewBefore,{timeout:120000});previewBefore=await page.locator('.sheet').getAttribute('src');await page.locator('#numberSize').fill('2000');await page.getByRole('button',{name:'Generate',exact:true}).click();await page.waitForFunction(before=>document.querySelector('.sheet')?.getAttribute('src')!==before,previewBefore,{timeout:120000});assert.equal(await page.locator('#numberSize').inputValue(),'2000');await page.getByRole('button',{name:'Reset',exact:true}).click();assert.equal(await page.locator('#numberSize').inputValue(),'100');await page.getByRole('button',{name:'Generate',exact:true}).click();await page.locator('.processing').waitFor({state:'hidden',timeout:120000})
    await page.locator('#colors').fill('25');await page.getByRole('button',{name:'Generate',exact:true}).click();assert(await page.getByRole('button',{name:'Generate'}).isDisabled());assert(await page.getByRole('progressbar').isVisible());await page.evaluate(()=>{const button=document.querySelector('.generate');for(let i=0;i<20;i++)button.click()});assert(await page.getByRole('button',{name:'Generate'}).isDisabled());await page.locator('.processing').waitFor({state:'hidden',timeout:120000});assert(await page.getByRole('button',{name:'Generate'}).isEnabled());console.log('PROGRESS AND GENERATE LOCK OK')
    await page.locator('#labels').fill('1');await page.getByRole('button',{name:'Generate',exact:true}).click();await page.locator('.processing').waitFor({state:'hidden',timeout:120000})
    const [svg] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'SVG',exact:true}).click()]);assert(svg.suggestedFilename().endsWith('.svg'))
    const exported=fs.readFileSync(await svg.path(),'utf8')
    const validation=await page.evaluate(svg=>{const doc=new DOMParser().parseFromString(svg,'image/svg+xml'),group=doc.querySelector('svg > g'),paths=[...group.querySelectorAll('path')],labels=[...group.querySelectorAll('text')],ctx=document.createElement('canvas').getContext('2d');return paths.map((p,i)=>({i,count:labels.filter(t=>ctx.isPointInPath(new Path2D(p.getAttribute('d')),Number(t.getAttribute('x')),Number(t.getAttribute('y')),'evenodd')).length})).filter(x=>!x.count)},exported)
    assert.deepEqual(validation,[],'Every sample region must contain a label')
    const counts=await page.evaluate(svg=>{const doc=new DOMParser().parseFromString(svg,'image/svg+xml'),g=doc.querySelector('svg > g');return {paths:g.querySelectorAll('path').length,labels:g.querySelectorAll('text').length}},exported);assert.equal(counts.paths,counts.labels,'Exactly one label per region when labels is 1')
    const legendCheck=await page.evaluate(svg=>{const doc=new DOMParser().parseFromString(svg,'image/svg+xml'),labels=[...doc.querySelectorAll('svg > g text')],legend=[...doc.querySelectorAll('svg > text')].map(t=>Number(t.textContent));return labels.every(t=>legend.includes(Number(t.textContent)))},exported)
    assert(legendCheck,'Every region label must refer to a legend entry')
    const [png] = await Promise.all([page.waitForEvent('download',{timeout:120000}),page.getByRole('button',{name:'PNG',exact:true}).click()]);assert(png.suggestedFilename().endsWith('.png'));const pngHeader=fs.readFileSync(await png.path()).subarray(0,24);const svgDimensions=exported.match(/<svg[^>]*width="(\d+)" height="(\d+)"/);assert(pngHeader.readUInt32BE(16)>8000,'PNG should be exported at high resolution');assert.equal(pngHeader.readUInt32BE(16),Number(svgDimensions[1]));assert.equal(pngHeader.readUInt32BE(20),Number(svgDimensions[2]))
    const [filledDownload]=await Promise.all([page.waitForEvent('download',{timeout:120000}),page.getByRole('button',{name:'Filled PNG',exact:true}).click()]);assert.equal(filledDownload.suggestedFilename(),'landscape-filled.png');const filledBytes=fs.readFileSync(await filledDownload.path());assert.equal(filledBytes.readUInt32BE(16),pngHeader.readUInt32BE(16));assert.equal(filledBytes.readUInt32BE(20),pngHeader.readUInt32BE(20));const colorPixel=await page.evaluate(async bytes=>{const bitmap=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'})),canvas=document.createElement('canvas');canvas.width=1;canvas.height=1;const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,Math.floor(bitmap.width*.75),Math.floor(bitmap.height*.06),1,1,0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].slice(0,3)},[...filledBytes]);assert(colorPixel.some(v=>v<245),`Filled export must contain color: ${colorPixel}`);console.log('FILLED PNG',filledDownload.suggestedFilename(),colorPixel)
    await page.locator('#colors').fill('30');await page.getByRole('button',{name:'Generate',exact:true}).click();await page.getByRole('progressbar').waitFor();await page.getByRole('button',{name:'New',exact:true}).click();assert.equal(await page.locator('.processing').count(),0);assert(await page.getByRole('button',{name:'Generate'}).isDisabled());await page.getByRole('button',{name:'Sample'}).click();await page.locator('.sheet').waitFor({timeout:120000});await page.waitForFunction(()=>!document.querySelector('.generate').disabled,{timeout:120000});for(const width of [390,320]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);assert(await page.getByRole('button',{name:'Filled PNG'}).isVisible())}console.log('CANCELLATION AND MOBILE OK')
    assert.deepEqual(errors,[]);console.log('EXPORTS OK; NO CONSOLE ERRORS')
  } finally { await browser.close(); server.kill() }
}
main().catch(error => { console.error(error); process.exitCode=1 })
