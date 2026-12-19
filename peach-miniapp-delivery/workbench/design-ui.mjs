import {sketch} from './design-visual.mjs'
import {styles,aspects,preferences,refFields,labels,maxImage,maxTotal,maxPixels,maxRefs} from './design-schema.mjs'

const $=id=>document.getElementById(id)
const key=location.hash.slice(1)
const el=(tag,value='',cls='')=>{
  const node=document.createElement(tag)
  node.className=cls
  node.textContent=value
  return node
}
function button(title,action,cls='light'){
  const b=el('button',title,cls)
  b.type='button'
  b.onclick=action
  return b
}
function error(message=''){
  $('error').hidden=!message
  $('error').textContent=message
  if(message) $('error').scrollIntoView({block:'nearest'})
}
async function api(route='',payload){
  const headers={Authorization:'Bearer '+key}
  if(payload) headers['Content-Type']='application/json'
  const body=payload?JSON.stringify(payload):undefined
  const response=await fetch('/api/design'+route,{method:payload?'POST':'GET',headers,body,
    keepalive:route==='/draft' && new Blob([body]).size<60000}).catch(()=>{throw new Error('请在原工程重新启动本机服务。')})
  if(!response.ok) throw new Error((await response.json()).error)
  return route.startsWith('/image/') || route.startsWith('/preview/')?response.blob():response.json()
}
let state,refs=[],busy=false,current
let dirty=false, saving, loading=false, changedElsewhere=false
const pending=()=>dirty || !!saving || !!state?.draft
function status(text){
  $('pending').hidden=!pending()
  $('resume').hidden=current==='edit'
  $('draftStatus').textContent=text || (dirty?'草稿尚未保存，请暂留本页。':'草稿已保存在本机，提交偏好后才能确认新方案。')
}
function edit(){
  if(!state || loading) return
  dirty=true
  status('正在保存本机草稿…')
  void flush()
}
async function persist(){
  while(dirty){
    dirty=false
    const rows=refs.slice()
    try{
      const next=await api('/draft',{workspace:state.workspace,revision:state.revision,
        requirements:state.requirements,draftId:state.draft?.id??null,input:collect(false)})
      rows.forEach((r,i)=>{r.id=next.draft.references[i].id;r.file=null})
      state.draft=next.draft
    }catch(e){
      // A proposal may arrive while typing. Retry only when the form and draft
      // are untouched by other editors. Never reset controls from a poll.
      if(e.message.includes('设计记录已变化')){
        const updated=await api().catch(()=>null)
        if(updated && updated.requirements===state.requirements && updated.revision!==state.revision &&
          updated.input?.savedAt===state.input?.savedAt && updated.draft?.id===state.draft?.id){
          state=updated
          $('locked').disabled=!updated.baseline
          locked()
          dirty=true
          continue
        }
      }
      dirty=true
      error('草稿未能保存。'+e.message)
      return false
    }
  }
  return true
}
function flush(){
  if(saving) return saving
  if(!dirty) return Promise.resolve(true)
  saving=persist().finally(()=>{saving=null;status()})
  return saving
}
window.addEventListener('beforeunload',e=>{
  if(dirty || saving || loading){e.preventDefault();e.returnValue=true}
})
const panels={edit:'editor',review:'results',locked:'baseline'}
function show(id){
  current=id
  status()
  for(const [key,value] of Object.entries(panels)){
    $(value).hidden=key!==id
    if(id===key) $(key).setAttribute('aria-current','step')
    else $(key).removeAttribute('aria-current')
  }
  error()
  window.scrollTo(0,0)
}
function field(box,label,placeholder,value='',max=600){
  const holder=el('label',label,'field')
  const control=el(max===600?'textarea':'input')
  control.value=value
  control.placeholder=placeholder
  control.maxLength=max
  if(max===600) control.rows=2
  holder.append(control)
  box.append(holder)
  return control
}
function choices(id,items,selected=[]){
  $(id).replaceChildren(...items.map(value=>{
    const b=button(value,()=>{
      b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'))
      edit()
    },'pill')
    b.setAttribute('aria-pressed',String(selected.includes(value)))
    return b
  }))
}
const selected=id=>Array.from($(id).querySelectorAll('[aria-pressed=true]'),b=>b.textContent)
function count(){
  $('total').textContent=refs.length+' / '+maxRefs
  $('add').disabled=$('files').disabled=refs.length>=maxRefs
  refs.forEach((r,i)=>{r.heading.textContent='参考 '+(i+1)})
}
function reference(data={},blob=null,file=null){
  if(refs.length>=maxRefs) throw new Error('最多保存 6 份参考。')
  const box=el('article'), row=el('div','','row'), heading=el('h3')
  const ref={id:data.id??null,heading,file,size:blob?.size||0,controls:{}}
  row.append(heading)
  if(blob) row.append(el('small',Math.ceil(blob.size/1024)+' KiB'))
  row.append(button('移除',()=>{
    box.remove()
    if(ref.url) URL.revokeObjectURL(ref.url)
    refs=refs.filter(r=>r!==ref)
    count()
    edit()
  }))
  box.append(row)
  if(blob){
    ref.url=URL.createObjectURL(blob)
    const img=el('img')
    img.src=ref.url
    img.alt='本地参考图'
    box.append(img)
  }
  for(const [k,hint,max] of [['name','小程序或页面名称',120],['url','https://…',1000],
    ['likes','喜欢哪些细节？'],['dislikes','哪些只作对照，不要采用？']])
    ref.controls[k]=field(box,refFields[k],hint,data[k],max)
  refs.push(ref)
  $('refs').append(box)
  count()
}
const encode=file=>new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(reader.result.split(',')[1])
  reader.onerror=()=>reject(new Error('无法读取图片，请重新选择。'))
  reader.readAsDataURL(file)
})
function block(value){
  busy=value
  for(const id of ['editor','results','baseline','edit','review','locked']) $(id).inert=value
}
async function upload(files){
  if(busy || !files.length) return
  block(true)
  loading=true
  error()
  try {
    if(files.length+refs.length>maxRefs) throw new Error('最多保存 6 份参考。')
    let total=refs.reduce((n,r)=>n+r.size,0)
    const ready=[]
    for(const f of files){
      total+=f.size
      if(!f.size || f.size>maxImage || total>maxTotal ||
        !(f.type==='image/png' && /\.png$/i.test(f.name) || f.type==='image/jpeg' && /\.jpe?g$/i.test(f.name)))
        throw new Error('请选择 PNG 或 JPEG。每张不超过 4 MiB，合计不超过 12 MiB。')
      const url=URL.createObjectURL(f)
      try {
        const image=new Image()
        image.src=url
        await image.decode().catch(()=>{throw new Error('图片解码失败，请检查文件。')})
        if(image.naturalWidth*image.naturalHeight>maxPixels) throw new Error('单张图片最多 2000 万像素。')
      } finally { URL.revokeObjectURL(url) }
      ready.push([{},f,{name:f.name,type:f.type,base64:await encode(f)}])
    }
    for(const entry of ready) reference(...entry)
    loading=false
    edit()
  } catch(e){error(e.message)}
  finally {loading=false;block(false)}
}
function editor(input){
  for(const ref of refs) if(ref.url) URL.revokeObjectURL(ref.url)
  refs=[]
  $('refs').replaceChildren()
  $('words').replaceChildren()
  const values=state.draft?.values || (state.inputStale?{styles:input?.confirmed.styles}:input?.confirmed)||{}
  choices('styles',styles,values.styles)
  choices('focus',aspects,values.focus)
  for(const [k,hint] of Object.entries({likes:'例如，大留白、重点清晰',dislikes:'例如，花哨渐变、密集卡片',
      avoid:'明确不能出现的元素，留空表示待核对',notes:'字体、品牌要求，或其他想法'})){
    field($('words'),preferences[k],hint,values[k]).id=k
  }
  count()
  $('tip').textContent=state.inputStale || state.draftStale ?
    '需求已变化。旧草稿与业务资料仅供历史查阅，仅风格可作参考，请核对后重新保存。':state.baseline?'保存偏好不会更改已确认的基线。':'没有参考？让助手根据业务提供 2–3 个方向。'
}
function rows(values,names){
  const dl=el('dl')
  for(const [key,label] of Object.entries(names)){
    const value=values[key]
    dl.append(el('dt',label),el('dd',Array.isArray(value)?value.join('、'):value || '未指定'))
  }
  return dl
}
function preferencesView(input){
  const panel=el('details')
  panel.append(el('summary','你保存的偏好 · '+input.references.length+' 份参考'),rows(input.confirmed,preferences))
  input.references.forEach((ref,i)=>{
    panel.append(el('h3','参考 '+(i+1)+(ref.image?' · 已附图':'')),rows(ref,refFields))
  })
  return panel
}
function analysis(box,input,p){
  box.append(el('h3','助手分析'),el('p',p.summary))
  for(const obs of p.observations){
    const index=input.references.findIndex(r=>r.id===obs.ref)
    const title='参考 '+(index+1)+(obs.kind==='url'?' · 网址':' · 图片')
    const read=obs.status==='read'
    box.append(el('p',title+(read?' · 已读取':' · 无法读取')+'\n'+obs.detail,read?'note':'note warn'))
  }
  if(p.unknown.length) box.append(el('h3','仍待核实'),el('p',p.unknown.join('\n'),'note warn'))
  if(input.confirmed.avoid) box.append(el('p','你明确禁止的元素 · '+input.confirmed.avoid,'note warn'))
}
function results(){
  const box=$('results')
  box.replaceChildren()
  const {proposal:p,input,baseline}=state
  if(!input) return
  if(state.inputStale) box.append(el('p','偏好来自旧需求，请重新核对并保存后再生成方案。','note warn'))
  if(!p && !state.baselineStale && baseline?.preferences.savedAt===input.savedAt){
    box.append(el('h2','本轮方案已确认'),el('p','局部修改可直接在预览中反馈。需要整体改版时，请先和助手核对影响范围。','muted'),
      button('查看当前基线',()=>show('locked')))
    return
  }
  if(!p){
    const prompt='请读取当前工程的设计参考，按实际可读资料分析偏好，'+
      (input.references.length?'':'结合业务给出 2–3 种不同方向，')+
      '用 --design --propose 提交方案。'+(baseline?'请先说明对当前基线的影响。':'')
    box.append(el('h2',input.skip?'已跳过参考':'参考偏好已保存'),preferencesView(input),
      el('p','把下面这段话发回原对话。工作台会在助手提交后展示方案。','muted'),
      el('p',prompt,'note'),button('复制接续提示',async e=>{
        const b=e.currentTarget
        try {await navigator.clipboard.writeText(prompt);b.textContent='已复制'}
        catch {b.textContent='请手动复制上方文字'}
      }),button('刷新方案',refresh))
    return
  }
  box.append(el('h2','选择设计方案'),el('p','先看效果，再选方案。示意图展示配色与布局，示例文案不代表已确认需求。','muted'),preferencesView(input))
  if(state.stale) box.append(el('p','此方案已过期或缺少需求版本，仅供参考。请让助手按当前项目档案重新生成。','note warn'))
  else box.append(el('small','需求版本 · '+p.requirements.slice(0,10)))
  analysis(box,input,p)
  if(baseline) box.append(el('h3','变更影响 · 当前第 '+baseline.version+' 版'),el('p',p.impact,'note warn'))
  let choice
  const confirm=button('确认并保存设计基线',()=>send('confirm',{proposalId:p.id,choice,confirm:agree.checked,replace:!!baseline}),'primary')
  confirm.disabled=true
  const agreement=el('label','','approval'), agree=el('input')
  agree.type='checkbox'
  agree.disabled=true
  agree.onchange=()=>{confirm.disabled=!agree.checked || choice===undefined || pending() || changedElsewhere}
  agreement.append(agree,el('span',baseline?'已核对影响范围，同意采用所选方案，替换当前设计基线。':'我已核对所选方案及禁止项，确认将其作为设计基线。'))
  const grid=el('div','','designGrid')
  box.append(grid)
  p.directions.forEach((direction,i)=>{
    const card=el('label','','selection'), radio=el('input'), body=el('div')
    radio.type='radio'
    radio.name='choice'
    radio.setAttribute('aria-label',direction.name)
    const issues=state.checks[i]
    const disabled=state.stale || issues.length>0 || pending() || changedElsewhere
    radio.disabled=disabled
    radio.onchange=()=>{choice=i;agree.disabled=false;agree.checked=false;confirm.disabled=true}
    const heading=el('div','','pick')
    heading.append(radio,el('strong',direction.name))
    body.append(heading)
    const visual=el('div','','visual')
    if(direction.preview){
      const shot=direction.preview
      const img=el('img')
      img.alt=direction.name+' · 微信模拟器截图'
      visual.append(img)
      radio.disabled=true
      api('/preview/'+shot.id).then(async blob=>{
        const url=URL.createObjectURL(blob)
        try{
          img.src=url
          await img.decode()
          radio.disabled=disabled
        }finally{URL.revokeObjectURL(url)}
      }).catch(()=>visual.replaceChildren(el('p','无法读取原图，请重新取图。','note warn')))
      body.append(visual,el('small','微信模拟器 · '+({'normal':'正常可约','full':'全天满约'}[shot.scene]||'初始状态')+' · '+shot.source.slice(0,8)))
    }else{
      visual.append(sketch(direction))
      body.append(visual,el('small','设计示意 · 非模拟器截图'))
    }
    body.append(el('p',direction.reason,'muted'))
    for(const reason of issues) body.append(el('p','暂不能确认。'+reason,'note warn'))
    card.append(body)
    const wrapper=el('article'),details=el('details')
    details.append(el('summary','查看完整设计规范'),rows(direction.spec,labels))
    wrapper.append(card)
    if(direction.preview) wrapper.append(button('放大模拟器截图',async()=>{
      try{
        const url=URL.createObjectURL(await api('/preview/'+direction.preview.id))
        $('zoomImage').src=url
        $('zoom').onclose=()=>URL.revokeObjectURL(url)
        $('zoom').showModal()
      }catch(e){error(e.message)}
    }))
    wrapper.append(details)
    grid.append(wrapper)
  })
  box.append(button('调整偏好或补充修改意见',()=>{show('edit');$('notes').focus()}),
    el('p','如需保留原偏好，可直接请助手修改方案。提交新偏好后需重新生成方案。','muted'),agreement,confirm)
}
function locked(){
  const b=state.baseline, box=$('baseline')
  box.replaceChildren()
  if(!b) return
  const success=el('div',(state.baselineStale?'历史基线 · 需求已变化，请重新确认 · 第 ':'已确认 · 设计基线第 ')+b.version+' 版','success')
  success.append(el('code',b.file))
  box.append(success,el('h2',b.name),el('p',b.reason,'muted'),rows(b.spec,labels),preferencesView(b.preferences))
  analysis(box,b.preferences,b.analysis)
  if(state.baselineStale) return
  box.append(el('p','请回到原对话，让助手先读取这份基线，再按确认范围开发。局部调整可在真实预览中提交。','note'))
}
async function render(next,tab){
  state=next
  changedElsewhere=false
  $('project').textContent=state.root
  $('locked').disabled=!next.baseline
  $('review').disabled=!next.input
  editor(next.input)
  for(const r of next.draft?.references||(next.inputStale?[]:next.input?.references)||[]) reference(r,r.image?await api('/image/'+r.id):null)
  results()
  locked()
  show(tab || (next.draft||next.inputStale||next.draftStale?'edit':next.proposal?'review':next.baseline && next.baseline.preferences.savedAt===next.input.savedAt?'locked':next.input?'review':'edit'))
}
async function send(action,payload){
  if(busy) return
  block(true)
  try {
    if(!await flush()) return
    if(action==='confirm' && (pending() || changedElsewhere)) return error('请先核对偏好草稿。')
    const next=await api('/'+action,{workspace:state.workspace,revision:state.revision,
      ...(action==='confirm'?{}:{requirements:state.requirements,draftId:state.draft?.id??null}),...payload})
    await render(next,action==='save'?'review':action==='discard'?'edit':'locked')
  } catch(e){error(e.message)}
  finally {block(false)}
}
async function refresh(){
  if(busy || !state || !['review','locked'].includes(current)) return
  const version=state.revision
  try {
    const next=await api()
    if(!busy && !saving && !dirty && next.requirements!==state.requirements){
      await render(next,'edit')
      return
    }
    if(!busy && !saving && !dirty && current==='locked' && state.revision===version){
      if(next.requirements!==state.requirements || next.revision!==version){
        if(next.draft?.id!==state.draft?.id || next.input?.savedAt!==state.input?.savedAt)
          return error('偏好已变化，请重新载入查看。')
        state=next
        locked()
        results()
      }
      return
    }
    if(!busy && !saving && !dirty && current==='review' && state.revision===version){
      if(next.draft?.id!==state.draft?.id || next.input?.savedAt!==state.input?.savedAt){
        changedElsewhere=true
        results()
        return error('其他窗口修改了偏好或草稿，请重新载入后核对。')
      }
      if(next.revision===version && next.requirements===state.requirements &&
        JSON.stringify(next.checks)===JSON.stringify(state.checks)) return
      state=next
      $('locked').disabled=!next.baseline
      results()
      locked()
      show(next.proposal||!next.baseline?'review':'locked')
    }
  } catch(e){error(e.message)}
}
function collect(skip){
  const input={styles:selected('styles'),focus:selected('focus'),skip,
    references:refs.map(r=>({id:r.id,file:r.file,...Object.fromEntries(Object.entries(r.controls).map(([k,v])=>[k,v.value]))}))}
  for(const field of ['likes','dislikes','avoid','notes']) input[field]=$(field).value
  return input
}
async function save(skip){
  if(busy || !await flush()) return
  const input=collect(skip)
  if(skip && (refs.length || Object.keys(preferences).some(k=>input[k].length)))
    return error('页面中有参考或偏好，请保存偏好，或清空后再跳过。')
  if(!skip && !refs.length && !Object.keys(preferences).some(k=>input[k].length))
    return error('没有参考或偏好时，可点击「跳过参考」。')
  if(state.proposal && !confirm('重新保存会清除待确认方案。已确认的设计基线不变，继续吗？')) return
  send('save',{input})
}
$('closeZoom').onclick=()=>$('zoom').close()
$('help').onclick=()=>$('guide').showModal()
$('back').hidden=location.search!=='?from=preview'
$('back').onclick=async()=>{if(!busy && await flush()) location.href='/'+location.hash}
$('files').onchange=e=>{upload([...e.target.files]);e.target.value=''}
$('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('over')}
$('drop').ondragleave=()=>$('drop').classList.remove('over')
$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');upload([...e.dataTransfer.files])}
$('editor').addEventListener('input',e=>{if(e.target!==$('files')) edit()})
$('add').onclick=()=>{reference();edit()}
$('resume').onclick=()=>show('edit')
$('discard').onclick=()=>{
  if(confirm('放弃本机草稿并恢复已提交的偏好？')) send('discard',{})
}
$('save').onclick=()=>save(false)
$('skip').onclick=()=>save(true)
for(const id of Object.keys(panels)) $(id).onclick=async()=>{
  if(busy || !await flush()) return
  if(id==='review') results()
  show(id)
  if(id==='review') refresh()
}
try {
  block(true)
  await render(await api())
  setInterval(()=>{if(!document.hidden) refresh()},3500)
  window.addEventListener('pageshow',event=>{if(event.persisted && !pending()) location.reload()})
} catch(e){error(e.message)}
finally {block(false)}
