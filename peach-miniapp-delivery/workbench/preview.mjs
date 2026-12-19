import { scenes,regions } from './preview-scenes.mjs'
import { currentDesign } from './design.mjs'
import { randomUUID } from 'node:crypto'
import { project, privateStore, digest, ensure, validId } from './preview-store.mjs'
import { captureSimulator, capability, dimensions, expectedText } from './simulator.mjs'

const time = () => new Date().toISOString()
const last = a => a.at(-1)
const latest = state => last(state.captures)
const current = state => last(state.tasks)
const selected = (data,payload) => {
  const shot = latest(data)
  ensure(shot && shot.id === payload.captureId, '截图已更新，请核对最新版本。')
  return shot
}
function exact(body, keys) {
  ensure(body && typeof body === 'object' && Number.isSafeInteger(body.revision) &&
    Object.keys(body).length === keys.length && keys.every(k => Object.hasOwn(body,k)),
  '请求字段无效，请重新核对。')
}

export function review(cwd, adapter = {capture:captureSimulator,capability}) {
  const target = project(cwd)
  const store = privateStore(target)
  const design = () => currentDesign(target.root)
  function stamp(record) {
    return record ? {version:record.version,sha256:record.sha256} : null
  }
  function checkDesign(shot) {
    const record=design()
    ensure((shot.design?.sha256??null)===(record?.sha256??null),
      '设计基线已变化，请核对范围并重新取图。')
    return record
  }
  function view() {
    const state = store.state()
    const support = adapter.capability()
    const pages=target.pages()
    const options=Object.fromEntries(pages.map(p=>[p,scenes(target.app,p).map(({id,label})=>({id,label}))]))
    return { design:stamp(design()), name:target.name, root:target.root, project:target.key, pages, scenes:options,
      revision:state.revision, captures:state.captures, tasks:state.tasks, support, index:store.index }
  }
  function unchanged(shot) {
    checkDesign(shot)
    const source = target.source()
    ensure(shot.source === source.hash,'源码已变化，请保留修改并重新获取截图。')
    return source
  }
  function active(data,id) {
    const task = current(data)
    ensure(validId(id) && task && task.id === id,'任务未找到或已被新任务替代。')
    return task
  }
  // No web endpoints for claim, source edits or retest.
  function claim(id) {
    const data = store.state()
    const task = active(data,id)
    ensure(task.status === 'pending','只能领取待处理的任务。')
    const shot = selected(data,task)
    store.image(shot.id)
    const source = unchanged(shot)
    return store.write(data.revision, state => {
      const task = active(state,id)
      Object.assign(task, {status:'in_progress',claimedAt:time()})
      state.baseline = source.files
      return {root:target.root,record:store.index,task,shot,design:checkDesign(shot)}
    })
  }
  function checkClaim(id) {
    const state = store.state()
    const task = active(state,id)
    ensure(task.status === 'in_progress','当前任务尚未领取。')
    const shot = selected(state,task)
    store.image(shot.id)
    unchanged(shot)
    return {root:target.root, task, source:shot.source,design:checkDesign(shot)}
  }
  function suspend(id) {
    const state = store.state()
    ensure(active(state,id).status === 'in_progress','当前任务未在处理中。')
    return store.write(state.revision, data => Object.assign(active(data,id),{
      status:'blocked',reason:'助手已暂停处理，请核对改动范围后再继续。',failedAt:time()
    }))
  }
  async function collect(page, revision, source, taskId = null, changed = [], expected, sceneId) {
    ensure(target.pages().includes(page),'只能选择本项目已注册的页面。')
    const approved=stamp(taskId ? checkDesign(latest(store.state())) : design())
    const options=scenes(target.app,page)
    const scene=sceneId===undefined ? options[0] : options.find(s=>s.id===sceneId)
    ensure(scene,'该页面不支持所选状态，请重新核对。')
    const result = await adapter.capture(target.root,page,expected,scene)
    if(expected) ensure(result.verifiedText===expected.text,'未核对模拟器文案。')
    const {width,height} = dimensions(result.bytes)
    ensure(result.width === width && result.height === height && result.bytes.length <= 16_000_000)
    if(scene.id!=='default'){
      const proof=result.verifiedScene
      ensure(proof && Object.entries({...scene,...regions(result.bytes)}).every(([k,v])=>v===proof[k]),
        '未核对模拟器目标状态与截图。')
      if(taskId){
        const state=store.state()
        const original=state.captures.find(c=>c.id===active(state,taskId).captureId)
        const previous=regions(store.image(original.id))
        ensure(original.scene===scene.id && previous.content!==proof.content,
          '目标状态的画面没有变化，请检查是否加载了旧画面或选错状态。')
        if(original.verifiedScene.button!==scene.button)
          ensure(previous.action!==proof.action,'按钮文案与画面变化不一致，已停止展示复测图。')
        if(original.verifiedScene.text!==scene.text)
          ensure(previous.calendar!==proof.calendar,'时段文案与画面变化不一致，已停止展示复测图。')
      }
    }
    ensure(source.hash === target.source().hash,'取图时源码发生变化，请重新核对。')
    return store.write(revision, data => {
      checkDesign({design:approved})
      const capture = {design:approved,id:randomUUID(),number:data.captures.length+1,source:source.hash,page,
        title:result.title,time:result.time,width,height,sha256:digest(result.bytes),
        pageId:result.pageId,provider:'wechatide/simulator_screenshot'}
      capture.scene=scene.id
      capture.sceneLabel=scene.label
      if(scene.id!=='default') capture.verifiedScene=result.verifiedScene
      if(expected) capture.verifiedText=expected
      store.saveImage(capture.id,result.bytes)
      data.captures.push(capture)
      if (taskId) {
        const task=active(data,taskId)
        if(task.resultId) (task.supersededResults??=[]).push(task.resultId)
        Object.assign(task,{status:'awaiting_human_review',resultId:capture.id,
          changed,retestedAt:time(),reason:null})
        delete data.baseline
      }
      return capture
    })
  }
  async function retest(id, allowed, expected) {
    const state = store.state()
    const task = active(state,id)
    // A stale rendering can have a fresh page ID. Recheck the exact same
    // unapproved build only. Keep the original capture in the audit trail.
    if(expected && task.status==='awaiting_human_review'){
      const previous=latest(state)
      ensure(previous.id===task.resultId && task.changed.length===allowed.length &&
        task.changed.every(p=>allowed.includes(p)), '请核对上次复测的范围。')
      store.image(previous.id)
      return collect(previous.page,state.revision,unchanged(previous),id,task.changed,expected,previous.scene)
    }
    ensure(['in_progress','blocked'].includes(task.status),'请先领取任务。')
    const before = selected(state,task)
    store.image(before.id)
    const source = target.source()
    const baseline = state.baseline
    ensure(baseline && digest(JSON.stringify(baseline)) === before.source,'缺少有效的领取基线。')
    const changed = [...new Set([...Object.keys(baseline),...Object.keys(source.files)])]
      .filter(name=>source.files[name] !== baseline[name])
    ensure(changed.length > 0 && allowed.length === changed.length && changed.every(p=>allowed.includes(p)),
      '改动与指定的文件范围不符，请核对领取后的全部差异。')
    try {
      return await collect(before.page,state.revision,source,id,changed,expected,before.scene)
    } catch (err) {
      store.write(state.revision, data=>Object.assign(active(data,id),{
        status:'blocked',reason:'复测未通过。请助手核对源码、工具和页面后重试。',failedAt:time()}))
      throw err
    }
  }
  let busy = false
  async function submit(action, input) {
    const state = store.state()
    const task = current(state)
    ensure(!busy && input && state.revision === input.revision, '已有操作或记录已变化，请刷新后核对。')
    if (action === 'capture') {
      exact(input,['revision','project','page','confirmed',...(Object.hasOwn(input,'scene')?['scene']:[])])
      ensure(input.project === target.key && input.confirmed === true,'请核对并确认当前测试工程。')
      ensure(!task || ['accepted','withdrawn'].includes(task.status),'请先处理当前反馈。')
      busy = true
      try { return await collect(input.page,state.revision,target.source(),null,[],undefined,input.scene) }
      finally { busy = false }
    }
    if (action === 'withdraw') {
      exact(input,['revision','taskId'])
      const task = active(state,input.taskId)
      ensure(['pending','blocked','awaiting_human_review'].includes(task.status),'当前任务无法撤回。')
      return store.write(state.revision, data => {
        delete data.baseline
        return Object.assign(current(data),{status:'withdrawn',withdrawnAt:time()})
      })
    }
    exact(input,action === 'feedback' ? ['revision','captureId','comment'] : ['revision','captureId','taskId'])
    const shot = selected(state,input)
    store.image(shot.id)
    unchanged(shot)
    if (action === 'accept') {
      const t = active(state,input.taskId)
      ensure(t.status === 'awaiting_human_review' && t.resultId === shot.id,'当前版本尚不可验收。')
      return store.write(state.revision, data => Object.assign(current(data),{status:'accepted',acceptedAt:time()}))
    }
    ensure(action === 'feedback' && (!task || ['withdrawn','accepted','awaiting_human_review'].includes(task.status)),
      '当前任务仍在处理中。')
    const comment = input.comment
    ensure(typeof comment === 'string' && comment.trim() && comment.length <= 1600 &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(comment), '修改意见须为 1 至 1600 字。')
    return store.write(state.revision, data => {
      const prior = current(data)
      if (prior?.status === 'awaiting_human_review') {
        Object.assign(prior,{status:'changes_requested',reviewedAt:time()})
      }
      const next = {id:randomUUID(),page:shot.page,scene:shot.scene||'default',captureId:shot.id,sha256:shot.sha256,
        comment:comment.trim(),status:'pending',createdAt:time(),source:'browser'}
      data.tasks.push(next)
      return next
    })
  }
  return {view,submit,image:store.image,claim,checkClaim,suspend,retest}
}

export async function agentAction(cwd, args) {
  const service = review(cwd)
  if (args.length === 1 && args[0] === '--list') return service.view()
  if (args.length === 2 && args[0] === '--claim') return service.claim(args[1])
  if (args.length === 2 && args[0] === '--check') return service.checkClaim(args[1])
  if (args.length === 2 && args[0] === '--suspend') return service.suspend(args[1])
  if (args.length >= 7 && args[0] === '--retest' && args[2] === '--expect-text' && args[5] === '--changed') {
    return service.retest(args[1],args.slice(6),expectedText(args[3],args[4]))
  }
  if (args.length >= 4 && args[0] === '--retest' && args[2] === '--changed') {
    return service.retest(args[1],args.slice(3))
  }
  throw new Error('使用 --preview --list、--claim 任务编号 或 --retest 任务编号 --changed 已核对的相对文件名。')
}
