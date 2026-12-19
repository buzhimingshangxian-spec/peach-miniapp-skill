import fs from 'node:fs'
import { regions,checkScene } from './preview-scenes.mjs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as pause } from 'node:timers/promises'

const bin = '/Applications/wechatwebdevtools.app/Contents/MacOS'
const cli = path.join(bin, 'cli')
const driver = path.join(bin, 'wechatide')
const exec = promisify(execFile)
const assert = (condition, reason) => { if (!condition) throw new Error(reason) }
const denied = '开发者工具调用失败，请检查登录、客户端授权、测试号和页面编译。'

export function capability() {
  try {
    for (const file of [cli, driver]) fs.accessSync(file, fs.constants.X_OK)
    return { available: true }
  } catch {
    return { available: false, reason: '真预览不可用。未找到受支持的 Mac 微信开发者工具及自动化接口。' }
  }
}

// Both CLIs can report a business error with exit code zero.
export function checkOpen(output) {
  const plain = output.replace(/\x1b\[[0-9;]*m/g, '')
  assert(!/✖|\[error\]/i.test(plain) && /✔\s+open\b/i.test(plain), '微信开发者工具未确认打开工程，请检查测试号及登录状态。')
}
export function checkResult(tool, output) {
  let data
  try { data = JSON.parse(output.trim()) } catch { throw new Error('开发者工具没有返回有效的自动化结果。') }
  const result = data.result
  assert(data.ok === true && data.tool === tool && result?.success === true && !result.taskId &&
    (!result.status || result.status === 'success'), denied)
  return result
}
export function dimensions(buffer) {
  assert(buffer.length >= 45 && buffer.subarray(0,8).toString('hex') === '89504e470d0a1a0a' &&
    buffer.toString('ascii',12,16) === 'IHDR' && buffer.toString('ascii',buffer.length-8,buffer.length-4) === 'IEND',
    '模拟器未输出完整的 PNG。')
  const width = buffer.readUInt32BE(16), height = buffer.readUInt32BE(20)
  assert(width > 0 && height > 0 && width * height <= 32000000, '截图尺寸无效。')
  return {width,height}
}
export function expectedText(selector,text) {
  assert(typeof selector==='string' && /^[#.][A-Za-z_][A-Za-z0-9_-]{0,79}$/.test(selector) &&
    typeof text==='string' && text.trim() && text.length<=200 && !/[\x00-\x1f\x7f]/.test(text),
    '请提供单个元素的 ID 或类选择器及预期文案。')
  return {selector,text}
}
export function checkText(output,expected) {
  const data=JSON.parse(output.trim())
  assert(data.ok===true && data.tool==='automation_element_action' && typeof data.result==='string' &&
    data.result.trim()===expected.text,'模拟器实际文字与预期不符。请检查代码和编译缓存，确认后重新取图。')
  return data.result.trim()
}
export async function captureSimulator(root, page, expected, scene) {
  const support = capability()
  assert(support.available, support.reason)
  async function call(file, args) {
    try {
      return await exec(file, args, { cwd:bin, timeout:30000, maxBuffer:512*1024, shell:false })
    } catch { throw new Error(denied) }
  }
  const opened = await call(cli, ['open','--project',root])
  checkOpen(opened.stdout + '\n' + opened.stderr)
  async function tool(name, ...args) {
    const out = await call(driver, ['-c','codex',name,'--project',root,...args])
    return checkResult(name, out.stdout)
  }
  const ready = await tool('simulator_open_page','--page',page)
  assert(ready.page === page, '模拟器编译的页面与选择不符。')
  async function current() {
    const state = await tool('automation_runtime_info','--action','currentPage')
    const item = state.currentPage
    assert(Number.isInteger(item?.pageId) && item.path === page && item.route === '/' + page, '模拟器已跳到其他页面，无法核对截图。')
    return item
  }
  // A successful compile request can still leave the old WebView alive briefly.
  // Require a stable page instance, then check it again after the screenshot.
  let before
  for (let attempt = 0; attempt < 6; attempt++) {
    await pause(650)
    try {
      const next = await current()
      if (before?.pageId === next.pageId) break
      before = next
    } catch (err) {
      before = undefined
      if (attempt === 5) throw err
    }
    assert(attempt < 5,'模拟器页面尚未稳定，请重试。')
  }
  async function verifyText(expected) {
    const {selector}=expectedText(expected.selector,expected.text)
    const out=await call(driver,['-c','codex','automation_element_action','--project',root,
      '--action','text','--selector',selector,'--wait-for-selector',selector])
    return checkText(out.stdout,expected)
  }
  const named=scene && scene.id!=='default'
  async function verify(){
    if(named){
      const {data}=await tool('automation_page_action','--action','getData')
      checkScene(data,scene,before.pageId)
      await verifyText(scene)
      await verifyText({selector:'#confirm',text:scene.button})
    }
    return expected ? verifyText(expected) : null
  }
  const folder = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'peach-sim-'))
  async function take(name,selector){
    const file=path.join(folder,name+'.png')
    const shot = await tool('simulator_screenshot','--wait','1','--optimize','false','--path',file,
      ...(selector?['--wait-for-selector',selector]:[]))
    const time = new Date().toISOString()
    const stat = fs.lstatSync(file)
    assert(shot.path === file && stat.isFile() && stat.nlink === 1 && stat.size <= 16000000, '无法核对模拟器输出。')
    const bytes = fs.readFileSync(file)
    const {width,height} = dimensions(bytes)
    assert(width === shot.imageWidth && height === shot.imageHeight, '截图与工具回报的尺寸不符。')
    return {bytes,width,height,time}
  }
  try {
    let initial
    if(named){
      const {data}=await tool('automation_page_action','--action','getData')
      assert(data?.__webviewId__===before.pageId && data.dayIndex===0 && data.empty===false && !data.selection,
        '没有回到示例初始日期，无法安全重放。请重新编译。')
      if(scene.id==='full'){
        initial=regions((await take('initial','#slot-0')).bytes)
        await tool('automation_element_action','--selector','#day-2','--action','tap','--wait-for-selector','#day-2')
      }
    }
    await verify()
    const frame=await take('simulator',scene?.selector)
    const verifiedText=await verify()
    const after = await current()
    assert(before.pageId === after.pageId, '截图期间页面发生切换，请重新获取。')
    const result={...frame,verifiedText,pageId:after.pageId,title:String(after.title || page).slice(0,120)}
    if(named){
      const proof=regions(frame.bytes)
      assert(proof.calendar!==initial?.calendar,'满约画面与初始画面相同，请核对编译结果。')
      result.verifiedScene={...scene,...proof}
    }
    return result
  } finally { fs.rmSync(folder, {recursive:true, force:true}) }
}
