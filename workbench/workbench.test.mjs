import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { once } from 'node:events'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { projectStore } from '../peach-miniapp-delivery/workbench/store.mjs'
import { start } from '../peach-miniapp-delivery/workbench/server.mjs'
import { categories, fields, validate } from '../peach-miniapp-delivery/workbench/schema.mjs'

const entry = fileURLToPath(new URL('./server.mjs', import.meta.url))
const sample = {project_name:'示例美甲',project_kind:'预约服务',features:'顾客选项目和时间，店主管理预约',
  roles:'顾客、店主',payment:'在线全额付款',entity:'个体工商户',budget_min:'500',budget_max:'1000',preference:'优先省钱'}
const payload = (values = sample, revision = null) => ({ confirm:true, revision, values })
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'))
function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '桃子 试用-'))
  t.after(() => fs.rmSync(dir,{force:true, recursive:true}))
  return dir
}
async function service(t) {
  const dir=tmp(t)
  const result = await start({cwd:dir})
  t.after(() => { result.server.close(); result.server.closeAllConnections() })
  return {...result,dir}
}

test('A · 只有最终确认才创建项目档案，继续规划不伪报完成', t => {
  const dir = tmp(t), store = projectStore(dir)
  assert.equal(store.view().revision, null)
  assert.throws(() => store.save({...payload(),confirm:false}))
  assert.deepEqual(fs.readdirSync(dir),[])
  const {file} = store.save(payload())
  assert.equal(file,path.join(fs.realpathSync(dir),'.peach-miniapp','state.json'))
  const state = read(file)
  assert.equal(state.schema_version,1)
  assert.equal(state.intake.form_version,1)
  assert.equal(state.current_task,'intake')
  assert.equal(state.stages.intake,'NOT_RUN')
  assert.deepEqual(state.confirmed_baselines,{})
  assert.equal(state.intake.fields.payment.source,'user')
  assert.equal(state.intake.fields.extra.status,'unknown')
  assert.deepEqual(projectStore(dir).handoff().confirmed,sample)
  assert.equal(fs.readFileSync(path.join(dir,'.peach-miniapp','.gitignore'),'utf8'),'*\n')
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o077,0)
  const cli = spawnSync(process.execPath,[entry,'--read'],{cwd:dir,encoding:'utf8'})
  assert.equal(cli.status,0)
  assert.deepEqual(JSON.parse(cli.stdout).confirmed,sample)
})

test('B · 主体与预算可留空，建议不进入确认项，零预算仍有意义', t => {
  const dir = tmp(t)
  const store = projectStore(dir,'建议增加订阅通知')
  const min = {project_kind:'信息展示',project_name:'作品册'}
  const {file,revision} = store.save(payload(min))
  const next = projectStore(dir)
  const summary = next.handoff()
  assert.deepEqual(summary.confirmed,min)
  assert.deepEqual(summary.proposed,['建议增加订阅通知'])
  for (const key of ['budget_min','budget_max','entity','payment']) {
    assert.ok(summary.unknown.includes(key))
    assert.deepEqual(read(file).intake.fields[key],{status:'unknown',value:null,source:null})
  }
  assert.equal(read(file).intake.proposal.status,'proposed')
  next.save(payload({...min,budget_max:'0'},revision))
  assert.equal(next.handoff().confirmed.budget_max,'0')
})

test('重复编辑采用版本校验，空白重置为未知，拒绝覆盖并发改动',t=>{
  const dir=tmp(t), store=projectStore(dir)
  const {revision,file}=store.save(payload())
  const updated=projectStore(dir).save(payload({...sample,project_name:'新名称',entity:''},revision))
  assert.notEqual(updated.revision,revision)
  assert.equal(store.handoff().confirmed.project_name,'新名称')
  assert.ok(store.handoff().unknown.includes('entity'))
  const before=fs.readFileSync(file)
  assert.throws(()=>store.save(payload(sample,revision)),/变化/)
  assert.deepEqual(fs.readFileSync(file),before)
  assert.deepEqual(fs.readdirSync(path.dirname(file)).sort(),['.gitignore','state.json'])
  const state=read(file)
  fs.writeFileSync(file,JSON.stringify({...state,confirmed_baselines:{requirements:'v1'}}))
  assert.throws(()=>projectStore(dir).view())
  state.current_task='development'
  fs.writeFileSync(file,JSON.stringify(state))
  assert.throws(()=>projectStore(dir).view())
})

test('C · 保护已有代码、手工记忆和从另一个项目复制的档案',t=>{
  for (const name of ['app.json','project.config.json','README.md','.peach-miniapp/project.md','.peach-miniapp/state.json']) {
    const dir=tmp(t), file=path.join(dir,name)
    fs.mkdirSync(path.dirname(file),{recursive:true})
    fs.writeFileSync(file,'{}')
    assert.throws(()=>projectStore(dir).save(payload()))
    assert.equal(fs.readFileSync(file,'utf8'),'{}')
  }
  const a=tmp(t), b=tmp(t)
  projectStore(a).save(payload())
  fs.cpSync(path.join(a,'.peach-miniapp'),path.join(b,'.peach-miniapp'),{recursive:true})
  assert.throws(()=>projectStore(b).view())
})

test('打开后出现工程文件或写入锁时停止，原档案保持不变', t => {
  const dir = tmp(t), store = projectStore(dir)
  const { file, revision } = store.save(payload())
  const before = fs.readFileSync(file)
  const lock = path.join(dir, '.peach-miniapp', '.saving')
  const update = () => store.save(payload({...sample, project_name:'改名'}, revision))
  fs.writeFileSync(lock, 'other writer')
  assert.throws(update, {code:'EEXIST'})
  assert.equal(fs.readFileSync(lock, 'utf8'), 'other writer')
  fs.unlinkSync(lock)
  fs.writeFileSync(path.join(dir, 'app.js'), 'App({})')
  assert.throws(update, /已有工程/)
  assert.deepEqual(fs.readFileSync(file), before)
})

test('安装目录可独立使用，项目私有资料默认被 Git 忽略', t => {
  const dir = tmp(t)
  const skill = path.join(dir, '.agents', 'skills', 'peach-miniapp-delivery')
  fs.cpSync(fileURLToPath(new URL('../peach-miniapp-delivery/', import.meta.url)), skill, {recursive:true})
  const {file} = projectStore(dir).save(payload())
  const result = spawnSync(process.execPath, [path.join(skill, 'workbench', 'server.mjs'), '--read'],
    {cwd:dir, encoding:'utf8'})
  assert.equal(result.status, 0)
  assert.deepEqual(JSON.parse(result.stdout).confirmed, sample)
  const git = (...args) => spawnSync('git', args, {cwd:dir, encoding:'utf8'})
  if (git('--version').error?.code === 'ENOENT') { t.diagnostic('Git 忽略检查 NOT_RUN'); return }
  assert.equal(git('init', '-q').status, 0)
  const ignored = git('check-ignore', '-v', path.relative(fs.realpathSync(dir), file))
  assert.equal(ignored.status, 0, ignored.stderr)
  assert.match(ignored.stdout, /\.peach-miniapp\/.gitignore:1:\*/)
})

test('目录及文件符号链接、硬链接和额外路径参数被拒绝',t=>{
  const outside=tmp(t), other=path.join(outside,'state.json')
  fs.writeFileSync(other,'do-not-change')
  for (const type of ['dir','file','hard']) {
    const dir=tmp(t), memory=path.join(dir,'.peach-miniapp')
    if (type==='dir') fs.symlinkSync(outside,memory,'dir')
    else {
      fs.mkdirSync(memory)
      const dest=path.join(memory,'state.json')
      if (type==='hard') fs.linkSync(other,dest)
      else fs.symlinkSync(other,dest)
    }
    assert.throws(()=>projectStore(dir).save(payload()))
  }
  assert.equal(fs.readFileSync(other,'utf8'),'do-not-change')
  const dir=tmp(t)
  assert.notEqual(spawnSync(process.execPath,[entry,'--root',outside],{cwd:dir,timeout:3000}).status,0)
  assert.deepEqual(fs.readdirSync(dir),[])
})

test('输入类型、长度、预算和伪造状态均受校验',t=>{
  const dir=tmp(t), store=projectStore(dir)
  for (const bad of [{project_kind:'变量'},{project_name:' '},{project_name:'../other'},
    {budget_min:'-5'},{budget_max:'12.345'},{budget_max:'10'},{payment:true},{entity:'猜测'},
    {summary:'a'.repeat(501)},{status:'confirmed'},{path:'../other'},{roles:{}}])
    assert.throws(()=>store.save(payload({...sample,...bad})))
  assert.throws(()=>store.save({...payload(),file:'../outside.json'}))
  assert.throws(()=>store.save({...payload(),revision:undefined}))
  assert.deepEqual(fs.readdirSync(dir),[])
  assert.deepEqual(Object.keys(categories), fields.project_kind[1])
  assert.notEqual(categories.预约服务[2],categories.商品零售[2])
  assert.equal(validate(sample).budget_min,'500')
})

test('本机随机端口、固定资源、拒绝越界、跨站和无会话提交',async t=>{
  const {server,url,dir}=await service(t)
  const {origin,hash,port}=new URL(url)
  assert.equal(server.address().address,'127.0.0.1')
  assert.ok(Number(port)>0)
  const send=(urlPath,headers={},data)=>new Promise((resolve,reject)=>{
    const req=http.request({hostname:'127.0.0.1',port,path:urlPath,method:data===undefined?'GET':'POST',headers},res=>{
      res.resume()
      res.on('end',()=>resolve(res.statusCode))
    })
    req.on('error',reject)
    req.end(data)
  })
  for (const path of ['/','/app.mjs','/schema.mjs','/style.css']) assert.equal(await send(path),200)
  for (const path of ['/../store.mjs','/%2e%2e/state.json','/server.mjs','/.peach-miniapp/state.json','/api/intake?path=/'])
    assert.equal(await send(path),404)
  const route='/api/intake', headers={Authorization:'Bearer '+hash.slice(1),Origin:origin,'Content-Type':'application/json'}
  assert.equal(await send(route),403)
  assert.equal(await send(route,{...headers,Host:'other.local'}),403)
  assert.equal(await send(route,{...headers,Origin:'https://example.org'},'{}'),403)
  assert.equal(await send(route,headers,'{'),400)
  assert.equal(await send(route,headers,'x'.repeat(33000)),400)
  const draftRoute=route+'/draft'
  const workspace=projectStore(dir).view().workspace
  const draft={workspace,revision:null,draftId:null,values:{project_name:'草稿'}}
  assert.equal(await send(draftRoute,{...headers,Origin:'https://invalid.example'},JSON.stringify(draft)),403)
  assert.equal(await send(draftRoute,headers,JSON.stringify(draft)),200)
  assert.equal(await send(draftRoute,headers,JSON.stringify(draft)),409)
  const draftId=projectStore(dir).view().draft.id
  assert.equal(await send(route,headers,JSON.stringify({...payload(),draftId})),200)
  assert.equal(await send(route,headers,JSON.stringify(payload())),409)
})

test('命令行启动、从标准输入接收待确认想法、保存后自动停止', {timeout:10000},async t=>{
  const dir=tmp(t)
  const child=spawn(process.execPath,[entry,'--once','--idea-stdin'],{cwd:dir})
  const exited=once(child,'exit')
  t.after(()=>{ if(child.exitCode===null) child.kill() })
  child.stdin.end('建议提供礼品卡')
  let url
  for await (const part of child.stdout.iterator({destroyOnReturn:false})) {
    const match=part.toString().match(/http:\/\/127\.0\.0\.1:\d+\/#\w+/)
    if (match) { url=new URL(match[0]); break }
  }
  assert.ok(url)
  const headers={Origin:url.origin,'Content-Type':'application/json',Authorization:'Bearer '+url.hash.slice(1)}
  const response=await fetch(url.origin+'/api/intake',{method:'POST',headers,body:JSON.stringify(payload())})
  assert.equal(response.status,200)
  assert.equal((await response.json()).once,true)
  assert.equal((await exited)[0],0)
  assert.deepEqual(projectStore(dir).handoff().proposed,['建议提供礼品卡'])
})

test('初始化草稿跨重启、隔离空白项目、拒绝并发和过期保存，确认时才生成档案',t=>{
  const a=tmp(t), b=tmp(t)
  const store=projectStore(a)
  const {workspace,revision}=store.view()
  const values={project_kind:'预约服务',project_name:'  甲店  ',budget_max:'1.'}
  const request={workspace,revision,draftId:null,values}
  const {id}=store.draft(request)
  assert.deepEqual(projectStore(a).view().draft.values,values)
  assert.throws(()=>store.handoff())
  assert.throws(()=>store.draft(request))
  assert.throws(()=>projectStore(b).draft(request))
  assert.equal(projectStore(b).view().draft,null)
  assert.throws(()=>store.save(payload()))
  assert.throws(()=>store.draft({...request,draftId:id,values:{...values,path:'../'}}))
  const saved=store.save({...payload(),draftId:id,workspace})
  assert.equal(store.view().draft,null)
  assert.throws(()=>store.draft({...request,draftId:id}))
  assert.ok(fs.existsSync(saved.file))
  assert.deepEqual(store.handoff().confirmed,sample)
})
