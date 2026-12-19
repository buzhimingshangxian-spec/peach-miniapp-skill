import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

export const digest = bytes => createHash('sha256').update(bytes).digest('hex')
export const ensure = (ok, note = '预览目录、工程或记录不安全，已停止操作。') => {
  if (!ok) throw new Error(note)
}
const ls = p => fs.lstatSync(p, {throwIfNoEntry:false})
export const dirId = p => {
  const stat = ls(p)
  ensure(stat?.isDirectory() && fs.realpathSync(p) === p)
  return stat.dev + ':' + stat.ino
}
export function readFile(file, max = 2_000_000) {
  const st = ls(file)
  ensure(st?.isFile() && st.nlink === 1 && st.size <= max)
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
  try {
    const opened = fs.fstatSync(fd)
    ensure(opened.dev === st.dev && opened.ino === st.ino && opened.size <= max)
    return fs.readFileSync(fd)
  } finally { fs.closeSync(fd) }
}
const json = file => JSON.parse(readFile(file).toString('utf8').replace(/^\uFEFF/,''))
const route = s => typeof s === 'string' && s.length <= 240 && s.split('/').every(x => /^[\p{L}\d_][\p{L}\d_.-]*$/u.test(x))
const excluded = new Set(['.git','.agents','.peach-miniapp','.DS_Store','node_modules'])
export const validId = id => typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)

export function project(cwd) {
  const root = fs.realpathSync(cwd)
  const identity = dirId(root)
  const config = path.join(root,'project.config.json')
  ensure(root !== path.parse(root).root && ls(config), '当前目录没有小程序工程，请从选定测试工程的根目录启动。')
  const setup = json(config)
  const sub = setup.miniprogramRoot || './'
  ensure(typeof sub === 'string' && !path.isAbsolute(sub) && !sub.split(/[\\/]/).includes('..'))
  const app = path.resolve(root,sub)
  ensure(app === root || (app.startsWith(root+path.sep) &&
    !excluded.has(path.relative(root,app).split(path.sep)[0])))
  const appId = dirId(app)
  ensure(!setup.compileType || setup.compileType === 'miniprogram', '仅支持原生微信小程序。')
  const privateConfig = path.join(root,'project.private.config.json')
  const configId = () => {
    const common = json(config)
    const local = ls(privateConfig) ? json(privateConfig) : {}
    ensure(!local.miniprogramRoot || local.miniprogramRoot === common.miniprogramRoot)
    ensure(!local.appid || local.appid === common.appid, '本地设置覆盖了测试号，请先核实工程。')
    return digest(JSON.stringify([common.appid, common.miniprogramRoot, common.compileType]))
  }
  const id = configId()
  const key = digest([root,identity,appId,id].join('\0'))
  function check() {
    ensure(dirId(root) === identity && dirId(app) === appId && configId() === id,
      '工程或测试号已切换，请重新核对并启动。')
  }
  function pages() {
    check()
    const cfg = json(path.join(app,'app.json'))
    ensure(Array.isArray(cfg.pages) && cfg.pages.length, '未找到已注册的页面。')
    const all = [...cfg.pages]
    for (const pkg of cfg.subPackages || cfg.subpackages || []) {
      for (const p of pkg.pages) all.push(pkg.root.replace(/\/$/,'') + '/' + p)
    }
    ensure(all.length <= 1000 && all.every(route), '页面路径不受支持。')
    return [...new Set(all)]
  }
  function source() {
    check()
    const rows = []
    let total = 0
    const walk = dir => {
      for (const name of fs.readdirSync(dir).sort()) {
        if (excluded.has(name) || (dir === root && name === 'project.private.config.json')) continue
        const entry = path.join(dir,name)
        const stat = ls(entry)
        ensure(!stat.isSymbolicLink(), '工程存在符号链接，请先核对后再预览。')
        if (stat.isDirectory()) { walk(entry); continue }
        total += stat.size
        ensure(rows.length < 10000 && total <= 128_000_000, '当前工程超出本地预览的大小限制。')
        rows.push([path.relative(root,entry),digest(readFile(entry,32_000_000))])
      }
    }
    walk(root)
    const files = Object.fromEntries(rows)
    return { hash:digest(JSON.stringify(files)), files }
  }
  // With ./ as the package root, keep private data outside the mini program.
  const dir = app === root ? path.join(path.dirname(root),'.'+path.basename(root)+'.peach-preview')
    : path.join(root,'.peach-miniapp','preview')
  return {root,app,dir,key,check,pages,source,name:path.basename(root)}
}

export function atomic(dir, filename, bytes, replace = false) {
  const identity = dirId(dir)
  const temp = path.join(dir,'.write-'+randomUUID())
  const dest = path.join(dir,filename)
  const fd = fs.openSync(temp,'wx',0o600)
  try {
    try { fs.writeFileSync(fd,bytes); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    ensure(dirId(dir) === identity)
    if (replace) {
      ensure(ls(dest)?.isFile() && ls(dest).nlink === 1)
      fs.renameSync(temp,dest)
    } else fs.linkSync(temp,dest)
  } finally {
    if (dirId(dir) === identity && ls(temp)) fs.unlinkSync(temp)
  }
}

export function privateStore(target) {
  const {dir,key,root} = target
  const index = path.join(dir,'review.json')
  const lock = path.join(dir,'.saving')
  const ignore = path.join(dir,'.gitignore')
  const parent = path.dirname(dir)
  let known
  function inspect(create = false) {
    target.check()
    if (!ls(parent)) {
      if (!create) return false
      ensure(parent === path.join(root,'.peach-miniapp'))
      fs.mkdirSync(parent,{mode:0o700})
    }
    dirId(parent)
    if (!ls(dir)) {
      ensure(!known)
      if (!create) return false
      fs.mkdirSync(dir,{mode:0o700})
      atomic(dir,'.gitignore','*\n')
    }
    const id = dirId(dir)
    known ??= id
    ensure(id === known && readFile(ignore,32).toString() === '*\n')
    // The very first PNG is committed just before the index. Orphans from
    // interrupted commits are never served, only indexed IDs are readable.
    if (!ls(index)) ensure(fs.readdirSync(dir).every(n => n === '.gitignore' || n === '.saving' ||
      (n.endsWith('.png') && validId(n.slice(0,-4)) && ls(path.join(dir,n))?.isFile())))
    return true
  }
  function state() {
    if (!inspect() || !ls(index)) return {schemaVersion:1,project:key,revision:0,captures:[],tasks:[]}
    const data = json(index)
    ensure(data.schemaVersion === 1 && data.project === key && Number.isSafeInteger(data.revision) &&
      Array.isArray(data.captures) && Array.isArray(data.tasks) &&
      data.captures.every(c=>validId(c.id)) && data.tasks.every(t=>validId(t.id)))
    return data
  }
  function write(revision, change, drafting=false) {
    inspect(true)
    const fd = fs.openSync(lock,'wx',0o600)
    try {
      const data = state()
      ensure(data.revision === revision,'记录已变化，请刷新后重新核对。')
      const result = change(data)
      if(!drafting) data.revision++
      const text = JSON.stringify(data,null,2) + '\n'
      ensure(Buffer.byteLength(text) <= 2_000_000,'记录已达容量限制，请先归档。')
      inspect()
      atomic(dir,'review.json',text,ls(index) !== undefined)
      return result
    } finally {
      fs.closeSync(fd)
      if (dirId(dir) === known) fs.unlinkSync(lock)
    }
  }
  function image(id) {
    ensure(validId(id))
    const record = state().captures.find(c=>c.id===id)
    ensure(record,'当前项目没有这张截图。')
    const bytes = readFile(path.join(dir,id+'.png'),16_000_000)
    ensure(digest(bytes) === record.sha256,'截图内容已变化，请重新获取。')
    return bytes
  }
  function saveImage(id, bytes) {
    ensure(validId(id) && inspect())
    atomic(dir,id+'.png',bytes)
  }
  return {state,write,index,saveImage,image}
}
