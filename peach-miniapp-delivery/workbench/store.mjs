import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { atomic, readFile, validId } from './preview-store.mjs'
import { requirements } from './version.mjs'
import { fields, validate } from './schema.mjs'

const template = JSON.parse(fs.readFileSync(new URL('../assets/project-state.json', import.meta.url), 'utf8'))
const hash = data => createHash('sha256').update(data).digest('hex')
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false })
const empty = () => ({ value: null, status: 'unknown', source: null })
const blocked = '检测到已有工程或非本工作台创建的档案。为保护现有内容，请使用已有项目续作流程。'
const conflict = '项目档案已变化，请重新打开页面核对后再编辑。'
const check = (condition, message = blocked) => { if (!condition) throw new Error(message) }
const safeDirectory = p => {
  const info = stat(p)
  check(info?.isDirectory() && !info.isSymbolicLink())
  return info.dev + ':' + info.ino
}

export function projectStore(cwd, idea = '') {
  const root = fs.realpathSync(cwd)
  const identity = safeDirectory(root)
  const workspace = hash(root + '\0' + identity)
  const dir = path.join(root, '.peach-miniapp')
  const file = path.join(dir, 'state.json')
  const draftFile=path.join(dir,'intake-draft.json')
  const ignore = path.join(dir, '.gitignore')
  const allowed = new Set(['.agents', '.git', '.gitignore', '.DS_Store', '.peach-miniapp'])
  check(root !== path.parse(root).root && fs.realpathSync(root) === root)
  check(typeof idea === 'string' && idea.length <= 500, '建议简介最多 500 字')
  const suggestion = idea.trim() ? { value: idea.trim(), status: 'proposed', source: 'agent' } : empty()

  function inspect() {
    check(safeDirectory(root) === identity && fs.realpathSync(root) === root)
    check(fs.readdirSync(root).every(name => allowed.has(name)))
    if (!stat(dir)) return null
    const id = safeDirectory(dir)
    check(fs.readdirSync(dir).every(name => ['state.json', 'intake-draft.json', '.gitignore', '.saving'].includes(name)))
    if (stat(ignore)) check(stat(ignore).isFile() && stat(ignore).nlink === 1 && stat(ignore).size === 2 &&
      fs.readFileSync(ignore, 'utf8') === '*\n')
    return id
  }

  function read() {
    const id = inspect()
    const entry = stat(file)
    if (!entry) return { revision: null, values: {}, proposal: suggestion, id }
    check(entry.isFile() && entry.nlink === 1 && entry.size < 65536)
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
    let raw
    try {
      check(fs.fstatSync(fd).ino === entry.ino && safeDirectory(dir) === id)
      raw = fs.readFileSync(fd, 'utf8')
    } finally { fs.closeSync(fd) }
    let state
    try { state = JSON.parse(raw) } catch { throw new Error(blocked) }
    const form = state?.intake
    check(state?.schema_version === 1 && state.skill_version === template.skill_version &&
      form?.source === 'peach-workbench' && form.form_version === 1 && form.workspace === workspace &&
      state.current_task === 'intake' && state.stages?.intake === 'NOT_RUN' &&
      Object.values(state.stages).every(s => s === 'NOT_RUN') &&
      Object.keys(state.confirmed_baselines).length === 0 &&
      Object.keys(form).every(k => ['source', 'form_version', 'workspace', 'fields', 'proposal', 'generation'].includes(k)))
    check(!Object.hasOwn(form,'generation') || validId(form.generation))
    const values = {}
    check(Object.keys(form.fields).length === Object.keys(fields).length)
    for (const key of Object.keys(fields)) {
      const cell = form.fields[key]
      check(cell && ((cell.status === 'confirmed' && cell.source === 'user' && typeof cell.value === 'string' && cell.value.trim()) ||
        (cell.status === 'unknown' && cell.value === null && cell.source === null)))
      values[key] = cell.value ?? ''
    }
    check(state.project_name === values.project_name && state.project_kind === values.project_kind)
    const proposal = form.proposal
    check(proposal && ((proposal.status === 'proposed' && proposal.source === 'agent' &&
      typeof proposal.value === 'string' && proposal.value.length <= 500) ||
      (proposal.status === 'unknown' && proposal.value === null && proposal.source === null)))
    return { revision: hash(raw), values: validate(values), proposal, state, id }
  }

  function partial(values) {
    check(values && typeof values==='object' && !Array.isArray(values))
    for(const [name,value] of Object.entries(values)){
      check(Object.hasOwn(fields,name) && typeof value==='string' &&
        !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value),'请检查草稿内容。')
      const rule=fields[name][1]
      check(Array.isArray(rule) ? !value || rule.includes(value) : value.length<=rule,'请检查草稿选项和长度。')
    }
    return values
  }

  function draftFor(revision) {
    if(!stat(draftFile)) return null
    const draft=JSON.parse(readFile(draftFile,32768))
    check(draft.workspace===workspace && validId(draft.id) && draft.schemaVersion===1)
    if(draft.revision!==revision) return null
    partial(draft.values)
    return draft
  }

  function view() {
    const { values, revision, proposal } = read()
    return { values, revision, proposal, workspace, draft:draftFor(revision) }
  }

  function draft(payload) {
    check(payload?.workspace===workspace && Object.keys(payload).every(k=>
      ['workspace','revision','draftId','values'].includes(k)),conflict)
    const values=partial(payload.values)
    const current=read()
    check(current.revision===payload.revision,conflict)
    if(!current.id) fs.mkdirSync(dir,{mode:0o700})
    const id=inspect(), lock=path.join(dir,'.saving')
    check(id && (!current.id || current.id===id),conflict)
    const fd=fs.openSync(lock,'wx',0o600)
    try {
      check(safeDirectory(dir)===id && read().revision===payload.revision &&
        (draftFor(payload.revision)?.id??null)===payload.draftId,conflict)
      if(!stat(ignore)) atomic(dir,'.gitignore','*\n')
      const data={schemaVersion:1,workspace,revision:payload.revision,id:randomUUID(),
        savedAt:new Date().toISOString(),values}
      const body=JSON.stringify(data)
      check(Buffer.byteLength(body)<=32768)
      atomic(dir,'intake-draft.json',body,!!stat(draftFile))
      return {id:data.id}
    } finally {
      fs.closeSync(fd)
      if(safeDirectory(dir)===id) fs.unlinkSync(lock)
    }
  }

  function save(payload) {
    check(payload && payload.confirm === true && Object.hasOwn(payload, 'revision') &&
      Object.keys(payload).every(k => ['confirm', 'revision', 'values', 'draftId', 'workspace'].includes(k)), '请核对并明确确认项目资料')
    const values = validate(payload.values)
    const current = read()
    check(current.revision === payload.revision, conflict)
    check(!Object.hasOwn(payload,'workspace') || payload.workspace===workspace,conflict)
    const state = structuredClone(current.state ?? template)
    const cells = Object.fromEntries(Object.entries(values).map(([key, value]) =>
      [key, value ? { value, status: 'confirmed', source: 'user' } : empty()]))
    Object.assign(state, {
      project_name: values.project_name, project_kind: values.project_kind, updated_at: new Date().toISOString(),
      intake: { source: 'peach-workbench', form_version: 1, workspace, fields: cells, proposal: current.proposal },
      next_action: '由宿主读取已确认的项目资料，继续立项规划。'
    })
    if(current.state){
      const previous=current.state.intake.generation
      if(previous) state.intake.generation=previous
      if(requirements(workspace,current.state)!==requirements(workspace,state)) state.intake.generation=randomUUID()
    }
    if (!current.id) fs.mkdirSync(dir, { mode: 0o700 })
    const id = inspect()
    check(id && (!current.id || current.id === id), conflict)
    const lock = path.join(dir, '.saving')
    const tmp = path.join(dir, '.state-' + randomUUID())
    const lockFd = fs.openSync(lock, 'wx', 0o600)
    let written = false
    try {
      check(safeDirectory(dir) === id && read().revision === payload.revision, conflict)
      const draft=draftFor(payload.revision)
      check((draft?.id??null)===(payload.draftId??null),conflict)
      if (!stat(ignore)) fs.writeFileSync(ignore, '*\n', { flag: 'wx', mode: 0o600 })
      const text = JSON.stringify(state, null, 2) + '\n'
      check(Buffer.byteLength(text) < 65536, '档案超出大小限制')
      const fd = fs.openSync(tmp, 'wx', 0o600)
      written = true
      try { fs.writeFileSync(fd, text); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
      check(safeDirectory(root) === identity && safeDirectory(dir) === id, conflict)
      if (current.revision === null) {
        fs.linkSync(tmp, file) // Exclusive first creation, never replace an existing file.
      } else {
        const now = stat(file)
        check(now?.isFile() && now.nlink === 1 && now.size < 65536 && hash(fs.readFileSync(file)) === current.revision, conflict)
        fs.renameSync(tmp, file)
        written = false
      }
      if(draft && safeDirectory(dir)===id) fs.unlinkSync(draftFile)
      return { file, revision: hash(text) }
    } finally {
      fs.closeSync(lockFd)
      if (stat(dir)?.isDirectory() && safeDirectory(dir) === id) {
        if (written) fs.unlinkSync(tmp)
        fs.unlinkSync(lock)
      }
    }
  }

  function handoff() {
    const { state, proposal } = read()
    check(state, '尚未生成项目档案')
    const confirmed = {}, unknown = []
    for (const [key, cell] of Object.entries(state.intake.fields)) {
      if (cell.status === 'confirmed') confirmed[key] = cell.value
      else unknown.push(key)
    }
    return { file, confirmed, proposed: proposal.status === 'proposed' && proposal.value !== confirmed.summary ? [proposal.value] : [], unknown,
      next_action: state.next_action }
  }
  return { view, draft, save, handoff }
}
