import { scenes,regions } from './preview-scenes.mjs'
import { plan, permission, inspectChange, verifyLabel } from './scope.mjs'
import { mismatch } from './version.mjs'
import { designStore } from './design.mjs'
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
  const studio=designStore(target.root)
  const live=()=>studio.context()
  function checkVersion(record,context=live()){
    const reason=mismatch(record,context)
    ensure(!reason,reason+'请核对工程并重新取图。')
    return context
  }
  function view() {
    const state = store.state()
    const support = adapter.capability()
    const pages=target.pages()
    const options=Object.fromEntries(pages.map(p=>[p,scenes(target.app,p).map(({id,label})=>({id,label}))]))
    const version=live(), source=state.captures.length?target.source().hash:null
    const captures=state.captures.map(c=>({...c,stale:mismatch(c,version)||
      (c.source!==source?'源码已变化。':'')}))
    const tasks=state.tasks.map(t=>{
      const origin=captures.find(c=>c.id===t.captureId)
      const stale=mismatch(t,version) || mismatch(origin,version)
      let recovery='',canResume=false
      if(t.status==='blocked'){
        if(stale) recovery='版本已失效，请撤回旧反馈并重新取图。'
        else if(t.blockKind!=='paused') recovery='请对照差异修正问题，再复测原任务。请勿重复执行修改。'
        else if(origin.stale) recovery='源码已变化，请先人工核对差异，恢复原状或撤回后重新取图。'
        else {
          try {
            validateScope(state,t,origin)
            canResume=true
            recovery='核对原任务授权、工程、需求、基线、原图、源码和写权限后，由助手显式恢复。'
          } catch(e){ recovery=e.message+'恢复条件满足后再试。' }
        }
      }
      return {...t,stale,recovery,canResume}
    })
    const shot=last(captures), draft=state.drafts?.[shot?.id]
    return { ...version, name:target.name, root:target.root, pages, scenes:options,
      revision:state.revision, captures, tasks, support, index:store.index,
      draft:draft && !shot.stale && !mismatch(draft,version) && draft.captureId===shot.id &&
        draft.page===shot.page && draft.scene===shot.scene && draft.build===shot.source ? draft : null }
  }
  function unchanged(shot) {
    checkVersion(shot)
    const source = target.source()
    ensure(shot.source === source.hash,'源码已变化，请保留修改并重新获取截图。')
    return source
  }
  function active(data,id) {
    const task = current(data)
    ensure(validId(id) && task && task.id === id,'任务未找到或已被新任务替代。')
    return task
  }
  function original(data,task) {
    const context=checkVersion(task)
    const shot=data.captures.find(c=>c.id===task.captureId)
    checkVersion(shot,context)
    ensure(shot.sha256===task.sha256 && shot.source===task.build && shot.page===task.page &&
      shot.scene===task.scene,'任务和原截图不一致。')
    store.image(shot.id)
    return shot
  }
  // No web endpoints for claim, resume, source edits or retest.
  function claim(id,selector,paths) {
    const data=store.state(),task=active(data,id)
    ensure(task.status==='pending','只能领取待处理的任务。')
    const shot=original(data,task)
    selected(data,task)
    const source=unchanged(shot)
    const scopeData=plan(target,shot,task,source.files,selector,paths)
    permission(target,scopeData.scope)
    return store.write(data.revision,state=>{
      const task=active(state,id)
      unchanged(shot)
      Object.assign(task,{status:'in_progress',claimedAt:time(),scope:scopeData.scope})
      state.original=scopeData.original
      state.baseline=source.files
      return {root:target.root,record:store.index,task,shot,design:studio.baseline()}
    })
  }
  function validateScope(state,task,shot) {
    ensure(state.baseline && digest(JSON.stringify(state.baseline))===shot.source && task.scope &&
      typeof state.original==='string' && digest(state.original)===state.baseline[task.scope.file],
      '任务缺少有效的领取范围。')
    permission(target,task.scope)
  }
  function checkClaim(id,resuming=false) {
    const state=store.state(),task=active(state,id)
    if(resuming) ensure(task.status==='blocked' && task.blockKind==='paused','仅能恢复主动暂停且尚未恢复的任务。')
    else ensure(task.status==='in_progress','当前任务尚未领取。')
    const shot=original(state,task)
    selected(state,task)
    unchanged(shot)
    validateScope(state,task,shot)
    const result={root:target.root,task,source:shot.source,design:studio.baseline()}
    if(!resuming) return result
    return store.write(state.revision,data=>{
      unchanged(shot)
      const next=active(data,id)
      validateScope(data,next,shot)
      Object.assign(next,{status:'in_progress',reason:null,blockKind:null,resumedAt:time()})
      return {...result,task:next}
    })
  }
  const resume=id=>checkClaim(id,true)
  function suspend(id,reason='助手已暂停处理，请核对改动范围后再继续。') {
    ensure(typeof reason==='string' && reason.trim() && reason.length<=300 && !/[\x00-\x1f\x7f]/.test(reason),
      '请提供 1 至 300 字的单行暂停原因。')
    const state=store.state(),task=active(state,id)
    ensure(task.status==='in_progress','当前任务未在处理中。')
    original(state,task)
    return store.write(state.revision,data=>{
      const next=active(data,id)
      const pause={reason:reason.trim(),pausedAt:time()}
      next.pauses??=[]
      next.pauses.push(pause)
      return Object.assign(next,{status:'blocked',blockKind:'paused',...pause})
    })
  }
  async function collect(page, revision, source, taskId = null, changed = [], expected, sceneId, report) {
    ensure(target.pages().includes(page),'只能选择本项目已注册的页面。')
    const approved=live()
    if(taskId) checkVersion(active(store.state(),taskId),approved)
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
        if(report.target?.selector==='#confirm'){
          ensure(original.width===width && original.height===height && previous.protected===proof.protected,
            '受保护的标题或排期区域像素发生变化，请检查非目标改动。')
          report.protected=proof.protected
        }
        if(original.verifiedScene.text!==scene.text)
          ensure(previous.calendar!==proof.calendar,'时段文案与画面变化不一致，已停止展示复测图。')
      }
    }
    ensure(source.hash === target.source().hash,'取图时源码发生变化，请重新核对。')
    return store.write(revision, data => {
      checkVersion(approved)
      const capture = {...approved,id:randomUUID(),number:data.captures.length+1,source:source.hash,page,
        title:result.title,time:result.time,width,height,sha256:digest(result.bytes),
        pageId:result.pageId,provider:'wechatide/simulator_screenshot'}
      capture.scene=scene.id
      capture.sceneLabel=scene.label
      if(scene.id!=='default') capture.verifiedScene=result.verifiedScene
      if(expected) capture.verifiedText=expected
      if(taskId) original(data,active(data,taskId))
      store.saveImage(capture.id,result.bytes)
      data.captures.push(capture)
      if (taskId) {
        const task=active(data,taskId)
        if(task.resultId) (task.supersededResults??=[]).push(task.resultId)
        checkVersion(task,approved)
        const result={...approved,captureId:capture.id,sha256:capture.sha256,source:source.hash,report}
        if(task.result) (task.history??=[]).push(task.result)
        Object.assign(task,{status:'awaiting_human_review',resultId:capture.id,result,
          changed,retestedAt:time(),reason:null,blockKind:null})
        delete data.baseline
        delete data.original
      }
      return capture
    })
  }
  async function retest(id, allowed, expected) {
    const state = store.state()
    const task = active(state,id)
    const originalShot=original(state,task)
    // A stale rendering can have a fresh page ID. Recheck the exact same
    // unapproved build only. Keep the original capture in the audit trail.
    if(expected && task.status==='awaiting_human_review'){
      const previous=latest(state)
      ensure(previous.id===task.resultId && task.changed.length===allowed.length &&
        task.changed.every(p=>allowed.includes(p)), '请核对上次复测的范围。')
      store.image(previous.id)
      checkVersion(task.result)
      verifyLabel(task,expected.text)
      const report=task.result.report
      ensure(!report.target || (report.target.selector===expected.selector && report.target.text===expected.text),
        '不可变更上次复测的目标文案。')
      return collect(previous.page,state.revision,unchanged(previous),id,task.changed,expected,previous.scene,{...report})
    }
    ensure(task.status==='in_progress' || task.status==='blocked' && task.blockKind==='retest',
      '请先领取任务，暂停时需显式恢复。')
    const before = selected(state,task)
    ensure(before.id===originalShot.id)
    const source = target.source()
    const baseline = state.baseline
    ensure(baseline && digest(JSON.stringify(baseline)) === before.source,'缺少有效的领取基线。')
    const changed = [...new Set([...Object.keys(baseline),...Object.keys(source.files)])]
      .filter(name=>source.files[name] !== baseline[name])
    ensure(changed.length>0,'没有检测到代码改动。')
    const report={changed,source:source.hash,scope:task.scope}
    try {
      ensure(allowed.length===changed.length && changed.every(p=>allowed.includes(p)),
        '改动与指定的文件范围不符，请核对领取后的全部差异。')
      const verified=inspectChange(target,state,task,source,changed,studio.baseline(),expected,report)
      checkVersion(task)
      return await collect(before.page,state.revision,source,id,changed,verified,before.scene,report)
    } catch (err) {
      if(store.state().revision===state.revision) store.write(state.revision,data=>{
        const t=active(data,id)
        const reason=err.code?'无法读取目标文件或调用模拟器，请检查环境。':err.message
        const failure={workspace:t.workspace,project:t.project,requirements:t.requirements,
          design:t.design,reason,report,failedAt:time()}
        t.failures??=[]
        t.failures.push(failure)
        Object.assign(t,{status:'blocked',blockKind:'retest',reason,failedAt:failure.failedAt})
      })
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
      ensure(['pending','blocked','awaiting_human_review'].includes(task.status) ||
        (task.status==='in_progress' && mismatch(task,live())),'当前任务无法撤回。')
      return store.write(state.revision, data => {
        delete data.baseline
        delete data.original
        return Object.assign(current(data),{status:'withdrawn',blockKind:null,reason:null,withdrawnAt:time()})
      })
    }
    const editing=action==='feedback' || action==='draft'
    exact(input,editing ? ['revision','captureId','comment',...(action==='draft' || Object.hasOwn(input,'draftId')?['draftId']:[])]
      : ['revision','captureId','taskId'])
    const shot = selected(state,input)
    store.image(shot.id)
    unchanged(shot)
    if (action === 'accept') {
      const t = active(state,input.taskId)
      ensure(t.status === 'awaiting_human_review' && t.resultId === shot.id,'当前版本尚不可验收。')
      original(state,t)
      checkVersion(t.result)
      verifyLabel(t,shot.verifiedText?.text)
      ensure(t.result.source===shot.source && t.result.captureId===shot.id && t.result.sha256===shot.sha256,
        '复测结果与截图不一致。')
      return store.write(state.revision, data => {
        checkVersion(t.result)
        unchanged(shot)
        ensure(!data.drafts?.[shot.id],'存在未提交的反馈草稿，请先核对。')
        return Object.assign(current(data),{status:'accepted',acceptedAt:time()})
      })
    }
    ensure(editing && (!task || ['withdrawn','accepted','awaiting_human_review'].includes(task.status)),
      '当前任务仍在处理中。')
    const comment = input.comment
    ensure(typeof comment === 'string' && (action==='draft'||comment.trim()) && comment.length <= 1600 &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(comment), '修改意见须为 1 至 1600 字。')
    return store.write(state.revision, data => {
      const version=checkVersion(shot)
      unchanged(shot)
      ensure((input.draftId??null)===(data.drafts?.[shot.id]?.id??null),'反馈草稿已变化，请重新载入。')
      if(data.drafts) delete data.drafts[shot.id]
      if(action==='draft'){
        if(!comment.trim()) return {id:null}
        data.drafts??={}
        return data.drafts[shot.id]={...version,id:randomUUID(),captureId:shot.id,build:shot.source,
          page:shot.page,scene:shot.scene,comment,savedAt:time()}
      }
      const prior = current(data)
      if (prior?.status === 'awaiting_human_review') {
        checkVersion(prior,version)
        checkVersion(prior.result,version)
        Object.assign(prior,{status:'changes_requested',reviewedAt:time()})
      }
      const next = {...version,build:shot.source,id:randomUUID(),page:shot.page,scene:shot.scene||'default',captureId:shot.id,sha256:shot.sha256,
        comment:comment.trim(),status:'pending',createdAt:time(),source:'browser'}
      data.tasks.push(next)
      return next
    },action==='draft')
  }
  return {view,submit,image:store.image,claim,checkClaim,suspend,resume,retest}
}

export async function agentAction(cwd, args) {
  const service = review(cwd)
  if (args.length === 1 && args[0] === '--list') {
    const status=service.view()
    delete status.draft
    return status
  }
  if (args.length >= 4 && args[0] === '--claim' && args[2] === '--files')
    return service.claim(args[1],undefined,args.slice(3))
  if (args.length === 2 && args[0] === '--claim') return service.claim(args[1])
  if (args.length === 4 && args[0] === '--claim' && args[2] === '--target') return service.claim(args[1],args[3])
  if (args.length === 2 && args[0] === '--resume') return service.resume(args[1])
  if (args.length === 2 && args[0] === '--check') return service.checkClaim(args[1])
  if (args.length === 2 && args[0] === '--suspend') return service.suspend(args[1])
  if (args.length === 4 && args[0] === '--suspend' && args[2] === '--reason')
    return service.suspend(args[1],args[3])
  if (args.length >= 7 && args[0] === '--retest' && args[2] === '--expect-text' && args[5] === '--changed') {
    return service.retest(args[1],args.slice(6),expectedText(args[3],args[4]))
  }
  if (args.length >= 4 && args[0] === '--retest' && args[2] === '--changed') {
    return service.retest(args[1],args.slice(3))
  }
  throw new Error('使用 --preview --list、--claim 任务编号 或 --retest 任务编号 --changed 已核对的相对文件名。')
}
