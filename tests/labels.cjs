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
      const { svgSheet, canvasSheet } = await import('/src/render.ts')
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
      const line=document.createElement('canvas');line.width=1;line.height=20;const lc=line.getContext('2d');lc.fillStyle='red';lc.fillRect(0,0,1,10);lc.fillStyle='blue';lc.fillRect(0,10,1,10);const lineGeometry=await run(line)
      const large={width:200,height:200,palette:['#000000'],regions:[{color:0,path:'M0 0H200V200H0Z',points:[{x:100,y:100,radius:90}]}]}
      const fontSize=numberSize=>Number(new DOMParser().parseFromString(svgSheet(large,{...defaults,labels:1,numberSize}), 'image/svg+xml').querySelector('g text').getAttribute('font-size'))
      const children=[...group.children],lastPath=children.reduce((last,el,i)=>el.tagName==='path'?i:last,-1),firstText=children.findIndex(el=>el.tagName==='text')
      return {regions:geometry.regions.length,paths:paths.length,labels:texts.length,minFont:Math.min(...texts.map(t=>Number(t.getAttribute('font-size')))),haloLabels:texts.filter(t=>t.getAttribute('stroke')==='white').length,labelsAbove:firstText>lastPath,smallFont:fontSize(5),normalFont:fontSize(100),largeFont:fontSize(300),unmatched,palette:geometry.palette.length,legend:[...doc.querySelectorAll('svg > text')].map(t=>Number(t.textContent)),tinyRegions:tinyGeometry.regions.length,tinyHasLabel:tinySvg.includes('>1</text>'),lineRegions:lineGeometry.regions.length,canvasWidth:rendered.width}
    })
    assert.equal(result.unmatched.length,0,JSON.stringify(result));assert.equal(result.regions,result.paths);assert.equal(result.labels,result.regions);assert(result.regions>=12,`Thin regions should remain present: ${result.regions}`);assert(result.minFont<5,'Labels should shrink for narrow regions');assert.equal(result.haloLabels,0,'Labels should not have white halos');assert(result.labelsAbove,'Existing SVG layer order must be preserved');assert(result.smallFont<result.normalFont/5,'5% must produce smaller labels');assert.equal(result.largeFont,result.normalFont*3,'300% must triple labels in sufficiently large regions');assert.deepEqual(result.legend,Array.from({length:result.palette},(_,i)=>i+1));assert.equal(result.tinyRegions,1);assert(result.tinyHasLabel);assert(result.lineRegions>0);assert(result.canvasWidth>0);console.log('SYNTHETIC',result)
    assert.equal(await page.locator('#numberSize').inputValue(),'100');assert.equal(await page.locator('#numberSize').getAttribute('min'),'5');assert.equal(await page.locator('#numberSize').getAttribute('max'),'300')
    await page.getByRole('button',{name:'Sample'}).click();await page.locator('.sheet').waitFor({timeout:120000});const preview=await page.locator('.sheet').evaluate(async img=>{await img.decode();return {width:img.naturalWidth,height:img.naturalHeight}});const dimensions=(await page.locator('.stats').innerText()).match(/(\d+) × (\d+)/);assert.equal(preview.width,Number(dimensions[1]),'Preview must use the full export width');assert.equal(preview.height,Number(dimensions[2]),'Preview must use the full export height');console.log('SAMPLE',await page.locator('.stats').innerText())
    let previewBefore=await page.locator('.sheet').getAttribute('src');await page.locator('#numberSize').fill('5');await page.waitForFunction(before=>document.querySelector('.sheet')?.getAttribute('src')!==before,previewBefore,{timeout:30000});assert.equal(await page.locator('#numberSize').inputValue(),'5');previewBefore=await page.locator('.sheet').getAttribute('src');await page.locator('#numberSize').fill('300');await page.waitForFunction(before=>document.querySelector('.sheet')?.getAttribute('src')!==before,previewBefore,{timeout:30000});assert.equal(await page.locator('#numberSize').inputValue(),'300');await page.getByRole('button',{name:'Reset',exact:true}).click();assert.equal(await page.locator('#numberSize').inputValue(),'100');await page.locator('.processing').waitFor({state:'hidden',timeout:120000})
    await page.locator('#labels').fill('1')
    const [svg] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'SVG',exact:true}).click()]);assert(svg.suggestedFilename().endsWith('.svg'))
    const exported=fs.readFileSync(await svg.path(),'utf8')
    const validation=await page.evaluate(svg=>{const doc=new DOMParser().parseFromString(svg,'image/svg+xml'),group=doc.querySelector('svg > g'),paths=[...group.querySelectorAll('path')],labels=[...group.querySelectorAll('text')],ctx=document.createElement('canvas').getContext('2d');return paths.map((p,i)=>({i,count:labels.filter(t=>ctx.isPointInPath(new Path2D(p.getAttribute('d')),Number(t.getAttribute('x')),Number(t.getAttribute('y')),'evenodd')).length})).filter(x=>!x.count)},exported)
    assert.deepEqual(validation,[],'Every sample region must contain a label')
    const counts=await page.evaluate(svg=>{const doc=new DOMParser().parseFromString(svg,'image/svg+xml'),g=doc.querySelector('svg > g');return {paths:g.querySelectorAll('path').length,labels:g.querySelectorAll('text').length}},exported);assert.equal(counts.paths,counts.labels,'Exactly one label per region when labels is 1')
    const colorCheck=await page.evaluate(async svg=>{const source=await(await import('/src/sample.ts')).sampleImage(),bitmap=await createImageBitmap(source),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);const data=ctx.getImageData(0,0,canvas.width,canvas.height).data,doc=new DOMParser().parseFromString(svg,'image/svg+xml'),group=doc.querySelector('svg > g'),labels=[...group.querySelectorAll('text')],swatches=[...doc.querySelectorAll('svg > rect')].filter(r=>r.hasAttribute('rx')),colors=swatches.map(r=>r.getAttribute('fill').match(/[0-9a-f]{2}/gi).map(x=>parseInt(x,16)));let checked=0,wrong=0;for(const t of labels){const x=Math.floor(Number(t.getAttribute('x'))),y=Math.floor(Number(t.getAttribute('y'))),i=(y*canvas.width+x)*4,rgb=[data[i],data[i+1],data[i+2]],distance=c=>c.reduce((s,v,j)=>s+(v-rgb[j])**2,0),nearest=colors.map(distance).reduce((best,d,j,a)=>d<a[best]?j:best,0);if(distance(colors[nearest])<1000){checked++;if(nearest+1!==Number(t.textContent))wrong++}}return {checked,wrong}},exported)
    assert(colorCheck.checked>0,'Expected sample labels over recognizable source colors');assert.equal(colorCheck.wrong,0,JSON.stringify(colorCheck));console.log('SAMPLE COLOR MAPPING',colorCheck)
    const [png] = await Promise.all([page.waitForEvent('download',{timeout:120000}),page.getByRole('button',{name:'PNG',exact:true}).click()]);assert(png.suggestedFilename().endsWith('.png'))
    assert.deepEqual(errors,[]);console.log('EXPORTS OK; NO CONSOLE ERRORS')
  } finally { await browser.close(); server.kill() }
}
main().catch(error => { console.error(error); process.exitCode=1 })
