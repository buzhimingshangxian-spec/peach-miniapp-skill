import fs from 'node:fs'
import path from 'node:path'
import {inflateSync} from 'node:zlib'
import {digest,ensure,readFile} from './preview-store.mjs'

// A local-only appointment demo. Never accept actions, selectors or JS from the web.
// Each additional fixture needs its own reviewed, non-transactional state transition.
export function scenes(app,page){
  const initial=[{id:'default',label:'页面初始状态'}]
  if(page!=='pages/index/index') return initial
  const file=path.join(app,page+'.wxml')
  if(!fs.existsSync(file) || fs.realpathSync(file)!==file || fs.lstatSync(file).size>256000) return initial
  const source=readFile(file,256000).toString()
  if(!['仅供本地体验','不会产生真实预约','id="day-{{index}}"','bindtap="chooseDay"',
    'id="slot-{{index}}"','id="confirm"','id="empty"'].every(t=>source.includes(t))) return initial
  const empty=source.match(/id="empty"[^>]*>([^<{}]+)</)?.[1].trim()
  const cta=source.match(/\{\{\s*empty\s*\?\s*'([^']+)'\s*:\s*'([^']+)'\s*\}\}/)
  const single=source.match(/<text wx:else>([^<{}]+)<\/text>/)?.[1].trim()
  if(!empty || (!cta && !single)) return initial
  return [
    {id:'normal',label:'正常可约 · 5 月 12 日',day:0,selector:'#slot-0',text:'10:00',button:cta?.[2]||single},
    {id:'full',label:'全天满约 · 5 月 14 日',day:2,selector:'#empty',text:empty,button:cta?.[1]||single}
  ]
}
export function checkScene(data,scene,pageId){
  const full=scene.id==='full'
  ensure(data && data.__webviewId__===pageId && data.dayIndex===scene.day && data.empty===full &&
    data.days?.[scene.day]?.day===12+scene.day && data.selection==='' && data.confirmed===false &&
    Array.isArray(data.times) && data.times.length && data.times.every(t=>t.full===true)===full,
    '实际日期、空位或页面实例不符合预览状态，请重新编译。')
}
function paeth(a,b,c){
  const p=a+b-c,x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c)
  return x<=y&&x<=z?a:y<=z?b:c
}
// Hash decoded content, excluding the clock, native title bar and bottom system inset.
// A fresh timestamp or a new page ID alone cannot prove the visual change.
export function regions(raw){
  const width=raw.readUInt32BE(16),height=raw.readUInt32BE(20)
  const channels=({2:3,6:4})[raw[25]]
  const invalid='无法核对当前模拟器截图的像素内容。'
  ensure(raw[24]===8 && raw[28]===0 && channels && width*height<=16000000,invalid)
  const chunks=[]
  for(let i=8;i+12<=raw.length;){
    const n=raw.readUInt32BE(i)
    ensure(i+12+n<=raw.length,invalid)
    if(raw.toString('ascii',i+4,i+8)==='IDAT') chunks.push(raw.subarray(i+8,i+8+n))
    i+=12+n
  }
  const stride=width*channels
  const bytes=inflateSync(Buffer.concat(chunks),{maxOutputLength:(stride+1)*height})
  ensure(bytes.length===(stride+1)*height,invalid)
  const pixels=Buffer.alloc(height*stride)
  let i=0
  for(let y=0;y<height;y++){
    const mode=bytes[i++]
    ensure(mode<=4,invalid)
    for(let x=0;x<stride;x++){
      const k=y*stride+x,a=x>=channels?pixels[k-channels]:0,b=y?pixels[k-stride]:0,c=x>=channels&&y?pixels[k-stride-channels]:0
      pixels[k]=bytes[i++]+(mode===0?0:mode===1?a:mode===2?b:mode===3?(a+b)>>1:paeth(a,b,c))
    }
  }
  const band=(start,end)=>digest(pixels.subarray(Math.floor(height*start)*stride,Math.ceil(height*end)*stride))
  // Relative bands for this fixture only. Rendering noise in the cover image is irrelevant
  // when proving a new date grid or changed CTA.
  return {content:band(0.12,0.96),protected:band(0.29,0.80),calendar:band(0.38,0.70),action:band(0.80,0.96)}
}
