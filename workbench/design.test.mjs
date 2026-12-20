import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { projectStore } from '../peach-miniapp-delivery/workbench/store.mjs'
import { start } from '../peach-miniapp-delivery/workbench/server.mjs'
import { designStore } from '../peach-miniapp-delivery/workbench/design.mjs'
import { decodeImage } from '../peach-miniapp-delivery/workbench/design-image.mjs'
import { maxImage } from '../peach-miniapp-delivery/workbench/design-schema.mjs'
import { review } from '../peach-miniapp-delivery/workbench/preview.mjs'
import { checkText, expectedText } from '../peach-miniapp-delivery/workbench/simulator.mjs'

// Tiny fixture for storage and protocol checks only. Not real simulator evidence.
const file={name:'参考.png',type:'image/png',
  base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='}
const pixel=Buffer.from(file.base64,'base64')
const input={styles:['自然温暖','简约克制'],focus:['按钮','导航'],likes:'留白',dislikes:'贴纸',
  avoid:'荧光色',notes:'',skip:false,references:[
    {id:null,file,name:'甲',url:'',likes:'细边框',dislikes:'字体过小'},
    {id:null,file,name:'乙',url:'https://example.org/demo',likes:'按钮',dislikes:'色块'}]}
const skip={styles:[],focus:[],likes:'',dislikes:'',avoid:'',notes:'',references:[],skip:true}
const entry=fileURLToPath(new URL('./server.mjs',import.meta.url))
function fixture(t){
  const parent=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'peach-design-')))
  t.after(()=>fs.rmSync(parent,{recursive:true,force:true}))
  const cwd=path.join(parent,'设计验证')
  fs.mkdirSync(cwd)
  const intake=projectStore(cwd)
  const record=intake.save({revision:null,confirm:true,values:{project_name:'画室',project_kind:'课程活动'}})
  const store=designStore(cwd)
  const {workspace,index}=store.view()
  const save=(values=input,revision=0)=>store.submit('save',{workspace,revision,input:values})
  return {cwd,parent,store,save,workspace,index,record}
}
function draft(store){
  const p=store.template()
  p.summary='文字偏好优先'
  p.unknown=['点击效果']
  for(const item of p.observations){
    item.status='unavailable'
    item.detail='此测试宿主无读取能力，未核实'
  }
  p.directions.forEach((d,i)=>{
    d.name='方向 '+i
    d.reason='针对选课'
    for(const key in d.spec) d.spec[key]=key+'-'+i
  })
  return p
}
const approve=({workspace,revision,proposal,approved})=>({workspace,revision,
  proposalId:proposal.id,choice:0,confirm:true,replace:!!approved})
function addApp(cwd){
  const page='pages/home'
  fs.writeFileSync(path.join(cwd,'project.config.json'),JSON.stringify({appid:'test',miniprogramRoot:'./'}))
  fs.writeFileSync(path.join(cwd,'app.json'),JSON.stringify({pages:[page,'pages/other']}))
  fs.mkdirSync(path.join(cwd,'pages'))
  fs.writeFileSync(path.join(cwd,page+'.wxml'),'<button id="cta">选课</button>')
  fs.writeFileSync(path.join(cwd,'pages/other.wxml'),'<view>原页面</view>')
  fs.writeFileSync(path.join(cwd,'app.wxss'),'button {color: green}')
  return page
}
test('参考、取舍、未知和建议分离，确认后可跨启动读取，初始化档案不变',t=>{
  const {store,save,cwd,record,index,parent}=fixture(t)
  const original=fs.readFileSync(record.file)
  const saved=save()
  assert.deepEqual(saved.input.confirmed.styles,input.styles)
  assert.deepEqual(saved.input.unknown,['notes'])
  assert.equal(saved.input.references[1].dislikes,'色块')
  assert.equal(saved.baseline,null)
  assert.equal(store.handoff().input.references.length,2)
  const image=store.image(saved.input.references[0].id)
  assert.deepEqual(image.bytes,pixel)
  assert.ok(!image.file.startsWith(cwd+path.sep))
  assert.ok(!image.file.includes('参考.png'))
  const p=draft(store)
  assert.throws(()=>store.propose({...p,observations:[]}))
  assert.throws(()=>store.propose({...p,status:'confirmed'}))
  const result=store.propose(p)
  assert.equal(result.proposal.status,'proposed')
  assert.equal(result.baseline,null)
  assert.equal(result.proposal.observations[2].status,'unavailable')
  const confirm=approve(result)
  for(const patch of [{confirm:false},{proposalId:'old'},{choice:9},{revision:0},{replace:true},{spec:{}}])
    assert.throws(()=>store.submit('confirm',{...confirm,...patch}))
  const {baseline:b}=store.submit('confirm',confirm)
  assert.equal(b.version,1)
  assert.equal(b.spec.style,'style-0')
  assert.equal(b.analysis.unknown[0],'点击效果')
  assert.equal(b.preferences.confirmed.avoid,'荧光色')
  assert.equal(designStore(cwd).baseline().file,b.file)
  assert.throws(()=>store.submit('confirm',confirm))
  assert.deepEqual(fs.readFileSync(record.file),original)
  assert.equal(projectStore(cwd).handoff().confirmed.project_name,'画室')
  execFileSync('git',['init','-q'],{cwd:parent})
  for(const f of [index,image.file,b.file]){
    if(process.platform!=='win32') assert.equal(fs.statSync(f).mode & 0o077,0)
    execFileSync('git',['check-ignore',path.relative(parent,f)],{cwd:parent})
  }
  addApp(cwd)
  assert.equal(designStore(cwd).baseline().id,b.id)
  assert.throws(()=>projectStore(cwd).view())
})
test('无素材要求两至三个不同的业务方向，安装入口支持标准输入，草案不能自动生效',t=>{
  const {cwd,save,store}=fixture(t)
  save(skip)
  const p=draft(store)
  assert.equal(p.directions.length,2)
  for(const directions of [[],[p.directions[0]],Array(4).fill(p.directions[0]),[p.directions[0],p.directions[0]]])
    assert.throws(()=>store.propose({...p,directions}))
  const cli=(flag,input)=>JSON.parse(execFileSync(process.execPath,[entry,'--design',flag],{cwd,input}))
  assert.deepEqual(cli('--template'),store.template())
  assert.equal(cli('--propose',JSON.stringify(p)).status,'proposed')
  assert.equal(cli('--read').baseline,null)
  assert.equal(cli('--read').proposal.directions.length,2)
  assert.throws(()=>store.propose(p),/变化/)
})
test('重新提交资料作废旧提案，变更基线须先说明影响并再次确认，历史保留',t=>{
  const {store,save}=fixture(t)
  const {input:saved}=save()
  const approval=approve(store.propose(draft(store)))
  const {baseline:old}=store.submit('confirm',approval)
  const raw=fs.readFileSync(old.file)
  const update={...input,references:input.references.map((item,i)=>({...item,file:null,id:saved.references[i].id}))}
  assert.equal(save(update,3).baseline.version,1)
  assert.throws(()=>store.propose(draft(store)),/影响/)
  const p=store.propose({...draft(store),impact:'更换所有页面的主色'})
  const pending=approve(p)
  assert.throws(()=>store.submit('confirm',{...pending,replace:false}))
  save(skip,p.revision)
  assert.throws(()=>store.submit('confirm',pending))
  assert.equal(store.view().baseline.version,1)
  const v2=store.propose({...draft(store),impact:'调整卡片的圆角'})
  const {baseline:b}=store.submit('confirm',approve(v2))
  assert.equal(b.version,2)
  assert.equal(b.previous.id,old.id)
  assert.deepEqual(fs.readFileSync(old.file),raw)
  fs.appendFileSync(b.file,' ')
  assert.throws(()=>store.view(),/基线/)
})
test('拒绝伪装图片、非法名称、截断、超限、无效链接和路径参数',t=>{
  const {save,index}=fixture(t)
  for(const bad of [{type:'image/jpeg'},{name:'../a.png'},{name:'a\\b.png'},{name:'s.svg'},
    {base64:'YWJj'},{base64:file.base64+'a'},{base64:pixel.subarray(0,50).toString('base64')},
    {name:'foo.jpg',type:'image/jpeg',base64:Buffer.from([255,216,255,217]).toString('base64')},
    {base64:Buffer.alloc(maxImage+1).toString('base64')},{path:'other.png'}])
    assert.throws(()=>decodeImage({...file,...bad}))
  const malformed=Buffer.from(pixel)
  malformed[20]^=1
  assert.throws(()=>decodeImage({...file,base64:malformed.toString('base64')}))
  for(const bad of [{url:'file:///etc/passwd'},{url:'javascript:alert(1)'},{url:'https://user:pass@localhost/'},
    {id:'../'},{name:42},{image:{path:'x'}},{likes:'a'.repeat(601)}])
    assert.throws(()=>save({...input,references:[{...input.references[0],...bad}]}))
  for(const bad of [{references:Array(7).fill(input.references[0])},{skip:true},{styles:['非选项']},{notes:false},{status:'confirmed'}])
    assert.throws(()=>save({...input,...bad}))
  assert.ok(!fs.existsSync(index))
})
test('拒绝跨项目、符号链接、硬链接、同名非工作台目录、篡改和并发覆盖',t=>{
  const a=fixture(t),b=fixture(t),c=fixture(t)
  const ref=a.save().input.references[0]
  const dir=path.dirname(a.index)
  fs.cpSync(dir,path.dirname(b.index),{recursive:true})
  assert.throws(()=>b.store.view())
  fs.symlinkSync(dir,path.dirname(c.index),'dir')
  assert.throws(()=>c.save())
  const d=fixture(t)
  fs.mkdirSync(path.dirname(d.index))
  assert.throws(()=>d.save())
  const lock=path.join(dir,'.saving')
  fs.writeFileSync(lock,'busy')
  assert.throws(()=>a.save(skip,1),{code:'EEXIST'})
  assert.throws(()=>a.save(skip,0))
  const orig=a.store.image(ref.id).file
  assert.throws(()=>a.store.image('../private'))
  fs.writeFileSync(orig,'other')
  assert.throws(()=>a.store.image(ref.id),/变化/)
  fs.unlinkSync(orig)
  fs.linkSync(a.record.file,orig)
  assert.throws(()=>a.store.image(ref.id))
  fs.unlinkSync(orig)
  fs.symlinkSync(a.record.file,orig)
  assert.throws(()=>a.store.image(ref.id))
})
test('HTTP 接口限定本机、令牌、来源和固定资源，浏览器不能代助手提交方案',async t=>{
  const {cwd,workspace}=fixture(t)
  const {url,server}=await start({cwd,design:true})
  t.after(()=>{server.closeAllConnections();server.close()})
  const {origin,hash}=new URL(url)
  const headers={Authorization:'Bearer '+hash.slice(1),Origin:origin,'Content-Type':'application/json'}
  const root=origin+'/api/design'
  const post=(path,data,override)=>fetch(root+path,{method:'POST',headers:{...headers,...override},body:JSON.stringify(data)})
  assert.equal(server.address().address,'127.0.0.1')
  assert.equal((await fetch(root)).status,403)
  for(const asset of ['/','/design','/style.css','/design-ui.mjs','/design-visual.mjs','/design.css','/design-schema.mjs'])
    assert.equal((await fetch(origin+asset)).status,200)
  for(const endpoint of ['/api/intake','/api/preview','/api/design/propose','/api/design/image/..%2Ffile','/design.mjs','/api/design?file=x'])
    assert.equal((await fetch(origin+endpoint,{headers})).status,404)
  const {requirements}=designStore(cwd).view()
  const data={workspace,revision:0,input,requirements}
  assert.equal((await post('/save',{workspace,revision:0,input})).status,400)
  assert.equal((await post('/save',{...data,requirements:'old'})).status,409)
  assert.equal((await post('/save',data,{Origin:'https://example.org'})).status,403)
  assert.equal((await post('/save',{...data,path:'../'})).status,400)
  const draftReq={...data,draftId:null}
  assert.equal((await post('/draft',draftReq,{Origin:'https://example.org'})).status,403)
  const pending=await (await post('/draft',draftReq)).json()
  assert.equal(pending.input,null)
  assert.equal((await post('/draft',draftReq)).status,409)
  assert.equal((await post('/discard',{workspace,requirements,revision:0,draftId:pending.draft.id})).status,200)
  const saved=await (await post('/save',data)).json()
  assert.equal((await post('/save',data)).status,409)
  const img=root+'/image/'+saved.input.references[0].id
  assert.equal((await fetch(img)).status,403)
  const res=await fetch(img,{headers})
  assert.equal(res.headers.get('content-type').split(';')[0],'image/png')
  assert.deepEqual(Buffer.from(await res.arrayBuffer()),pixel)
})
test('预览领取和复测绑定设计基线，变更后旧截图不能反馈或确认',async t=>{
  const {store,save,cwd}=fixture(t)
  save()
  const original=store.submit('confirm',approve(store.propose(draft(store)))).baseline
  const page=addApp(cwd)
  const studio=designStore(cwd)
  const adapter={capability:()=>({available:true}),capture:async()=>({bytes:pixel,width:1,height:1,
    title:'测试',time:new Date().toISOString(),pageId:1})}
  const service=review(cwd,adapter)
  const shot=await service.submit('capture',{revision:0,project:service.view().project,page,confirmed:true})
  assert.equal(shot.design.sha256,original.sha256)
  const task=await service.submit('feedback',{revision:1,captureId:shot.id,comment:'改按钮'})
  assert.equal(service.claim(task.id).design.version,1)
  assert.equal(service.checkClaim(task.id).design.id,original.id)
  fs.writeFileSync(path.join(cwd,page+'.wxml'),'<button id="cta">查看场次</button>')
  const paths=[page+'.wxml']
  const shared=path.join(cwd,'app.wxss'), other=path.join(cwd,'pages/other.wxml')
  for(const file of [shared,other]){
    const original=fs.readFileSync(file)
    fs.appendFileSync(file,'unrelated')
    await assert.rejects(service.retest(task.id,paths),/改动与指定的文件范围不符/)
    fs.writeFileSync(file,original)
  }
  const expect=expectedText('#cta','查看场次')
  await assert.rejects(service.retest(task.id,paths,expect),/未核对/)
  assert.equal(service.view().captures.length,1)
  const normal=adapter.capture
  adapter.capture=async()=>({...await normal(),verifiedText:'查看场次'})
  const shot2=await service.retest(task.id,paths,expect)
  assert.equal(shot2.verifiedText.text,'查看场次')
  await assert.rejects(service.retest(task.id,['app.js'],expect))
  const shot3=await service.retest(task.id,paths,expect)
  assert.deepEqual(service.view().tasks[0].supersededResults,[shot2.id])
  studio.submit('confirm',approve(studio.propose({...draft(studio),impact:'替换首页颜色'})))
  const latest={revision:service.view().revision,captureId:shot3.id}
  await assert.rejects(service.submit('accept',{...latest,taskId:task.id}),/设计基线/)
  await assert.rejects(service.submit('feedback',{...latest,comment:'再次修改'}),/设计基线/)
  await assert.rejects(service.retest(task.id,paths,expect),/设计基线/)
})
test('页面标识更新仍可能是旧界面，核对业务结果与实际元素文案',()=>{
  const e=expectedText('#cta','查看场次')
  for(const v of ['--project','#cta;ls','../x','body button']) assert.throws(()=>expectedText(v,'文字'))
  const result={ok:true,tool:'automation_element_action',result:'查看场次'}
  for(const patch of [{ok:false},{tool:'other'},{result:'选课'},{result:{success:true}}])
    assert.throws(()=>checkText(JSON.stringify({...result,...patch}),e))
  assert.equal(checkText(JSON.stringify(result),e),e.text)
})

test('草稿跨重启保留文字、未完成网址及图片，不能污染正式偏好、丢弃旧基线或越过确认',t=>{
  const {store,save,workspace,cwd}=fixture(t)
  save(skip)
  const proposed=store.propose(draft(store))
  const confirm=approve(proposed)
  const {revision}=proposed
  const write={workspace,revision,draftId:null,input:{...input,notes:'  未提交的调整  ',
    references:[input.references[0],{...input.references[1],file:null,name:'',url:'https:/' }]}}
  const result=store.submit('draft',write)
  assert.equal(result.revision,revision)
  assert.deepEqual(result.input,proposed.input)
  const resumed=designStore(cwd)
  assert.equal(resumed.view().draft.values.notes,write.input.notes)
  assert.equal(resumed.view().draft.references[1].url,'https:/')
  assert.equal(resumed.handoff().hasDraft,true)
  assert.ok(!('draft' in resumed.handoff()))
  assert.deepEqual(resumed.image(result.draft.references[0].id).bytes,pixel)
  assert.throws(()=>resumed.submit('confirm',confirm),/草稿/)
  assert.throws(()=>resumed.submit('draft',write),/草稿/)
  assert.throws(()=>save(skip,revision),/草稿/)
  const id=result.draft.references[0].id
  const next={workspace,revision,draftId:result.draft.id,input:{...input,references:[{...input.references[0],file:null,id}]}}
  const stored=resumed.submit('draft',next)
  assert.equal(stored.draft.references[0].id,id)
  assert.throws(()=>resumed.submit('discard',{workspace,revision,draftId:result.draft.id}))
  const saved=resumed.submit('save',{...next,draftId:stored.draft.id})
  assert.equal(saved.draft,undefined)
  assert.equal(saved.proposal,null)
  assert.equal(saved.input.references[0].id,id)
  assert.deepEqual(resumed.image(id).bytes,pixel)
})
test('首次编辑也可恢复，放弃草稿只清理临时图片',t=>{
  const {store,cwd,workspace}=fixture(t)
  const a=store.submit('draft',{workspace,revision:0,draftId:null,input})
  const b=designStore(cwd)
  assert.equal(b.view().input,null)
  const file=b.image(a.draft.references[0].id).file
  b.submit('discard',{workspace,revision:0,draftId:a.draft.id})
  assert.equal(fs.existsSync(file),false)
  assert.ok(!b.view().draft)
  assert.equal(b.submit('save',{workspace,revision:0,input:skip}).revision,1)
})
test('项目类型、功能、角色、支付变更使提案过期，预算变化不影响审批',t=>{
  for(const change of [{project_kind:'预约服务'},{features:'新增预约'},{roles:'店主'},{payment:'在线全额付款'},{budget_min:'500'}]){
    const {store,save,cwd}=fixture(t)
    save(skip)
    const p=draft(store)
    const proposed=store.propose(p)
    const intake=projectStore(cwd)
    const {revision,values}=intake.view()
    intake.save({confirm:true,revision,values:{...values,...change}})
    const stale=!change.budget_min
    assert.equal(store.view().stale,stale)
    if(stale){
      assert.throws(()=>store.submit('confirm',approve(proposed)),/过期/)
      assert.throws(()=>store.propose({...p,revision:proposed.revision}),/需求/)
      assert.equal(store.view().baseline,null)
      const renewed=store.propose(draft(store))
      const base=store.submit('confirm',approve(renewed)).baseline
      assert.equal(base.requirements,store.view().requirements)
      intake.save({confirm:true,revision:intake.view().revision,values})
      assert.equal(store.view().baselineStale,true)
      assert.equal(store.baseline(),null)
      assert.equal(store.handoff().historicalBaseline.id,base.id)
      assert.ok(fs.existsSync(base.file))
    }else assert.ok(store.submit('confirm',approve(proposed)).baseline)
  }
})
test('禁止项和提案逐一对照，冲突不能确认，不把无照片和禁止项本身误判为使用照片',t=>{
  const {store,save}=fixture(t)
  save({...skip,skip:false,avoid:'不使用照片、渐变'})
  const p=draft(store)
  p.directions[0].spec.layout='上方甲色特写与小店名'
  p.directions[1].spec.style='无照片的黑白日程表'
  p.directions[1].spec.avoid='避免照片和渐变'
  const v=store.propose(p)
  assert.match(v.checks[0][0],/特写/)
  assert.deepEqual(v.checks[1],[])
  assert.throws(()=>store.submit('confirm',approve(v)),/冲突/)
  assert.equal(store.submit('confirm',{...approve(v),choice:1}).baseline.name,'方向 1')
})
test('方案可以附当前工程截图，过期或伪造图片不能用来确认',async t=>{
  const {cwd,save}=fixture(t)
  save()
  const page=addApp(cwd), studio=designStore(cwd)
  const service=review(cwd,{capability:()=>({available:true}),capture:async()=>({bytes:pixel,
    width:1,height:1,title:'测试',time:new Date().toISOString(),pageId:1})})
  const shot=await service.submit('capture',{revision:0,project:service.view().project,page,confirmed:true})
  const p=draft(studio)
  p.directions[0].captureId='../test.png'
  assert.throws(()=>studio.propose(p))
  p.directions[0].captureId=shot.id
  const v=studio.propose(p)
  assert.deepEqual(studio.preview(shot.id),pixel)
  assert.equal(v.proposal.directions[0].preview.sha256,shot.sha256)
  fs.appendFileSync(path.join(cwd,page+'.wxml'),'changed')
  assert.match(studio.view().checks[0][0],/源码/)
  assert.throws(()=>studio.submit('confirm',approve(v)),/过期/)
})
test('未绑定需求的早期候选方案保留供查阅，不能确认；旧的明确确认记录保持可读',async t=>{
  const {store,save,index,cwd}=fixture(t)
  save(skip)
  const v=store.propose(draft(store))
  const data=JSON.parse(fs.readFileSync(index))
  delete data.proposal.requirements
  delete data.proposal.workspace
  fs.writeFileSync(index,JSON.stringify(data))
  const other=designStore(cwd)
  assert.equal(other.view().stale,true)
  assert.equal(other.view().proposal.id,v.proposal.id)
  assert.throws(()=>other.submit('confirm',approve(v)),/过期/)
  const fresh=other.propose(draft(other))
  const b=other.submit('confirm',approve(fresh)).baseline
  const {createHash}=await import('node:crypto')
  const record=JSON.parse(fs.readFileSync(b.file))
  delete record.requirements
  const raw=JSON.stringify(record)
  fs.writeFileSync(b.file,raw)
  const legacy=JSON.parse(fs.readFileSync(index))
  legacy.approved.sha256=createHash('sha256').update(raw).digest('hex')
  fs.writeFileSync(index,JSON.stringify(legacy))
  assert.equal(designStore(cwd).baseline(),null)
  assert.equal(designStore(cwd).handoff().historicalBaseline.id,b.id)
})

// Model a host updating its own state.json after the Mini Program exists.
// Never initialize an existing code directory to simulate a requirements change.
async function appointment(t) {
  const {cwd}=fixture(t)
  const intake=projectStore(cwd)
  const {revision,values}=intake.view()
  const record=intake.save({revision,confirm:true,values:{...values,project_name:'美甲',project_kind:'预约服务',features:'选择时段'}})
  const nail=fs.readFileSync(record.file)
  intake.save({revision:record.revision,confirm:true,values:{...values,features:'课程报名'}})
  const art=fs.readFileSync(record.file)
  const change=()=>fs.writeFileSync(record.file,art)
  fs.writeFileSync(record.file,nail)
  const page=addApp(cwd)
  const d=designStore(cwd)
  d.submit('save',{workspace:d.view().workspace,revision:0,input:skip})
  const adapter={capability:()=>({available:true}),capture:async (cwd,page,expected)=>({
    bytes:pixel,width:1,height:1,title:'单测',pageId:1,verifiedText:expected?.text})}
  const service=review(cwd,adapter)
  const capture=()=>service.submit('capture',{revision:service.view().revision,project:service.view().project,page,confirmed:true})
  const shot=await capture()
  const feedback=()=>service.submit('feedback',{captureId:shot.id,revision:service.view().revision,comment:'仅把按钮文字改为「到店」'})
  const file=page+'.wxml', edit=text=>fs.writeFileSync(path.join(cwd,file),text)
  return {cwd,page,change,d,service,capture,adapter,shot,feedback,file,edit}
}

test('无基线的美甲转画室，保留原图并阻断挂图、旧提案、待领取和再次反馈',async t=>{
  const {d,service,change,shot,feedback}=await appointment(t)
  const proposal=draft(d)
  proposal.directions[0].captureId=shot.id
  const prior=d.propose(proposal)
  const task=await feedback()
  assert.equal(shot.design,null)
  assert.equal(task.requirements,prior.proposal.requirements)
  assert.equal(task.workspace,prior.workspace)
  change()
  assert.match(service.view().captures[0].stale,/需求/)
  assert.match(service.view().tasks[0].stale,/需求/)
  assert.deepEqual(service.image(shot.id),pixel)
  assert.throws(()=>service.claim(task.id),/需求/)
  assert.throws(()=>d.submit('confirm',approve(prior)),/过期/)
  const next=draft(d)
  next.directions[0].captureId=shot.id
  assert.throws(()=>d.propose(next),/过期/)
  await service.submit('withdraw',{revision:2,taskId:task.id})
  await assert.rejects(feedback(),/需求/)
  assert.throws(()=>service.claim(task.id))
  assert.equal(service.view().tasks.length,1)
})

test('版本变更阻断执行前检查、处理中复测和取图落盘',async t=>{
  const {service,feedback,change,file}=await appointment(t)
  const task=await feedback()
  service.claim(task.id)
  change()
  assert.throws(()=>service.checkClaim(task.id),/需求/)
  await assert.rejects(service.retest(task.id,[file]),/需求/)
  await service.submit('withdraw',{revision:3,taskId:task.id})
  const second=await appointment(t)
  const original=second.adapter.capture
  second.adapter.capture=(...args)=>{second.change();return original(...args)}
  await assert.rejects(second.capture(),/需求/)
  assert.equal(second.service.view().captures.length,1)
})

test('暂停时检查需求、状态、代码及重复恢复，禁用普通领取和复测旁路',async t=>{
  const {service,feedback,edit,change,file}=await appointment(t)
  const {id}=await feedback()
  service.claim(id)
  service.suspend(id)
  assert.ok(service.view().tasks[0].canResume)
  assert.throws(()=>service.claim(id))
  await assert.rejects(service.retest(id,[file]),/显式恢复/)
  edit('<button id="cta">未授权</button>')
  assert.throws(()=>service.resume(id),/源码/)
  assert.equal(service.view().tasks[0].canResume,false)
  edit('<button id="cta">选课</button>')
  assert.equal(service.resume(id).task.status,'in_progress')
  assert.throws(()=>service.resume(id))
  service.suspend(id)
  change()
  assert.throws(()=>service.resume(id),/需求/)
  assert.match(service.view().tasks[0].recovery,/撤回/)
})

test('无引号的明确按钮文案不可由错误的源码或 Agent 预期反向指定',async t=>{
  const {service,shot,file,edit}=await appointment(t)
  const task=await service.submit('feedback',{captureId:shot.id,revision:service.view().revision,
    comment:'把底部预约按钮文案改成确认预约，其他样式保持不变。'})
  service.claim(task.id,'#cta')
  edit('<button id="cta">取消预约</button>')
  await assert.rejects(service.retest(task.id,[file]),/指定/)
  await assert.rejects(service.retest(task.id,[file],{selector:'#cta',text:'取消预约'}),/指定/)
  assert.equal(service.view().tasks[0].status,'blocked')
  assert.equal(service.view().captures.length,1)
  edit('<button id="cta">确认预约</button>')
  const after=await service.retest(task.id,[file])
  assert.equal(after.verifiedText.text,'确认预约')
  await service.submit('accept',{revision:service.view().revision,taskId:task.id,captureId:after.id})
  assert.equal(service.view().tasks[0].status,'accepted')
})

test('同一 WXML 改字夹带颜色、改错文案均暂停，修正后结果绑定版本，过期不可确认',async t=>{
  const {d,service,feedback,edit,change,file,shot}=await appointment(t)
  const task=await feedback()
  const {scope}=service.claim(task.id,'#cta').task
  assert.equal(scope.previous,'选课')
  assert.equal(scope.selector,'#cta')
  edit('<view style="color:blue">标题</view><button id="cta">到店</button>')
  await assert.rejects(service.retest(task.id,[file]),/范围/)
  const failed=service.view().tasks[0]
  assert.equal(failed.status,'blocked')
  assert.equal(failed.failures[0].report.lines[0].line,1)
  assert.equal(service.view().captures.length,1)
  assert.throws(()=>service.resume(task.id))
  edit('<button id="cta">错误文案</button>')
  await assert.rejects(service.retest(task.id,[file]),/指定/)
  edit('<button id="cta">到店</button>')
  const after=await service.retest(task.id,[file])
  const {result}=service.view().tasks[0]
  assert.equal(result.requirements,d.view().requirements)
  assert.equal(result.source,after.source)
  assert.equal(result.project,shot.project)
  assert.equal(result.sha256,after.sha256)
  assert.equal(result.report.target.text,'到店')
  assert.match(service.view().captures[0].stale,/源码/)
  assert.equal(service.view().captures[1].stale,'')
  change()
  await assert.rejects(service.submit('accept',{revision:service.view().revision,taskId:task.id,captureId:after.id}),/需求/)
})

test('旧预览仅供查阅，反馈草稿按截图隔离，提交后清理且防止过期窗口覆盖',async t=>{
  const {service,shot,change,cwd,adapter,capture}=await appointment(t)
  const request={revision:1,draftId:null,captureId:shot.id,comment:'反馈草稿'}
  const draft=await service.submit('draft',request)
  assert.equal(review(cwd,adapter).view().draft.comment,request.comment)
  await assert.rejects(service.submit('draft',request),/草稿/)
  await assert.rejects(service.submit('feedback',request),/草稿/)
  assert.equal(service.view().tasks.length,0)
  const task=await service.submit('feedback',{...request,draftId:draft.id})
  assert.equal(service.view().draft,null)
  await service.submit('withdraw',{revision:2,taskId:task.id})
  await service.submit('draft',{...request,revision:3})
  await capture()
  assert.equal(service.view().draft,null)
  const latest=service.view().captures.at(-1)
  await service.submit('draft',{...request,revision:4,captureId:latest.id})
  change()
  assert.equal(service.view().draft,null)
  const raw=JSON.parse(fs.readFileSync(service.view().index))
  delete raw.captures.at(-1).requirements
  fs.writeFileSync(service.view().index,JSON.stringify(raw))
  assert.match(service.view().captures.at(-1).stale,/缺少/)
  assert.deepEqual(service.image(latest.id),pixel)
})

test('跨业务版本只提供可参考的风格，旧偏好和草稿均不作为当前输入',t=>{
  const {store,save,cwd,workspace}=fixture(t)
  const v=save()
  const payload={workspace,revision:v.revision,draftId:null,requirements:v.requirements,input:skip}
  store.submit('draft',payload)
  const intake=projectStore(cwd)
  const {revision,values}=intake.view()
  intake.save({revision,confirm:true,values:{...values,features:'选课'}})
  assert.equal(store.view().draft,undefined)
  assert.deepEqual(store.handoff().reusableStyles,input.styles)
  assert.equal(store.handoff().input,null)
  assert.throws(()=>store.submit('draft',payload),/需求/)
  assert.throws(()=>store.propose(draft(store)),/需求/)
  const updated=store.submit('save',{...payload,requirements:store.view().requirements})
  assert.equal(updated.input.skip,true)
  assert.ok(store.propose(draft(store)).proposal)
})

test('仅变更外部需求基线版本，旧提案、旧截图与未提交的意见均不得复用',async t=>{
  const {d,service,cwd,shot}=await appointment(t)
  const p=draft(d)
  p.directions[0].captureId=shot.id
  const prior=d.propose(p)
  await service.submit('draft',{revision:1,captureId:shot.id,draftId:null,comment:'原项目意见'})
  const file=path.join(cwd,'.peach-miniapp','state.json')
  const state=JSON.parse(fs.readFileSync(file))
  state.confirmed_baselines.requirements='画室课程 v2'
  fs.writeFileSync(file,JSON.stringify(state))
  assert.ok(d.view().stale)
  assert.equal(service.view().draft,null)
  assert.throws(()=>d.submit('confirm',approve(prior)),/过期/)
  const next=draft(d)
  next.directions[0].captureId=shot.id
  assert.throws(()=>d.propose(next),/过期/)
})

test('只改按键文字也须保护标题，多类名与背景色不干扰标题色检查',async t=>{
  const {d,service,edit,capture,file}=await appointment(t)
  const p=draft(d)
  p.directions[0].spec.primary='标题须为深可可 #392C29'
  d.submit('confirm',approve(d.propose(p)))
  const markup=(color,text)=>'<view class="row page-title" style="background-color:#FFFFFF;color:'+color+'">标题</view><button id="cta">'+text+'</button>'
  edit(markup('#392C29','旧字'))
  const shot=await capture()
  const task=await service.submit('feedback',{revision:2,captureId:shot.id,comment:'只修改按键文字为「新字」，标题颜色不要动'})
  service.claim(task.id)
  edit(markup('#0057B8','新字'))
  await assert.rejects(service.retest(task.id,[file],expectedText('#cta','新字')),/标题颜色.*0057B8.*392C29/)
  assert.equal(service.view().tasks[0].status,'blocked')
  assert.equal(service.view().captures.length,2)
  edit(markup('#392C29','新字')+'<!-- 额外改动 -->')
  await assert.rejects(service.retest(task.id,[file]),/范围/)
  edit(markup('#392C29','新字'))
  await service.retest(task.id,[file])
  assert.equal(service.view().tasks[0].status,'awaiting_human_review')
})
