/// <reference lib="webworker" />
import { labelsForRegion } from './render'
import type { Region, Settings } from './types'

self.onmessage = (event:MessageEvent<{regions:Region[];settings:Settings}>) => {
  try {
    const {regions,settings}=event.data
    const ctx=new OffscreenCanvas(1,1).getContext('2d')
    if(!ctx)throw new Error('Label calculation unavailable')
    ctx.textAlign='center';ctx.textBaseline='middle'
    const labels=regions.map((region,i)=>{
      if(i%Math.max(1,Math.ceil(regions.length/50))===0)self.postMessage({progress:Math.floor(i/regions.length*100)})
      return labelsForRegion(region,settings,ctx)
    })
    self.postMessage({labels})
  } catch(error) { self.postMessage({error:error instanceof Error?error.message:'Label calculation failed'}) }
}
