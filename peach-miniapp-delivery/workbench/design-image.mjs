import zlib from 'node:zlib'
import { ensure, digest } from './preview-store.mjs'
import { maxImage, maxPixels } from './design-schema.mjs'

const valid = ok => ensure(ok, '请上传完整的 PNG 或 JPEG 静态图片，检查文件类型、尺寸和内容。')
function size(width,height) {
  valid(width > 0 && height > 0 && width <= 12000 && height <= 12000 && width*height <= maxPixels)
  return {width,height}
}
// Verify PNG chunk boundaries, CRCs and decoded row lengths before storage.
function png(b) {
  ensure(typeof zlib.crc32==='function','当前 Node.js 缺少 PNG 校验能力。请用已验证的 Node.js 24 或改为文字说明。')
  valid(b.subarray(0,8).toString('hex') === '89504e470d0a1a0a')
  let at=8, dim, stride, count=0
  const data=[]
  while(at+12<=b.length){
    const n=b.readUInt32BE(at), end=at+8+n
    valid(++count<=4096 && end+4<=b.length)
    const type=b.toString('latin1',at+4,at+8)
    valid(/^[a-zA-Z]{4}$/.test(type) && type!=='acTL')
    valid(zlib.crc32(b.subarray(at+4,end))===b.readUInt32BE(end))
    if(at===8){
      valid(type==='IHDR' && n===13)
      dim=size(b.readUInt32BE(16),b.readUInt32BE(20))
      const depth=b[24], color=b[25], channels=({0:1,2:3,3:1,4:2,6:4})[color]
      valid(channels && [1,2,4,8,16].includes(depth) && (color===3 ? depth<=8 : color===0 || depth>=8))
      valid(!b[26] && !b[27] && !b[28])
      stride=Math.ceil(dim.width*depth*channels/8)+1
      valid(stride*dim.height<=84_000_000)
    } else if(type==='IDAT') data.push(b.subarray(at+8,end))
    else if(type==='IEND'){
      valid(!n && end+4===b.length && data.length)
      const raw=zlib.inflateSync(Buffer.concat(data),{maxOutputLength:stride*dim.height})
      valid(raw.length===stride*dim.height)
      for(let i=0;i<raw.length;i+=stride) valid(raw[i]<=4)
      return dim
    } else valid(type==='PLTE' || /^[a-z]/.test(type))
    at=end+4
  }
  valid(false)
}
// JPEG baseline/progressive frames, bounded segments and scan data. The
// browser also decodes each image before upload. No EXIF path is ever used.
function jpeg(b) {
  valid(b[0]===255 && b[1]===216)
  let at=2, dim, scans=0, count=0
  while(at<b.length){
    valid(++count<=4096 && b[at++]===255)
    while(b[at]===255) at++
    const marker=b[at++]
    if(marker===217){valid(dim && scans && at===b.length);return dim}
    valid(at+2<=b.length)
    const n=b.readUInt16BE(at)
    valid(n>=2 && at+n<=b.length)
    if([192,193,194].includes(marker)){
      valid(!dim && n>=11 && b[at+2]===8 && n===8+3*b[at+7])
      dim=size(b.readUInt16BE(at+5),b.readUInt16BE(at+3))
    } else valid([196,218,219,221,254].includes(marker) || (marker>=224 && marker<=239))
    at+=n
    if(marker!==218) continue
    valid(dim && n>=8 && n===6+2*b[at-n+2])
    scans++
    const start=at
    while(at<b.length){
      if(b[at]!==255) at++
      else if(b[at+1]===0 || (b[at+1]>=208 && b[at+1]<=215)) at+=2
      else break
    }
    valid(at>start)
  }
  valid(false)
}

export function decodeImage(file) {
  valid(file && Object.keys(file).sort().join(',')==='base64,name,type' &&
    typeof file.name==='string' && /^[^/\\:\x00-\x1f\x7f]{1,150}\.(png|jpe?g)$/i.test(file.name) &&
    !file.name.includes('..') && typeof file.base64==='string' &&
    file.base64.length<=Math.ceil(maxImage/3)*4)
  const isPNG=/\.png$/i.test(file.name)
  valid(file.type===(isPNG?'image/png':'image/jpeg'))
  const bytes=Buffer.from(file.base64,'base64')
  valid(bytes.length>0 && bytes.length<=maxImage && bytes.toString('base64')===file.base64)
  const dimensions=isPNG?png(bytes):jpeg(bytes)
  return {bytes,meta:{type:file.type,size:bytes.length,sha256:digest(bytes),...dimensions}}
}
