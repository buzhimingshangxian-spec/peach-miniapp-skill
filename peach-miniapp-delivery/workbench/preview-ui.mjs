import { autosave } from './autosave.mjs'
const $ = id => document.getElementById(id)
const key = location.hash.slice(1)
const states = {pending:'等待领取',in_progress:'助手已领取',blocked:'复测受阻',
  awaiting_human_review:'等待你确认',accepted:'已确认',changes_requested:'已追加意见',withdrawn:'已撤回'}
const stamp = iso => new Date(iso).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
const paused = task => task?.status==='blocked' && task.blockKind==='paused'
const version = shot => '第 ' + shot.number + ' 版'
const node = (tag,text) => {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  return el
}
function message(id,text='') {
  $(id).hidden = !text
  $(id).textContent = text
}
let data, busy=false, polling=false, shown=[], links=[]
let draftId=null, unverified=false
function invalidate(){
  unverified=true
  if(!data?.captures.length) return
  message('stale','旧版本或暂时无法核对。请保留未保存的文字，重新核对工程后再提交。')
  $('submit').disabled=true
  $('accept').hidden=true
  $('pictures').querySelectorAll('figcaption').forEach(label=>{label.textContent='历史截图 · 待重新核对'})
  shown=[]
}
const drafts=autosave(async()=>{
  const shot=data.captures.at(-1)
  const saved=await api('/draft',{captureId:shot.id,revision:data.revision,draftId,comment:$('comment').value})
  draftId=saved.id
},text=>message('draftStatus',text),text=>{invalidate();message('failure',text)})
async function api(path='',payload) {
  const headers = {Authorization:'Bearer '+key}
  if (payload) headers['Content-Type']='application/json'
  const res = await fetch('/api/preview'+path,{headers,keepalive:path==='/draft',method:payload?'POST':'GET',
    body:payload ? JSON.stringify(payload) : undefined}).catch(()=>{
    throw new Error('未连接到本机服务。请在原测试目录重新启动预览。')
  })
  if (!res.ok) throw new Error((await res.json()).error)
  if (path.startsWith('/image/')) return res.blob()
  return res.json()
}
function enlarge(url) {
  $('full').src=url
  $('large').showModal()
}
async function pictures(captures) {
  const ids=captures.map(c=>c.id+c.stale)
  if (ids.join()===shown.join() && shown.length) return
  const blobs=await Promise.all(captures.map(c=>api('/image/'+c.id)))
  links.forEach(url=>URL.revokeObjectURL(url))
  shown=ids
  links=blobs.map(b=>URL.createObjectURL(b))
  const caption=captures.length===1?['当前截图']:['修改前','修改后']
  $('pictures').replaceChildren(...captures.map((shot,i)=>{
    const figure=node('figure')
    const label=(shot.stale?(captures.length===1?'历史截图':caption[i]+' · 旧版本'):caption[i])+' · '+version(shot)+(shot.sceneLabel?' · '+shot.sceneLabel:'')
    const button=node('button')
    const img=node('img')
    img.alt=label+'，'+shot.title
    img.src=links[i]
    button.append(img)
    button.onclick=()=>enlarge(links[i])
    figure.append(node('figcaption',label),button,node('small',stamp(shot.time)+' · '+shot.source.slice(0,8)))
    return figure
  }))
}
function historyButton(shot,title) {
  const show=node('button',title+(shot.stale?' · 旧版':''))
  show.onclick=async()=>{
    try {
      const url=URL.createObjectURL(await api('/image/'+shot.id))
      $('large').addEventListener('close',()=>URL.revokeObjectURL(url),{once:true})
      enlarge(url)
    } catch(e){message('failure',e.message)}
  }
  return show
}
function list(state) {
  $('archive').hidden=state.captures.length<2
  $('older').replaceChildren(...state.captures.slice(0,-1).reverse().map(shot=>
    historyButton(shot,version(shot)+' · '+shot.page+' · '+shot.sceneLabel+' · '+stamp(shot.time))))
  const box=$('entries')
  box.replaceChildren()
  if(!state.tasks.length) {
    const none=node('p','提交后，处理进度会显示在这里。')
    none.className='muted'
    box.append(none)
  }
  for(const t of [...state.tasks].reverse()){
    const row=node('div')
    row.className='entry'
    const original=state.captures.find(c=>c.id===t.captureId)
    row.append(node('small',version(original)+' · '+(original.sceneLabel||'初始状态')+' · '+(paused(t)?'已暂停':states[t.status])+' · '+stamp(t.createdAt)),node('p',t.comment))
    for(const [id,title] of [[t.captureId,'原图'],[t.resultId,'复测图']]){
      if(!id) continue
      row.append(historyButton(state.captures.find(c=>c.id===id),title))
    }
    if(t.stale) row.append(node('p','旧任务 · '+t.stale))
    if(t.reason && t.status==='blocked') row.append(node('p',t.reason))
    if(t.scope) row.append(node('small','范围 · '+(t.scope.files||[t.scope.file]).join('、')+' '+(t.scope.selector||'人工核对')))
    if(t.result?.report){
      const report=t.result.report
      const detail=node('details')
      detail.append(node('summary','查看复测范围与人工核对项'),node('p',report.changed.join('、')))
      if(report.rule) detail.append(node('p','基线 · '+report.rule))
      if(report.target) detail.append(node('p',report.target.selector+' · '+report.target.text))
      if(report.protected) detail.append(node('p','本示例标题及排期区域像素一致。'))
      for(const line of report.lines||[]) detail.append(node('p','第 '+line.line+' 行 · '+(line.before||'')+' → '+(line.after||'')))
      detail.append(node('p',report.manual))
      row.append(detail)
    }
    for(const failure of t.failures||[]){
      const detail=node('details')
      detail.append(node('summary','复测差异 · '+failure.reason),node('p',failure.report.changed.join('、')))
      for(const line of failure.report.lines||[]) detail.append(node('p','第 '+line.line+' 行 · '+(line.before||'')+' → '+(line.after||'')))
      row.append(detail)
    }
    box.append(row)
  }
}
function setup(on) {
  $('setup').hidden=!on
  $('workspace').hidden=on
  $('switch').textContent=on?'返回截图':'工程与页面'
  $('consent').checked=false
  $('capture').disabled=true
}
async function render(next) {
  const latest=next.captures.at(-1)
  const task=next.tasks.at(-1)
  const status=task?.status
  const review=status==='awaiting_human_review'
  const locked=['pending','in_progress','blocked'].includes(status)
  const paired=latest && latest.id===task?.resultId &&
    ['awaiting_human_review','accepted'].includes(status)
  if(latest) {
    const captures=paired ? [next.captures.find(c=>c.id===task.captureId),latest] : [latest]
    await pictures(captures)
    $('title').textContent=latest.title || latest.page
    $('route').textContent=latest.page+'　·　'+(latest.sceneLabel||'初始状态')+
      (latest.verifiedScene?'　·　已核对「'+latest.verifiedScene.text+'」和「'+latest.verifiedScene.button+'」':'')+'　·　'+latest.width+' × '+latest.height+
      (latest.design?'　·　基线 v'+latest.design.version:'')+
      (latest.verifiedText && latest.verifiedText.text!==latest.verifiedScene?.button?'　·　已核对文案「'+latest.verifiedText.text+'」':'')
  }
  if(!data || data.captures.at(-1)?.id!==latest?.id || data.captures.at(-1)?.stale!==latest?.stale ||
    data.requirements!==next.requirements || next.revision!==data.revision){
    $('comment').value=next.draft?.comment||''
    draftId=next.draft?.id??null
    message('draftStatus',next.draft?'已恢复此截图的本机草稿，尚未提交。':'')
    count()
  }
  data=next
  unverified=false
  $('submit').disabled=false
  $('project').textContent=next.name+'　·　'+(next.support.available?'本地小程序工程':'真预览不可用')
  $('design').textContent=next.design ? '设计基线 · 第 '+next.design.version+' 版' : '设计参考'
  message('stale',latest?.stale?'旧版本 · '+latest.stale+'仅供历史查看。'+(locked||review?'处理或撤回原任务后，':'请')+'从「工程与页面」重新取图。':'')
  $('target').textContent=next.root
  $('page').replaceChildren(...next.pages.map(p=>new Option(p,p)))
  if(latest && next.pages.includes(latest.page)) $('page').value=latest.page
  chooseScene(latest?.scene)
  setup(!latest)
  $('switch').hidden=!latest || locked || review
  if(!next.support.available) message('failure',next.support.reason+' 仍可在新项目空目录中启动原有的四步初始化。')
  if(!latest) return
  const same=task && (task.captureId===latest.id || task.resultId===latest.id)
  $('badge').textContent=task?.stale && (locked || review)?'旧任务':paused(task)?'已暂停':
    latest.stale && !locked?'旧版本':same?states[status]:'可反馈'
  $('badge').classList.toggle('wait',locked || review)
  const help={
    pending:'意见已保存。请回到原对话让助手领取，尚未开始修改。',
    in_progress:'助手已领取本轮反馈。复测完成后，这里会自动显示新截图。',
    blocked:task?.reason,
    awaiting_human_review:'请对比两版截图，满意后确认。仍需调整时，直接提交下一条意见。',
    accepted:'本轮效果已确认。还有其他想法时，可以继续提交。',
    withdrawn:'反馈已撤回。可重新获取截图或继续提交意见。'
  }
  message('recovery',task?.recovery||'')
  $('hintText').textContent=task?.stale && (locked || review)?'旧需求任务不能继续执行或确认。':
    review && !latest.stale ? task.result.report.manual+'对比后再确认效果。':
    latest.stale && !locked?'当前截图失效，无法提交反馈。':(same && help[status]) || '意见会关联当前截图，保存在此工程的私有记录中。'
  message('active',(locked||review)?task.comment:'')
  $('accept').hidden=!review || !!latest.stale || !!task.stale
  $('commentForm').hidden=locked || !!latest.stale || !!(review && task.stale)
  $('label').textContent=review?'还想调整哪里？':'具体想调整哪里？'
  $('submit').textContent=review?'继续提出修改意见':'提交修改意见'
  $('submit').classList.toggle('again',review)
  $('withdraw').hidden=!['pending','blocked','awaiting_human_review'].includes(status) && !(status==='in_progress' && task.stale)
  $('handoff').hidden=!locked || !!task.stale || (paused(task) && !task.canResume)
  if(locked){
    const action=task.canResume?'请先核对原任务授权、版本和写权限，再执行 --preview --resume ':
      status==='pending'?'请核对授权并领取反馈任务 ':status==='blocked'?'请核对差异并仅重试复测，任务 ':'请检查并继续已领取的任务 '
    $('instructions').textContent=action+task.id+'。请勿重复修改。\n'+next.root
    $('handoff').open=!!task.canResume
    $('copy').textContent=task.canResume?'复制恢复指令给助手':'复制接续提示'
  }
  list(next)
}
async function refresh(force=false) {
  if(polling || busy || drafts.pending()) return
  polling=true
  try {
    const result=await api()
    if(!busy && !drafts.pending() && (force || unverified || data?.requirements!==result.requirements ||
      data?.tasks.at(-1)?.recovery!==result.tasks.at(-1)?.recovery ||
      data?.captures.at(-1)?.stale!==result.captures.at(-1)?.stale || data?.revision!==result.revision || data?.design?.sha256!==result.design?.sha256 || data?.support.available!==result.support.available)) {
      message('failure')
      await render(result)
    }
  } catch(e){invalidate();message('failure',e.message)}
  finally {polling=false}
}
async function act(action,body) {
  if(busy || !data || (unverified && ['feedback','accept'].includes(action))) return
  busy=true
  message('failure')
  message('notice',action==='capture'?'正在打开微信开发者工具、编译并核对页面，请稍候…':'')
  for(const id of ['capture','accept','submit','withdraw']) $(id).disabled=true
  try {
    $('comment').disabled=true
    if(!await drafts.flush()) return
    await api('/'+action,{revision:data.revision,...(action==='feedback'?{draftId}:{}),...body})
    await render(await api())
    message('notice')
  } catch(e){
    if(action==='feedback' || action==='accept') invalidate()
    message('notice')
    message('failure',(action==='capture'?'真预览不可用。':'')+e.message)
  } finally {
    busy=false
    $('comment').disabled=false
    for(const id of ['accept','submit','withdraw']) $(id).disabled=false
    if(unverified) $('submit').disabled=true
    consent()
  }
}
function count(){ $('length').textContent=$('comment').value.length+' / 1600' }
function consent(){ $('capture').disabled=busy || !data?.support.available || !$('consent').checked }
$('comment').oninput=()=>{count();drafts.edit()}
function chooseScene(preferred){
  const options=data.scenes[$('page').value]
  $('scene').replaceChildren(...options.map(s=>new Option(s.label,s.id)))
  if(options.some(s=>s.id===preferred)) $('scene').value=preferred
  $('scene').onchange()
}
$('page').onchange=()=>chooseScene()
$('scene').onchange=()=>{
  $('sceneHelp').textContent=$('scene').value==='full'?'编译后将自动点击示例日期 14 日，核对满约提示并截图。':
    $('scene').value==='normal'?'核对示例首日的可约时段和按钮文案。':'当前页面仅支持初始状态。'
  $('consent').checked=false
  consent()
}
$('consent').onchange=consent
$('capture').onclick=()=>act('capture',{page:$('page').value,scene:$('scene').value,project:data.project,confirmed:$('consent').checked})
$('switch').onclick=()=>{if(!busy) setup($('setup').hidden)}
$('commentForm').onsubmit=e=>{
  e.preventDefault()
  const comment=$('comment').value.trim()
  if(!comment) return message('failure','请先填写修改意见。')
  act('feedback',{comment,captureId:data.captures.at(-1).id})
}
$('accept').onclick=()=>{
  if ($('comment').value.trim()) return message('failure','还有未提交的修改意见，请先提交，或清空后确认效果。')
  act('accept',{captureId:data.captures.at(-1).id,taskId:data.tasks.at(-1).id})
}
$('withdraw').onclick=()=>{
  if(confirm('确认撤回这轮反馈？已保存的记录和代码改动会保留。')) act('withdraw',{taskId:data.tasks.at(-1).id})
}
$('copy').onclick=async()=>{
  try {await navigator.clipboard.writeText($('instructions').textContent);$('copy').textContent='已复制'}
  catch { $('copy').textContent='请手动复制上方内容' }
}
$('design').onclick=async()=>{
  if(!busy && await drafts.flush())
    location.href='/design?from=preview'+location.hash
}
$('help').onclick=()=>$('guide').showModal()
$('ok').onclick=()=>$('guide').close()
$('close').onclick=()=>$('large').close()
await refresh(true)
setInterval(()=>{if(!document.hidden) refresh()},3500)
document.addEventListener('visibilitychange',()=>{if(!document.hidden) refresh()})
