import fs from 'node:fs'
import path from 'node:path'
import { digest, ensure, readFile } from './preview-store.mjs'
import { expectedText } from './simulator.mjs'

// The browser cannot supply filenames or executable selectors. Snapshot only the
// registered page. Other files are still covered by the full source manifest.
function snapshot(target,scope,files) {
  const file=path.join(target.root,scope.file)
  ensure(Object.hasOwn(files,scope.file) && fs.realpathSync(file)===file,'目标页面已移除或路径不安全。')
  const bytes=readFile(file,256000)
  ensure(digest(bytes)===files[scope.file],'目标文件已变化，请重新核对。')
  return bytes.toString('utf8')
}

export function permission(target,scope) {
  try {
    for(const name of scope.files||[scope.file]){
      const file=path.resolve(target.root,name)
      ensure(file.startsWith(target.root+path.sep) && fs.realpathSync(file)===file && fs.lstatSync(file).isFile())
      ensure(process.platform==='win32' || (fs.statSync(file).mode & 0o222)!==0)
      fs.accessSync(file,fs.constants.R_OK | fs.constants.W_OK)
    }
    fs.accessSync(target.dir,fs.constants.W_OK | fs.constants.X_OK)
  } catch { throw new Error('缺少目标文件读写或任务目录写入权限。') }
}

function buttons(source) {
  return [...source.matchAll(/<button\b[^>]*?\sid=["']([\w-]+)["'][^>]*>([\s\S]*?)<\/button>/g)]
}

// Also recognize a short, unquoted label in an explicit text-change clause.
// Derive it from the original feedback, including for tasks claimed before upgrade.
function requestedLabel(comment) {
  return comment.match(/(?:为|成|至)\s*[「『“"‘']([^」』”"’']+)[」』”"’']/)?.[1] ??
    comment.match(/(?:文案|文字|文本|字样|标签)\s*(?:改成|改为|换成|替换为|修改为|调整为)\s*([\p{L}\p{N}·_-]{1,32})\s*(?=[，。；,;.!！]|$)/u)?.[1]
}

export function verifyLabel(task,value) {
  if(task.scope?.kind!=='button-text') return
  const requested=task.scope.requested ?? requestedLabel(task.comment)
  ensure(!requested || value===requested,'实际按钮文字与反馈指定的内容不符。')
}

export function plan(target,shot,task,files,selector,paths) {
  ensure(target.pages().includes(shot.page))
  const file=path.relative(target.root,path.join(target.app,shot.page+'.wxml'))
  const original=snapshot(target,{file},files)
  const all=buttons(original)
  const buttonRequest=/按钮|按键|按鈕|按鍵|主操作|CTA|button/i.test(task.comment)
  const localText=buttonRequest && /文案|文字|改字|改成|改为|字样|换成|文本|措辞|用词|标签/.test(task.comment)
  if(!selector && buttonRequest && (localText || !/样式|颜色|圆角|背景|字号/.test(task.comment)))
    selector=shot.verifiedScene?'#confirm':all.length===1?'#'+all[0][1]:undefined
  const scope={file,page:shot.page,scene:shot.scene,kind:'manual',request:task.comment}
  if(paths){
    ensure(!selector && !localText && paths.length>0 && paths.length<=20 && paths.every(p=>Object.hasOwn(files,p)),
      '请在领取前核对已有文件。按钮改字任务仅允许指定目标元素。')
    scope.files=[...new Set(paths)]
  }
  if(selector) {
    ensure(/^#[a-zA-Z_][\w-]{0,79}$/.test(selector),'局部文案需指定唯一按钮 ID。')
    const matches=all.filter(m=>'#'+m[1]===selector)
    ensure(matches.length===1,'无法唯一定位目标按钮，请先明确调整范围。')
    const [match]=matches
    const previous=selector==='#confirm' && shot.verifiedScene ? shot.verifiedScene.button : match[2].trim()
    ensure(previous && !/[<>{}]/.test(previous) && match[2].split(previous).length===2,
      '无法唯一定位目标文案，请先明确页面状态和范围。')
    const start=match.index+match[0].indexOf('>')+1+match[2].indexOf(previous)
    const requested=requestedLabel(task.comment)
    Object.assign(scope,{kind:'button-text',selector,previous,start,requested})
  } else ensure(!localText,'请先用 --target 指明需要改字的按钮 ID。')
  return {scope,original}
}

function difference(before,after) {
  const a=before.split('\n'),b=after.split('\n')
  const lines=[]
  for(let i=0;i<Math.max(a.length,b.length) && lines.length<6;i++) {
    if(a[i]!==b[i]) lines.push({line:i+1,before:a[i]?.slice(0,260),after:b[i]?.slice(0,260)})
  }
  return lines
}

// Only the selected text interval may differ. No regex rewriting or normalization
// of the surrounding WXML, attributes, CSS or other conditional branches.
export function inspectChange(target,state,task,source,changed,design,expected,report) {
  const {scope}=task, before=state.original
  ensure(scope && typeof before==='string' && digest(before)===state.baseline[scope.file],
    '缺少领取时的目标范围，请撤回后重新取图。')
  report.outside=changed.filter(name=>!(scope.files||[scope.file]).includes(name))
  ensure(!report.outside.length,'超出已记录的页面范围。'+report.outside.join('、'))
  const after=snapshot(target,scope,source.files)
  report.lines=difference(before,after)
  report.manual='请人工核对版式、交互、其他状态及未覆盖的视觉规范。'
  const {start,previous,selector}=scope
  report.rule=design?.spec.primary
  const approved=report.rule?.match(/标题[^#\n]{0,30}(#[a-f\d]{6})\b/i)?.[1]
  if(approved){
    // Only literal inline title colors. Do not confuse background-color with color.
    for(const [tag] of after.matchAll(/<[\w-]+\s[^<>]*>/g)){
      const names=tag.match(/\sclass\s*=\s*(["'])(.*?)\1/)?.[2].split(/\s+/)
      if(!names?.some(name=>name==='title'||name==='page-title')) continue
      const style=tag.match(/\sstyle\s*=\s*(["'])(.*?)\1/)?.[2]
      const color=style?.match(/(?:^|;)\s*color\s*:\s*(#[a-f\d]{6})\b/i)?.[1]
      if(color && color.toLowerCase()!==approved.toLowerCase())
        throw new Error('标题颜色 '+color+' 与基线 '+approved+' 冲突。')
    }
  }
  if(scope.kind==='manual') {
    report.manual='未能自动定位目标。请逐项人工核对页面差异、实际效果和设计规范。'
    return expected
  }
  const prefix=before.slice(0,start),suffix=before.slice(start+previous.length)
  const value=after.slice(start,after.length-suffix.length)
  ensure(after.startsWith(prefix) && after.endsWith(suffix) && value!==previous &&
    value.trim()===value && !/[<>{}'"\\&]/.test(value),'超出按钮文字范围或目标未改变，请逐行核对差异。')
  verifyLabel(task,value)
  const actual=expectedText(selector,value)
  ensure(!expected || (expected.selector===selector && expected.text===value),'复测目标与领取范围或源码文案不符。')
  report.target=actual
  return actual
}
