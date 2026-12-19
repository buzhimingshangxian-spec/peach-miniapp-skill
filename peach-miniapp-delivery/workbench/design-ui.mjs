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
  const response=await fetch('/api/design'+route,{method:payload?'POST':'GET',headers,
    body:payload?JSON.stringify(payload):undefined}).catch(()=>{throw new Error('请在原工程重新启动本机服务。')})
  if(!response.ok) throw new Error((await response.json()).error)
  return route.startsWith('/image/')?response.blob():response.json()
}
let state,refs=[],busy=false,current
const panels={edit:'editor',review:'results',locked:'baseline'}
function show(id){
  current=id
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
    const b=button(value,()=>b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true')),'pill')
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
  } catch(e){error(e.message)}
  finally {block(false)}
}
function editor(input){
  for(const ref of refs) if(ref.url) URL.revokeObjectURL(ref.url)
  refs=[]
  $('refs').replaceChildren()
  $('words').replaceChildren()
  const values=input?.confirmed||{}
  choices('styles',styles,values.styles)
  choices('focus',aspects,values.focus)
  for(const [k,hint] of Object.entries({likes:'例如，大留白、重点清晰',dislikes:'例如，花哨渐变、密集卡片',
      avoid:'明确不能出现的元素，留空表示待核对',notes:'字体、品牌要求，或其他想法'})){
    field($('words'),preferences[k],hint,values[k]).id=k
  }
  count()
  $('tip').textContent=state.baseline?'保存偏好不会更改已确认的基线。':'没有参考？让助手根据业务提供 2–3 个方向。'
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
  if(!p && baseline?.preferences.savedAt===input.savedAt){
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
  box.append(el('h2','选择设计方案'),el('p','以下为助手建议。选择并确认后才会保存为正式基线。','muted'),preferencesView(input))
  analysis(box,input,p)
  if(baseline) box.append(el('h3','变更影响 · 当前第 '+baseline.version+' 版'),el('p',p.impact,'note warn'))
  let choice
  const confirm=button('确认并保存设计基线',()=>send('confirm',{proposalId:p.id,choice,confirm:agree.checked,replace:!!baseline}),'primary')
  confirm.disabled=true
  const agreement=el('label','','approval'), agree=el('input')
  agree.type='checkbox'
  agree.onchange=()=>{confirm.disabled=!agree.checked || choice===undefined}
  agreement.append(agree,el('span',baseline?'已核对影响范围，同意采用所选方案，替换当前设计基线。':'我已核对所选方案及禁止项，确认将其作为设计基线。'))
  p.directions.forEach((direction,i)=>{
    const card=el('label','','selection'), radio=el('input'), body=el('div')
    radio.type='radio'
    radio.name='choice'
    radio.setAttribute('aria-label',direction.name)
    radio.onchange=()=>{choice=i;agree.checked=false;confirm.disabled=true}
    body.append(el('strong',direction.name),el('p',direction.reason,'muted'),rows(direction.spec,labels))
    card.append(radio,body)
    box.append(card)
  })
  box.append(agreement,confirm)
}
function locked(){
  const b=state.baseline, box=$('baseline')
  box.replaceChildren()
  if(!b) return
  const success=el('div','已确认 · 设计基线第 '+b.version+' 版','success')
  success.append(el('code',b.file))
  box.append(success,el('h2',b.name),el('p',b.reason,'muted'),rows(b.spec,labels),preferencesView(b.preferences))
  analysis(box,b.preferences,b.analysis)
  box.append(el('p','请回到原对话，让助手先读取这份基线，再按确认范围开发。局部调整可在真实预览中提交。','note'))
}
async function render(next,tab){
  state=next
  $('project').textContent=state.root
  $('locked').disabled=!next.baseline
  $('review').disabled=!next.input
  editor(next.input)
  for(const r of next.input?.references||[]) reference(r,r.image?await api('/image/'+r.id):null)
  results()
  locked()
  show(tab || (next.proposal?'review':next.baseline && next.baseline.preferences.savedAt===next.input.savedAt?'locked':next.input?'review':'edit'))
}
async function send(action,payload){
  if(busy) return
  block(true)
  try {
    const next=await api('/'+action,{workspace:state.workspace,revision:state.revision,...payload})
    await render(next,action==='save'?'review':'locked')
  } catch(e){error(e.message)}
  finally {block(false)}
}
async function refresh(){
  if(busy || current!=='review') return
  const version=state.revision
  try {
    const next=await api()
    if(!busy && current==='review' && state.revision===version && next.revision!==version){
      if(next.input?.savedAt!==state.input?.savedAt) return error('参考已被其他窗口更新，请重新载入后核对。')
      state=next
      $('locked').disabled=!next.baseline
      results()
      locked()
      show(next.proposal?'review':'locked')
    }
  } catch(e){error(e.message)}
}
function save(skip){
  const input={styles:selected('styles'),focus:selected('focus'),skip,
    references:refs.map(r=>({id:r.id,file:r.file,...Object.fromEntries(Object.entries(r.controls).map(([k,v])=>[k,v.value.trim()]))}))}
  for(const field of ['likes','dislikes','avoid','notes']) input[field]=$(field).value.trim()
  if(skip && (refs.length || Object.keys(preferences).some(k=>input[k].length)))
    return error('页面中有参考或偏好，请保存偏好，或清空后再跳过。')
  if(!skip && !refs.length && !Object.keys(preferences).some(k=>input[k].length))
    return error('没有参考或偏好时，可点击「跳过参考」。')
  if(state.proposal && !confirm('重新保存会清除待确认方案。已确认的设计基线不变，继续吗？')) return
  send('save',{input})
}
$('help').onclick=()=>$('guide').showModal()
$('back').hidden=location.search!=='?from=preview'
$('back').onclick=()=>{location.href='/'+location.hash}
$('files').onchange=e=>{upload([...e.target.files]);e.target.value=''}
$('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('over')}
$('drop').ondragleave=()=>$('drop').classList.remove('over')
$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');upload([...e.dataTransfer.files])}
$('add').onclick=()=>reference()
$('save').onclick=()=>save(false)
$('skip').onclick=()=>save(true)
for(const id of Object.keys(panels)) $(id).onclick=()=>{show(id);if(id==='review') refresh()}
try {
  block(true)
  await render(await api())
  setInterval(()=>{if(!document.hidden) refresh()},3500)
} catch(e){error(e.message)}
finally {block(false)}
