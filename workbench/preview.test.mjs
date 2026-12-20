import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { checkOpen, checkResult, dimensions } from '../peach-miniapp-delivery/workbench/simulator.mjs'
import { review } from '../peach-miniapp-delivery/workbench/preview.mjs'
import { start } from '../peach-miniapp-delivery/workbench/server.mjs'

// Only used for private storage and HTTP unit tests, never a simulator artifact.
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
const page = 'pages/home/home'
function fixture(t, nested = false) {
  const parent = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'peach-review-')))
  t.after(()=>fs.rmSync(parent,{recursive:true,force:true}))
  const cwd=path.join(parent,'测试工程')
  const app=nested?path.join(cwd,'src'):cwd
  fs.mkdirSync(path.join(app,'pages/home'),{recursive:true})
  fs.writeFileSync(path.join(cwd,'project.config.json'),JSON.stringify({appid:'test',miniprogramRoot:nested?'src':'./'}))
  fs.writeFileSync(path.join(app,'app.json'),JSON.stringify({pages:[page]}))
  const source=path.join(app,page+'.wxml')
  fs.writeFileSync(source,'<view>版本一</view>')
  const adapter={capability:()=>({available:true}),capture:async (root,route)=>{
    assert.equal(root,cwd)
    assert.equal(route,page)
    return {bytes:pixel,width:1,height:1,time:new Date().toISOString(),title:'测试页',pageId:1}
  }}
  const service=review(cwd,adapter)
  const input={project:service.view().project,revision:0,page,confirmed:true}
  const request=()=>service.submit('capture',input)
  const submit=async()=>{
    const shot=await request()
    return service.submit('feedback',{revision:1,captureId:shot.id,comment:'改标题'})
  }
  return {cwd,source,adapter,service,input,request,submit}
}

test('CLI 退出码为零时仍需业务成功，拒绝错误、等待授权和无效截图',()=>{
  assert.throws(()=>checkOpen('✔ open\n[error] code:10'))
  assert.throws(()=>checkOpen('✖ preparing'))
  assert.throws(()=>checkResult('x','{"ok":false,"tool":"x"}'))
  assert.throws(()=>checkResult('x','{"ok":true,"tool":"x","result":{"success":true,"status":"pending"}}'))
  assert.throws(()=>checkResult('x','{"ok":true,"tool":"y","result":{"success":true}}'))
  assert.throws(()=>dimensions(Buffer.from('fake')))
  checkOpen('✔ open\n')
  assert.ok(checkResult('x','{"ok":true,"tool":"x","result":{"success":true}}').success)
})

test('限制项目、页面、确认标志与字段，保护已有源文件',async t=>{
  const {cwd,service,source,input}=fixture(t)
  const before=fs.readFileSync(source)
  for (const extra of [{page:'../../other'}, {page:'pages/unregistered'}, {project:'other'},
    {confirmed:false}, {path:'/tmp/user'}, {command:'x'}, {page:'--help'}])
    await assert.rejects(service.submit('capture',{...input,...extra}))
  assert.deepEqual(fs.readFileSync(source),before)
  assert.equal(fs.existsSync(service.view().index),false)
  fs.writeFileSync(path.join(cwd,'project.config.json'),'{"appid":"different"}')
  assert.throws(()=>service.view())
})

test('首次写入、重启、显式领取、复测、确认与再次反馈',async t=>{
  const {cwd,source,service,adapter,submit}=fixture(t)
  const task=await submit()
  assert.equal(task.status,'pending')
  const restored=review(cwd,adapter)
  assert.deepEqual(restored.image(task.captureId),pixel)
  assert.equal(restored.claim(task.id).task.comment,'改标题')
  assert.equal(service.checkClaim(task.id).source,service.view().captures[0].source)
  assert.throws(()=>service.claim(task.id))
  const accept={taskId:task.id,captureId:task.captureId,revision:3}
  await assert.rejects(restored.submit('accept',accept))
  await assert.rejects(restored.retest(task.id,[]))
  fs.writeFileSync(source,'<view>版本二</view>')
  assert.throws(()=>service.checkClaim(task.id),/源码已变化/)
  const after=await service.retest(task.id,[page+'.wxml'])
  assert.equal(restored.view().tasks[0].status,'awaiting_human_review')
  assert.notEqual(task.captureId,after.id)
  await assert.rejects(restored.submit('accept',{...accept,revision:4}))
  const accepted=await service.submit('accept',{...accept,revision:4,captureId:after.id})
  assert.equal(accepted.status,'accepted')
  await assert.rejects(service.submit('accept',{...accept,revision:4,captureId:after.id}))
  const next=await service.submit('feedback',{captureId:after.id,revision:5,comment:'再调整'})
  assert.equal(next.status,'pending')
  assert.equal(service.view().tasks.length,2)
})

test('源码漂移、越界改动、失败重试与追加意见',async t=>{
  const {cwd,service,source,adapter,submit}=fixture(t)
  const task=await submit()
  const v1=fs.readFileSync(source)
  fs.appendFileSync(source,'other')
  assert.throws(()=>service.claim(task.id))
  fs.writeFileSync(source,v1)
  service.claim(task.id)
  fs.writeFileSync(source,'changed')
  const extra=path.join(cwd,'other.js')
  fs.writeFileSync(extra,'new')
  const changes=[page+'.wxml']
  await assert.rejects(service.retest(task.id,changes),/范围/)
  assert.equal(fs.readFileSync(extra,'utf8'),'new')
  fs.unlinkSync(extra)
  const capture=adapter.capture
  adapter.capture=async()=>{throw new Error('模拟失败')}
  await assert.rejects(service.retest(task.id,changes))
  assert.equal(service.view().tasks[0].status,'blocked')
  assert.equal(service.view().captures.length,1)
  adapter.capture=capture
  const shot=await service.retest(task.id,changes)
  const next=await service.submit('feedback',{captureId:shot.id,revision:service.view().revision,comment:'继续修改'})
  assert.equal(service.view().tasks[0].status,'changes_requested')
  const cancel=await service.submit('withdraw',{revision:service.view().revision,taskId:next.id})
  assert.equal(cancel.status,'withdrawn')
})

test('截图篡改、路径穿越、软链接和跨项目记录受保护',async t=>{
  const a=fixture(t), b=fixture(t)
  const shot=await a.request()
  const dir=path.dirname(a.service.view().index)
  const other=path.dirname(b.service.view().index)
  assert.throws(()=>a.service.image('../../private'))
  fs.cpSync(dir,other,{recursive:true})
  assert.throws(()=>b.service.view())
  const file=path.join(dir,shot.id+'.png')
  fs.writeFileSync(file,'other')
  assert.throws(()=>a.service.image(shot.id))
  fs.unlinkSync(file)
  fs.symlinkSync(a.source,file)
  assert.throws(()=>a.service.image(shot.id))
  const c=fixture(t)
  fs.symlinkSync(dir,path.dirname(c.service.view().index),'dir')
  await assert.rejects(c.request())
})

test('领取后暂停并撤回，不覆盖原有文件或伪造验收',async t=>{
  const {service,source,submit}=fixture(t)
  const task=await submit()
  service.claim(task.id)
  const before=fs.readFileSync(source)
  assert.equal(service.suspend(task.id).status,'blocked')
  const record=await service.submit('withdraw',{taskId:task.id,revision:4})
  assert.equal(record.status,'withdrawn')
  assert.ok(!record.acceptedAt)
  assert.deepEqual(fs.readFileSync(source),before)
})

test('嵌套小程序目录中私有记录不入包，Git 默认忽略',async t=>{
  const f=fixture(t,true)
  const task=await f.submit()
  const index=f.service.view().index
  assert.equal(index,path.join(f.cwd,'.peach-miniapp/preview/review.json'))
  assert.equal(fs.statSync(index).mode & 0o077,0)
  assert.ok(!fs.existsSync(path.join(f.cwd,'src','.peach-miniapp')))
  execFileSync('git',['init','-q'],{cwd:f.cwd})
  for(const file of [index,path.join(path.dirname(index),task.captureId+'.png')])
    execFileSync('git',['check-ignore',path.relative(f.cwd,file)],{cwd:f.cwd})
})

test('HTTP 接口仅本机、同源、持会话访问，不允许网页领取或复测',async t=>{
  const f=fixture(t)
  const {server,url}=await start({...f,preview:true})
  t.after(()=>{server.closeAllConnections();server.close()})
  const {origin,hash}=new URL(url)
  assert.equal(server.address().address,'127.0.0.1')
  const root=origin+'/api/preview'
  const headers={Origin:origin,Authorization:'Bearer '+hash.slice(1),'Content-Type':'application/json'}
  const post=(route,body,extra)=>fetch(root+route,{method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)})
  assert.equal((await fetch(root)).status,403)
  assert.equal((await post('/capture',f.input,{Origin:'https://external.example'})).status,403)
  for(const p of ['/claim','/resume','/retest','/image/..%2Fsecret','?project=x']) assert.equal((await post(p,{})).status,404)
  const capture=await (await post('/capture',f.input)).json()
  assert.equal((await post('/capture',f.input)).status,409)
  assert.equal((await fetch(root+'/image/'+capture.id)).status,403)
  const pic=await fetch(root+'/image/'+capture.id,{headers})
  assert.deepEqual(Buffer.from(await pic.arrayBuffer()),pixel)
  const draft={captureId:capture.id,revision:1}
  for (const comment of [' ','x'.repeat(1601),false]) assert.equal((await post('/feedback',{...draft,comment})).status,400)
  assert.equal((await post('/feedback',{...draft,comment:'hello',path:'../'})).status,400)
  assert.equal((await post('/feedback',{...draft,comment:'修改'})).status,200)
  assert.equal((await post('/feedback',{...draft,comment:'重复'})).status,409)
  assert.equal((await fetch(origin+'/api/intake',{headers})).status,404)
})

test('无工具时不虚构截图，初始化模式仍然可用',async t=>{
  const f=fixture(t)
  f.adapter.capability=()=>({available:false,reason:'未安装'})
  f.adapter.capture=async()=>{throw new Error('未安装')}
  assert.equal(f.service.view().support.available,false)
  await assert.rejects(f.request(),/未安装/)
  assert.deepEqual(f.service.view().captures,[])
  const empty=path.join(path.dirname(f.cwd),'空白')
  fs.mkdirSync(empty)
  const {server,url}=await start({cwd:empty})
  t.after(()=>{server.closeAllConnections();server.close()})
  assert.match(await (await fetch(url)).text(),/项目初始化/)
})

test('只重放已知示例的指定状态，拒绝未知状态、错误日期、未核对及未变化的截图',async t=>{
  const {regions,checkScene}=await import('../peach-miniapp-delivery/workbench/preview-scenes.mjs')
  const {deflateSync,crc32}=await import('node:zlib')
  // Tiny synthetic RGB images exercise pixel comparison only.
  const word=i=>{const b=Buffer.alloc(4);b.writeUInt32BE(i);return b}
  const chunk=(name,body)=>{
    const b=Buffer.concat([Buffer.from(name),body])
    return Buffer.concat([word(body.length),b,word(crc32(b))])
  }
  function rgb(n,clock=0,action=0){
    const pixels=Buffer.alloc(40)
    pixels[1]=clock
    pixels[13]=n
    pixels[37]=action
    return Buffer.concat([pixel.subarray(0,8),chunk('IHDR',Buffer.concat([word(1),word(10),Buffer.from([8,2,0,0,0])])),
      chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))])
  }
  const {cwd,adapter,input,service}=fixture(t)
  const route='pages/index/index'
  fs.mkdirSync(path.join(cwd,'pages/index'))
  fs.writeFileSync(path.join(cwd,'app.json'),JSON.stringify({pages:[page,route]}))
  const name=route+'.wxml'
  const file=path.join(cwd,name)
  fs.writeFileSync(file,'仅供本地体验 · 不会产生真实预约 <button id="day-{{index}}" bindtap="chooseDay"/><button id="slot-{{index}}"/><view id="empty">已约满</view><button id="confirm"><text wx:else>请选择</text></button>')
  assert.deepEqual(service.view().scenes[route].map(s=>s.id),['normal','full'])
  await assert.rejects(service.submit('capture',{...input,scene:'full'}),/状态/)
  await assert.rejects(service.submit('capture',{...input,page:route,scene:'click'}),/状态/)
  const capture={...input,page:route,scene:'full'}
  adapter.capture=async()=>({bytes:pixel,width:1,height:1,pageId:12})
  await assert.rejects(service.submit('capture',capture),/未核对/)
  const calls=[]
  let bytes=rgb(8)
  adapter.capture=async(root,page,expected,scene)=>{
    calls.push(scene.id)
    const data={dayIndex:2,days:[{},{},{day:14}],empty:true,times:[{full:true}],selection:'',confirmed:false,__webviewId__:12}
    checkScene(data,scene,12)
    assert.throws(()=>checkScene({...data,dayIndex:0},scene,12))
    assert.throws(()=>checkScene(data,scene,11))
    return {bytes,width:1,height:10,pageId:12,verifiedText:scene.button,verifiedScene:{...scene,...regions(bytes)}}
  }
  const shot=await service.submit('capture',capture)
  const task=await service.submit('feedback',{revision:1,captureId:shot.id,comment:'调整满约按钮'})
  assert.equal(service.claim(task.id).task.scene,'full')
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('请选择','请选择其他日期'))
  bytes=rgb(8,127)
  await assert.rejects(service.retest(task.id,[name]),/画面没有变化/)
  assert.equal(service.view().captures.length,1)
  bytes=rgb(22)
  await assert.rejects(service.retest(task.id,[name]),/按钮文案与画面变化不一致/)
  bytes=rgb(22,0,44)
  await assert.rejects(service.retest(task.id,[name]),/受保护/)
  bytes=rgb(8,0,44)
  assert.equal((await service.retest(task.id,[name])).scene,'full')
  assert.deepEqual(calls,['full','full','full','full','full'])
})

test('只有明确声明的已有文件允许进入人工复核，权限丢失后拒绝恢复',async t=>{
  const {cwd,service,source,submit}=fixture(t)
  const stylesheet=path.join(cwd,'app.wxss')
  fs.writeFileSync(stylesheet,'view {color:black}')
  const task=await submit()
  assert.throws(()=>service.claim(task.id,undefined,['../other']))
  service.claim(task.id,undefined,['app.wxss'])
  service.suspend(task.id)
  if(process.platform!=='win32'){
    fs.chmodSync(stylesheet,0o400)
    try { assert.throws(()=>service.resume(task.id),/权限/) }
    finally { fs.chmodSync(stylesheet,0o600) }
  }
  service.resume(task.id)
  fs.writeFileSync(source,'<view>越界</view>')
  await assert.rejects(service.retest(task.id,[page+'.wxml']),/超出/)
  fs.writeFileSync(source,'<view>版本一</view>')
  fs.writeFileSync(stylesheet,'view {color:gray}')
  await service.retest(task.id,['app.wxss'])
  const {status,result}=service.view().tasks[0]
  assert.equal(status,'awaiting_human_review')
  assert.match(result.report.manual,/人工/)
})

test('仅更新项目笔记的已确认核心需求即隔离旧图、草稿和反馈，续作进度不影响版本',async t=>{
  for(const indexed of [true,false]){
    const {service,cwd,request}=fixture(t)
    const dir=path.join(cwd,'.peach-miniapp')
    fs.mkdirSync(dir)
    if(indexed) fs.writeFileSync(path.join(dir,'state.json'),JSON.stringify({
      schema_version:1,project_name:'工作室',project_kind:'预约服务',confirmed_baselines:{}}))
    const notes=path.join(dir,'project.md')
    const update=(feature,progress)=>fs.writeFileSync(notes,
      '## 需求与规则\n### 已确认功能\nF1 已确认 '+feature+'\n\n## 续作\n'+progress+'\n')
    update('美甲到店','第一步')
    const shot=await request()
    update('美甲到店','第二步')
    assert.equal(service.view().requirements,shot.requirements)
    const draft=await service.submit('draft',{revision:1,captureId:shot.id,comment:'改标题',draftId:null})
    const task=await service.submit('feedback',{revision:1,captureId:shot.id,comment:'改标题',draftId:draft.id})
    update('绘画课程','第二步')
    assert.match(service.view().captures[0].stale,/需求/)
    assert.throws(()=>service.claim(task.id),/需求/)
    assert.deepEqual(service.image(shot.id),pixel)
  }
})

test('暂停原因可追溯，权限变化时恢复提示与实际操作一致，撤回后结束暂停',async t=>{
  const {cwd,service,source,submit}=fixture(t)
  const task=await submit()
  service.claim(task.id)
  const reason='等待核对标题规范'
  const cli=fileURLToPath(new URL('./server.mjs',import.meta.url))
  execFileSync(process.execPath,[cli,'--preview','--suspend',task.id,'--reason',reason],{cwd})
  const latest=()=>service.view().tasks.at(-1)
  assert.equal(latest().reason,reason)
  if(process.platform!=='win32'){
    fs.chmodSync(source,0o400)
    try {
      assert.equal(latest().canResume,false)
      assert.match(latest().recovery,/权限/)
      assert.throws(()=>service.resume(task.id),/权限/)
    } finally {fs.chmodSync(source,0o600)}
  }
  assert.equal(latest().canResume,true)
  await service.submit('withdraw',{taskId:task.id,revision:4})
  assert.equal(latest().status,'withdrawn')
  assert.equal(latest().canResume,false)
  assert.equal(latest().recovery,'')
  assert.throws(()=>service.resume(task.id))
})
