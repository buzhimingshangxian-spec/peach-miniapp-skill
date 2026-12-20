import { requirements as fingerprint, withProjectNotes, mismatch } from './version.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { atomic, digest, dirId, ensure, project, privateStore, readFile, validId } from './preview-store.mjs'
import { conflicts } from './design-rules.mjs'
import { decodeImage } from './design-image.mjs'
import { styles, aspects, labels, preferences, refFields, maxRefs, maxImage, maxTotal } from './design-schema.mjs'

const exists = p => fs.lstatSync(p,{throwIfNoEntry:false})
const now = () => new Date().toISOString()
const changed = '设计记录已变化，请重新载入并核对。'
const invalid = '设计资料格式不正确，请检查字段、长度或来源。'
function exact(value,keys) {
  ensure(value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k)),invalid)
}
function text(value,max=600,required=false) {
  ensure(typeof value==='string' && value.length<=max && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value) &&
    (!required || value.trim()), invalid)
  return value.trim()
}
function list(values,options) {
  ensure(Array.isArray(values) && values.length<=options.length &&
    new Set(values).size===values.length && values.every(v=>options.includes(v)),invalid)
  return values
}
function imageName(ref) {
  ensure(validId(ref.id) && ['image/png','image/jpeg'].includes(ref.image?.type))
  return ref.id+(ref.image.type==='image/png'?'.png':'.jpg')
}
function brief(input,prior,uploads,drafting=false) {
  const entry=(value,max)=>{const clean=text(value,max);return drafting?value:clean}
  exact(input,[...Object.keys(preferences),'references','skip'])
  const prefs={styles:list(input.styles,styles),focus:list(input.focus,aspects)}
  for(const key of ['likes','dislikes','avoid','notes']) prefs[key]=entry(input[key])
  ensure(Array.isArray(input.references) && input.references.length<=maxRefs,invalid)
  let total=0
  const seen=new Set()
  const references=input.references.map(item=>{
    exact(item,[...Object.keys(refFields),'id','file'])
    const ref={name:entry(item.name,120),url:entry(item.url,1000),likes:entry(item.likes),dislikes:entry(item.dislikes)}
    if(drafting && URL.canParse(ref.url)){
      const parsed=new URL(ref.url)
      ensure(!parsed.username && !parsed.password,'网址请勿包含账号密码。')
    }
    if(ref.url && !drafting){
      const url=URL.canParse(ref.url) && new URL(ref.url)
      ensure(/^https?:\/\/[^\s\\]+$/i.test(ref.url) && url && !url.username && !url.password,
        '仅记录不含账号密码的 http 或 https 网址。')
    }
    if(item.id!==null){
      const original=prior?.references.find(r=>r.id===item.id)
      ensure(original && validId(item.id) && !seen.has(item.id) && item.file===null,invalid)
      Object.assign(ref,{id:item.id,image:original.image})
    } else {
      ref.id=randomUUID()
      ref.image=null
      if(item.file!==null){
        const {bytes,meta}=decodeImage(item.file)
        ref.image=meta
        uploads.push([imageName(ref),bytes])
      }
    }
    seen.add(ref.id)
    total+=ref.image?.size||0
    ensure(total<=maxTotal,'图片合计不能超过 12 MiB。')
    ensure(drafting || ref.name || ref.url || ref.image,'请填写参考名称、网址，或移除空白参考。')
    return ref
  })
  if(drafting) return {id:randomUUID(),savedAt:now(),values:prefs,references}
  const filled=Object.keys(prefs).filter(k=>prefs[k].length)
  ensure(typeof input.skip==='boolean' && input.skip===!(filled.length||references.length),
    '没有资料时请选「跳过参考」，已有内容请用「保存偏好」。')
  return {source:'user',savedAt:now(),skip:input.skip,references,
    confirmed:Object.fromEntries(filled.map(k=>[k,prefs[k]])),
    unknown:Object.keys(prefs).filter(k=>!filled.includes(k))}
}
function sources(input) {
  return input.references.flatMap(r=>['image','url'].filter(k=>r[k]).map(kind=>({ref:r.id,kind})))
}
function validateProposal(data,p,requirements,attach) {
  ensure(p?.requirements,'提案缺少需求版本，请使用当前工程的 --design --template 重新生成。')
  exact(p,['workspace','revision','requirements','summary','observations','unknown','directions','impact'])
  ensure(data.input && p.workspace===data.workspace && p.revision===data.revision,changed)
  ensure(p.requirements===requirements,'项目需求已变化，请重新读取需求和方案模板。')
  const evidence=sources(data.input)
  ensure(Array.isArray(p.observations) && p.observations.length===evidence.length,invalid)
  const observations=p.observations.map((obs,i)=>{
    exact(obs,['ref','kind','status','detail'])
    ensure(obs.ref===evidence[i].ref && obs.kind===evidence[i].kind &&
      ['read','unavailable'].includes(obs.status),'逐项记录已读特征或无法读取的原因。')
    return {...obs,detail:text(obs.detail,1500,true)}
  })
  const min=data.input.references.length?1:2
  ensure(Array.isArray(p.directions) && p.directions.length>=min && p.directions.length<=3,
    '请根据业务给出完整方案，无参考时须有 2–3 个不同方向。')
  const directions=p.directions.map(d=>{
    exact(d,['name','reason','spec',...(Object.hasOwn(d,'captureId')?['captureId']:[])])
    exact(d.spec,Object.keys(labels))
    const spec=Object.fromEntries(Object.keys(labels).map(k=>[k,text(d.spec[k],600,k!=='avoid')]))
    return {name:text(d.name,80,true),reason:text(d.reason,600,true),spec,
      ...(d.captureId!=null?{preview:attach(d.captureId)}:{})}
  })
  for(const fn of [d=>d.name,d=>JSON.stringify(d.spec)])
    ensure(new Set(directions.map(fn)).size===directions.length,'设计方向必须有区别。')
  ensure(Array.isArray(p.unknown) && p.unknown.length<=20,invalid)
  const impact=text(p.impact,1000)
  ensure(!data.approved || impact,'更新基线前必须说明变动、影响页面和组件。')
  return {id:randomUUID(),workspace:data.workspace,requirements,status:'proposed',source:'agent',createdAt:now(),observations,
    summary:text(p.summary,1500,true),unknown:p.unknown.map(s=>text(s,400,true)),directions,impact}
}

// Root identity is stable from intake through creation of project.config.json.
// Always use a private sibling so the future package root cannot include photos.
export function designStore(cwd) {
  const root=fs.realpathSync(cwd), identity=dirId(root)
  ensure(root!==path.parse(root).root)
  const workspace=digest(root+'\0'+identity)
  const dir=path.join(path.dirname(root),'.'+path.basename(root)+'.peach-design')
  const index=path.join(dir,'design.json')
  const lock=path.join(dir,'.saving')
  const config=path.join(root,'project.config.json')
  const intake=path.join(root,'.peach-miniapp','state.json')
  const target=exists(config)?project(root):null
  let known
  function check() {
    ensure(dirId(root)===identity && !!exists(config)===!!target,changed)
    if(target) target.check()
    else {
      ensure(exists(path.dirname(intake)),'请先完成项目初始化，或从已选定的小程序工程启动。')
      dirId(path.dirname(intake))
      const state=JSON.parse(readFile(intake,65536))
      ensure(state.schema_version===1 && state.intake?.workspace===workspace &&
        state.intake.source==='peach-workbench','无法核对当前工程的初始化记录。')
    }
  }
  // Stable across timestamp, budget and stage updates, including creation of the app after intake.
  function requirements(){
    check()
    if(exists(path.dirname(intake))) dirId(path.dirname(intake))
    const state=exists(intake)?JSON.parse(readFile(intake,65536)):null
    ensure(!state?.intake || state.intake.workspace===workspace,'项目档案与工作区不一致。')
    const base=state?fingerprint(workspace,state):digest(JSON.stringify([workspace,target?.key,'no-intake']))
    const notes=path.join(path.dirname(intake),'project.md')
    const text=exists(notes)?readFile(notes).toString('utf8'):''
    return withProjectNotes(base,text,state?.confirmed_baselines?.requirements)
  }
  function context(data=state(),version=requirements(),b=baseline(data)){
    const approved=b?.requirements===version ? b : null
    const design=approved ? {version:approved.version,sha256:approved.sha256} : null
    return {workspace,project:target?.key||null,requirements:version,design}
  }
  function attach(id){
    ensure(target && validId(id),'只能引用本工程的真实预览编号。')
    const store=privateStore(target)
    const shot=store.state().captures.find(item=>item.id===id)
    const live=context()
    ensure(shot && !mismatch(shot,live) && shot.source===target.source().hash && shot.provider==='wechatide/simulator_screenshot',
      '方案截图已过期或不属于当前工程，请重新取图。')
    store.image(id)
    return {...live,id,sha256:shot.sha256,source:shot.source,page:shot.page,scene:shot.scene||'default',time:shot.time}
  }
  function inspect(create=false) {
    check()
    if(!exists(dir)){
      ensure(!known,changed)
      if(!create) return false
      fs.mkdirSync(dir,{mode:0o700})
      atomic(dir,'.gitignore','*\n')
    }
    const id=dirId(dir)
    known??=id
    ensure(known===id && readFile(path.join(dir,'.gitignore'),8).toString()==='*\n')
    if(!exists(index)) ensure(fs.readdirSync(dir).every(n=>['.gitignore','.saving'].includes(n)),changed)
    return true
  }
  function state() {
    if(!inspect() || !exists(index)) return {schemaVersion:1,workspace,revision:0,input:null,proposal:null,approved:null}
    const data=JSON.parse(readFile(index))
    ensure(data.schemaVersion===1 && data.workspace===workspace && Number.isSafeInteger(data.revision) &&
      (data.revision>0 || data.revision===0 && !data.input) && (!data.project || data.project===target?.key),changed)
    return data
  }
  function baseline(data=state()) {
    if(!data.approved) return null
    const {id,version,sha256}=data.approved
    ensure(validId(id) && Number.isSafeInteger(version) && version>0)
    const file=path.join(dir,'baseline-v'+version+'-'+id+'.json')
    const raw=readFile(file)
    ensure(digest(raw)===sha256,'设计基线内容已变化，请先核对。')
    const record=JSON.parse(raw)
    ensure(record.workspace===workspace && record.version===version && record.status==='confirmed' && record.id===id)
    return {...record,file,sha256}
  }
  function view() {
    const data=state(), p=data.proposal, b=baseline(data), version=requirements()
    const stale=!!p && (p.workspace!==workspace || p.requirements!==version)
    const baselineStale=!!b && b.requirements!==version
    const live=context(data,version,b)
    const inputStale=!!data.input && !data.input.skip && data.input.requirements!==version
    const draftStale=!!data.draft && data.draft.requirements!==version
    if(draftStale) delete data.draft
    const source=p?.directions.some(d=>d.preview) && target ? target.source().hash : null
    const checks=p?.directions.map(d=>{
      const problems=conflicts(data.input,d)
      if(d.preview && mismatch(d.preview,live)) problems.push('截图已过期。'+mismatch(d.preview,live))
      if(d.preview && d.preview.source!==source) problems.push('截图对应的源码已变化，请重新取图并更新方案。')
      return problems
    })||[]
    return {root,index,...data,requirements:version,inputStale,draftStale,stale,checks,baselineStale,baseline:b}
  }
  function preview(id){
    ensure(target && validId(id) && state().proposal?.directions.some(d=>d.preview?.id===id))
    return privateStore(target).image(id)
  }
  function image(id) {
    ensure(validId(id))
    const data=state()
    const ref=[...(data.input?.references||[]),...(data.draft?.references||[])].find(r=>r.id===id)
    ensure(ref?.image,'当前项目没有该参考图。')
    const file=path.join(dir,imageName(ref))
    const bytes=readFile(file,maxImage)
    ensure(digest(bytes)===ref.image.sha256,'参考图片已变化，请核对后重新提交。')
    return {bytes,type:ref.image.type,file}
  }
  function verifyImages(input) {
    for(const r of input.references) if(r.image) image(r.id)
  }
  function write(revision,change,drafting=false) {
    ensure(state().revision===revision,changed)
    inspect(true)
    const fd=fs.openSync(lock,'wx',0o600)
    const uploads=[]
    let committed=false
    const created=[]
    try {
      const data=state()
      ensure(data.revision===revision,changed)
      const old=baseline(data)
      const before=requirements()
      const prior=data.proposal
      if(data.draft && data.draft.requirements!==before){
        uploads.push(['draft-'+randomUUID()+'.json',JSON.stringify(data.draft)])
        delete data.draft
      }
      const pending=data.draft?.references||[]
      change(data,uploads,old)
      if(prior && prior.id!==data.proposal?.id)
        uploads.push(['proposal-'+randomUUID()+'.json',JSON.stringify(prior)])
      if(!drafting) data.revision++
      data.project=target?.key || null
      const raw=JSON.stringify(data,null,2)+'\n'
      ensure(Buffer.byteLength(raw)<=2_000_000,invalid)
      inspect()
      for(const [name,bytes] of uploads){
        ensure(dirId(dir)===known)
        atomic(dir,name,bytes)
        created.push(name)
      }
      check()
      ensure(dirId(dir)===known)
      ensure(before===requirements(),'项目需求已变化，请刷新后再试。')
      atomic(dir,'design.json',raw,!!exists(index))
      committed=true
      // Only unreferenced draft-only images can be removed. Baseline images are immutable.
      for(const ref of pending){
        if(!ref.temporary || !ref.image || [data.draft,data.input].some(x=>x?.references.some(r=>r.id===ref.id))) continue
        const file=path.join(dir,imageName(ref))
        if(dirId(dir)===known && exists(file)?.isFile()) fs.unlinkSync(file)
      }
    } finally {
      fs.closeSync(fd)
      if(dirId(dir)===known){
        if(!committed) for(const name of created) fs.unlinkSync(path.join(dir,name))
        fs.unlinkSync(lock)
      }
    }
    return view()
  }
  function submit(action,payload) {
    if(['save','draft','discard'].includes(action)){
      const drafting=action!=='save'
      exact(payload,['workspace','revision',...(action==='discard'?[]:['input']),
        ...(Object.hasOwn(payload,'requirements')?['requirements']:[]),
        ...(drafting||Object.hasOwn(payload,'draftId')?['draftId']:[])])
      ensure(payload.workspace===workspace,changed)
      return write(payload.revision,(data,uploads)=>{
        const version=requirements()
        ensure(!Object.hasOwn(payload,'requirements') || payload.requirements===version,'项目需求已变化，请重新载入。')
        ensure((payload.draftId??null)===(data.draft?.id??null),'草稿已变化，请先重新载入，避免覆盖其他窗口的修改。')
        if(action==='discard'){delete data.draft;return}
        const saved=data.input?.requirements===version ? data.input.references : []
        const prior={references:[...saved,...(data.draft?.references||[])]}
        const input=brief(payload.input,prior,uploads,drafting)
        for(const ref of input.references){
          if(ref.image && !uploads.some(([name])=>name===imageName(ref))) image(ref.id)
          if(drafting && !saved.some(s=>s.id===ref.id)) ref.temporary=true
        }
        Object.assign(input,{workspace,requirements:version})
        if(drafting){data.draft=input;return}
        delete data.draft
        data.input=input
        data.proposal=null
      },drafting)
    }
    ensure(action==='confirm')
    exact(payload,['workspace','revision','proposalId','choice','confirm','replace'])
    ensure(payload.workspace===workspace && payload.confirm===true,'请明确确认所选方案。')
    return write(payload.revision,(data,uploads,old)=>{
      const p=data.proposal
      ensure(p && p.id===payload.proposalId && p.status==='proposed' &&
        Number.isInteger(payload.choice) && p.directions[payload.choice],changed)
      ensure(!data.draft,'有未提交的偏好草稿，请先保存或放弃草稿。')
      ensure(p.workspace===workspace && p.requirements===requirements(),'方案已过期，请按当前项目需求重新生成。')
      const chosen=p.directions[payload.choice]
      const problems=conflicts(data.input,chosen)
      ensure(!problems.length,'方案与禁止项冲突。'+problems.join(' '))
      if(chosen.preview) ensure(attach(chosen.preview.id).sha256===chosen.preview.sha256,'预览已变化。')
      ensure(payload.replace===!!old && (!old || p.impact),'须确认影响范围后才能替换现有基线。')
      verifyImages(data.input)
      const version=(old?.version||0)+1, id=randomUUID()
      const record={schemaVersion:1,workspace,id,version,status:'confirmed',source:'user',
        requirements:p.requirements,preview:chosen.preview||null,
        confirmedAt:now(),previous:data.approved,proposalId:p.id,preferences:data.input,
        analysis:{source:'agent',summary:p.summary,observations:p.observations,unknown:p.unknown},
        name:chosen.name,reason:chosen.reason,spec:chosen.spec,impact:p.impact}
      const raw=JSON.stringify(record,null,2)+'\n'
      uploads.push(['baseline-v'+version+'-'+id+'.json',raw])
      data.approved={version,id,sha256:digest(raw)}
      data.proposal=null
    })
  }
  function template() {
    const {input,revision}=state()
    ensure(input,'请先保存偏好或跳过参考。')
    ensure(input.skip || input.requirements===requirements(),'需求已变化，请重新核对并保存视觉偏好或跳过。')
    const spec=Object.fromEntries(Object.keys(labels).map(k=>[k,'']))
    return {workspace,revision,requirements:requirements(),summary:'',observations:sources(input).map(s=>({...s,status:'',detail:''})),
      unknown:[],directions:Array.from({length:input.references.length?1:2},()=>({name:'',reason:'',spec:{...spec}})),impact:''}
  }
  function propose(input) {
    return write(input?.revision,data=>{
      ensure(data.input,'请先提交参考。')
      ensure(data.input.skip || data.input.requirements===requirements(),'需求已变化，请重新核对并保存视觉偏好或跳过。')
      verifyImages(data.input)
      data.proposal=validateProposal(data,input,requirements(),attach)
    })
  }
  function handoff() {
    const data=view()
    if(data.inputStale){
      data.historicalInput=data.input
      data.reusableStyles=data.input.confirmed.styles||[]
      data.input=null
    }
    if(data.stale){data.historicalProposal=data.proposal;data.proposal=null}
    if(data.baselineStale){data.historicalBaseline=data.baseline;data.baseline=null}
    data.hasDraft=!!data.draft
    delete data.draft
    for(const ref of data.input?.references||[]) if(ref.image) ref.image.file=image(ref.id).file
    return data
  }
  function activeBaseline(){
    const b=baseline()
    return b?.requirements===requirements() ? b : null
  }
  return {view,submit,image,preview,handoff,template,propose,baseline:activeBaseline,context}
}

// Preview without a design record remains fully backwards compatible.
export function currentDesign(root) {
  const dir=path.join(path.dirname(root),'.'+path.basename(root)+'.peach-design')
  return exists(dir)?designStore(root).baseline():null
}

export async function designAction(cwd,args) {
  ensure(args.length===1,'使用 --design --read、--template 或 --propose。')
  const store=designStore(cwd)
  if(args[0]==='--read') return store.handoff()
  if(args[0]==='--template') return store.template()
  ensure(args[0]==='--propose','请使用 --design --read、--template 或 --propose。')
  let raw=''
  process.stdin.setEncoding('utf8')
  for await(const chunk of process.stdin){
    raw+=chunk
    ensure(Buffer.byteLength(raw)<=128*1024,invalid)
  }
  const {proposal,revision}=store.propose(JSON.parse(raw))
  return {revision,id:proposal.id,status:proposal.status}
}
