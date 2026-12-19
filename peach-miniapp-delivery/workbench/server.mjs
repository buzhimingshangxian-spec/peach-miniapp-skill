import http from 'node:http'
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { projectStore } from './store.mjs'
import { dirId, ensure } from './preview-store.mjs'
import { designStore, designAction } from './design.mjs'
import { maxTotal } from './design-schema.mjs'
import { review, agentAction } from './preview.mjs'

const local = '127.0.0.1'
const previewFiles = new Map([
  ['/', ['preview.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/preview.css', ['preview.css', 'text/css']],
  ['/preview-ui.mjs', ['preview-ui.mjs', 'text/javascript']]
])
const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/app.mjs', ['app.mjs', 'text/javascript']],
  ['/schema.mjs', ['schema.mjs', 'text/javascript']]
])
const designFiles = new Map([
  ['/design', ['design.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/design.css', ['design.css', 'text/css']],
  ['/design-visual.mjs', ['design-visual.mjs', 'text/javascript']],
  ['/design-ui.mjs', ['design-ui.mjs', 'text/javascript']],
  ['/design-schema.mjs', ['design-schema.mjs', 'text/javascript']]
])
function message(error) {
  if (error.syscall === 'listen') return '本机端口不可用或无监听权限，请改用聊天方式继续。'
  if (error.code || error instanceof TypeError || error instanceof SyntaxError)
    return '无法安全读写项目档案，请检查目录、输入格式和文件占用情况。'
  return error.message
}

async function body(req, limit=32768) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new Error('提交内容过长')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export async function start({ cwd = process.cwd(), idea = '', once = false, saved = () => {},
    preview = false, design = false, adapter } = {}) {
  let studio
  const root=fs.realpathSync(cwd), initial=dirId(root)
  const designs = () => {
    ensure(fs.realpathSync(cwd)===root && dirId(root)===initial,'工程目录已变化，请重新启动。')
    return studio ??= designStore(root)
  }
  const store = design ? designs() : preview ? review(cwd,adapter) : projectStore(cwd, idea)
  const assets = new Map(designFiles)
  assets.set('/autosave.mjs',['autosave.mjs','text/javascript'])
  if (preview) assets.set('/design?from=preview', assets.get('/design'))
  if (design) assets.set('/', assets.get('/design'))
  else for (const [url,file] of preview ? previewFiles : files) assets.set(url,file)
  store.view()
  const key = randomBytes(24).toString('hex')
  let origin, closing = false
  const server = http.createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    const send = (code, value, type = 'application/json') => {
      res.writeHead(code, {
        'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff'
      })
      res.end(type === 'application/json' ? JSON.stringify(value) : value)
    }
    try {
      if (closing || 'http://' + req.headers.host !== origin ||
          (req.headers.origin && req.headers.origin !== origin)) return send(403, { error: '仅限本机工作台' })
      if (req.method === 'GET' && assets.has(req.url)) {
        const [name, type] = assets.get(req.url)
        return send(200, fs.readFileSync(new URL(name, import.meta.url)), type)
      }
      const designRoute = req.url.match(/^\/api\/design(?:\/(save|confirm|draft|discard)|\/(image|preview)\/([0-9a-f-]{36}))?$/)
      const route = preview && req.url.match(/^\/api\/preview(?:\/(capture|feedback|draft|accept|withdraw)|\/image\/([0-9a-f-]{36}))?$/)
      if (!designRoute && (design || (preview ? !route : !['/api/intake','/api/intake/draft'].includes(req.url)))) return send(404, { error: '未找到此页面' })
      if (req.headers.authorization !== 'Bearer ' + key) return send(403, { error: '请使用终端显示的本次完整地址' })
      if (designRoute) {
        if (req.method === 'GET' && designRoute[2]) {
          if(designRoute[2]==='preview') return send(200,designs().preview(designRoute[3]),'image/png')
          const {bytes,type} = designs().image(designRoute[3])
          return send(200,bytes,type)
        }
        if (req.method === 'GET' && !designRoute[1]) return send(200,designs().view())
        if (req.method !== 'POST' || !designRoute[1]) return send(405,{error:'不支持该操作'})
      } else if (preview) {
        if (route[2] && req.method === 'GET') return send(200,store.image(route[2]),'image/png')
        if (route[1] ? req.method !== 'POST' : req.method !== 'GET' || route[2])
          return send(405, {error:'不支持该操作'})
      }
      if (req.method === 'GET' && req.url !== '/api/intake/draft') return send(200, store.view())
      if (req.method !== 'POST') return send(405, { error: '不支持该操作' })
      if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json')
        return send(403, { error: '仅接受本页提交' })
      const payload = await body(req, ['save','draft'].includes(designRoute?.[1]) ? maxTotal*4/3+131072 : 32768)
      if (closing) return send(409, { error: '服务已停止' })
      if (designRoute) {
        if(designRoute[1]!=='confirm') ensure(typeof payload?.requirements==='string','请重新载入当前需求版本。')
        return send(200,designs().submit(designRoute[1],payload))
      }
      if (preview) return send(200,await store.submit(route[1],payload))
      if (req.url==='/api/intake/draft') return send(200,store.draft(payload))
      const result = store.save(payload)
      if (once) closing = true
      send(200, { ...result, once })
      saved(result.file)
      if (once) server.close()
    } catch (error) {
      if (!res.headersSent) send(error.code === 'EEXIST' || error.message.includes('已变化') ? 409 : 400,
        { error: message(error) })
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, local, resolve)
  })
  origin = 'http://' + local + ':' + server.address().port
  return { server, url: origin + '/#' + key }
}

function openBrowser(url) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : ['xdg-open', [url]]
  const child = spawn(cmd, args, { stdio: 'ignore', detached: true })
  const fallback = () => console.error('未能自动打开浏览器，请复制上方完整地址。')
  child.on('error', fallback)
  child.on('exit', code => { if (code) fallback() })
  child.unref()
}

async function cli() {
  const args = process.argv.slice(2)
  if (args[0] === '--preview' || args[0] === '--design') {
    const design = args[0] === '--design'
    if (args.length === 1 || (args.length === 2 && args[1] === '--open')) {
      const { server, url } = await start({ design, preview:!design })
      console.log('Peach MiniApp Delivery · ' + (design?'设计参考':'预览与反馈') + '\n' + url)
      console.log('请核对测试工程后操作。仅限本机，请勿转发地址。按 Ctrl+C 停止。')
      if (args.includes('--open')) openBrowser(url)
      const close = () => { server.close(); server.closeAllConnections() }
      process.once('SIGINT',close)
      process.once('SIGTERM',close)
    } else {
      console.log(JSON.stringify(await (design ? designAction : agentAction)(process.cwd(),args.slice(1)),null,2))
    }
    return
  }
  if (args.some(v => !['--open', '--once', '--read', '--idea-stdin'].includes(v)))
    throw new Error('请在目标项目目录启动，使用 --design、--preview 或初始化选项 --open、--once、--read、--idea-stdin。')
  if (args.includes('--read')) {
    console.log(JSON.stringify(projectStore(process.cwd()).handoff(), null, 2))
    return
  }
  let idea = ''
  if (args.includes('--idea-stdin')) {
    process.stdin.setEncoding('utf8')
    for await (const chunk of process.stdin) {
      idea += chunk
      if (idea.length > 502) throw new Error('建议简介最多 500 字')
    }
  }
  const once = args.includes('--once')
  const { server, url } = await start({ idea: idea.trim(), once, saved(file) {
    console.log('已保存项目档案：' + file + '\n待宿主读取并继续规划。')
  } })
  console.log('Peach MiniApp Delivery · 本地初始化工作台\n' + url)
  console.log('仅限本机，请勿转发地址。按 Ctrl+C 停止。' + (once ? '本次保存后自动停止。' : ''))
  if (args.includes('--open')) openBrowser(url)
  const close = () => { server.close(); server.closeAllConnections() }
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
}

export function run() {
  return cli().catch(error => { console.error(message(error)); process.exitCode = 1 })
}

// Node resolves symlinks for the module URL, but argv may still use a path alias.
if (process.argv[1] && fs.existsSync(process.argv[1]) &&
    fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await run()
