import { autosave } from './autosave.mjs'
import { fields, categories, validate } from './schema.mjs'

const $ = id => document.getElementById(id)
const token = location.hash.slice(1)
const paths = {
  calendar: 'M6 4h12a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3M8 2v5m8-5v5M3 10h18M8 15l3 3 5-5',
  bag: 'M4 8h16l1 11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2L4 8ZM8 10V6a4 4 0 1 1 8 0v4',
  layout: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 9h18M10 9v12',
  book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  users: 'M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M17 4q6 4 0 8m2 4q3 1 3 5',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM17.5 14v7M14 17.5h7',
  lock: 'M5 10h14v11H5zM8 10V6a4 4 0 0 1 8 0v4m-4 4v3',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.01',
  right: 'M4 12h16m-6-6 6 6-6 6', left: 'M20 12H4m6-6-6 6 6 6', check: 'M4 12l5 5 11-11'
}
function icon(name, size = 17) {
  const holder = element('span')
  holder.dataset.icon = name
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  for (const [key, val] of Object.entries({width:size, height:size, viewBox:'0 0 24 24', fill:'none',
    stroke:'currentColor', 'stroke-width':1.8, 'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':true}))
    svg.setAttribute(key, val)
  path.setAttribute('d', paths[name])
  svg.append(path)
  holder.append(svg)
  return holder
}
function element(tag, text = '', cls = '') {
  const el = document.createElement(tag)
  el.textContent = text
  el.className = cls
  return el
}
function button(text, action, cls) {
  const b = element('button', text, cls)
  b.type = 'button'
  b.onclick = action
  return b
}
document.querySelectorAll('[data-icon]').forEach(el => el.replaceWith(icon(el.dataset.icon)))
$('help').onclick = () => $('guide').showModal()
const steps = [
  ['基本信息', '类型、名称与经营主体', '先认识你的小程序', '选择最接近的业务类型，其他细节可以稍后补充。', ['project_kind','project_name','summary','entity']],
  ['功能与角色', '主要功能与支付方式', '谁会使用它？', '写下确定要做的事。下方建议可按需点选，未选择的内容不会加入需求。', ['features','roles','payment','detail','extra']],
  ['预算与资源', '首年预算与现有条件', '打算投入多少？', '填写第一年的基础资源预算。可以只填上限，尚未确定的部分留空即可。', ['budget_min','budget_max','preference','resources']],
  ['预览与确认', '核对并生成项目档案', '核对你的项目资料', '点击确认后，只有你填写或选择的内容会记为已确认。空白项保留为待确认。', []]
]
const panel = $('panel')
let values, revision, proposal, step = 0, furthest = 0, busy = false
let workspace,draftId=null
const draftStatus=element('small','','muted')
panel.after(draftStatus)
const drafts=autosave(async()=>{
  const result=await api({workspace,revision,draftId,values},'/draft')
  draftId=result.id
},text=>{draftStatus.textContent=text},error)
async function api(data,route='') {
  const response = await fetch('/api/intake'+route, {
    keepalive:route==='/draft',
    method: data ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined
  }).catch(() => { throw new Error('未能连接本机服务，请在终端重新启动工作台。') })
  const reply = await response.json()
  if (!response.ok) throw new Error(reply.error)
  return reply
}
function error(text = '') {
  $('error').hidden = !text
  $('error').textContent = text
}
function caption(node, required) {
  if (required) node.append(element('b',' *'))
  return node
}
function field(key, placeholder, multi = false, title = '') {
  const [label, limit] = fields[key]
  const wrap = element('div')
  const tag = caption(element('label', title || label, 'label'), key === 'project_name')
  tag.htmlFor = key
  const el = element(multi ? 'textarea' : 'input')
  el.id = key
  el.maxLength = limit
  el.value = values[key] || ''
  el.placeholder = placeholder
  if (key.startsWith('budget_')) el.inputMode = 'decimal'
  el.oninput = () => { values[key] = el.value; error(); drafts.edit() }
  wrap.append(tag, el)
  return wrap
}
function choices(key) {
  const isKind = key === 'project_kind'
  const container = element('fieldset')
  const group = element('div', '', isKind ? 'grid' : 'pills')
  container.append(caption(element('legend', fields[key][0]), isKind), group)
  const list = [...fields[key][1]]
  if (!isKind) list.push('')
  list.forEach(val => {
    const b = button('', () => {
      if (isKind && values[key] !== val) values.detail = ''
      values[key] = val
      drafts.edit()
      for (const item of group.children) item.setAttribute('aria-pressed', String(item === b))
      error()
    }, isKind ? 'choice' : 'pill')
    const name = val || '暂不确定'
    b.setAttribute('aria-label', name)
    b.setAttribute('aria-pressed', String(isKind ? values[key] === val : (values[key] || '') === val))
    if (isKind) {
      const [symbol, desc] = categories[val]
      const text = element('span')
      text.append(element('strong', val), element('small', desc))
      b.append(icon(symbol, 22), text)
    } else b.textContent = name
    group.append(b)
  })
  return container
}
function withSuggestions(key, placeholder, suggestions) {
  const wrap = field(key, placeholder, key === 'features')
  const input = wrap.lastChild
  const list = element('div', '建议选项', 'suggestions')
  for (const item of suggestions) {
    const chip = button('＋ ' + item, () => {
      const combined = [input.value.trim(),item].filter(Boolean).join('、')
      if (combined.length > input.maxLength) return error('内容已达长度限制')
      input.value = combined
      input.dispatchEvent(new Event('input'))
      input.focus()
    })
    const sync = () => { chip.disabled = input.value.split(/[、，,\n]/).map(s=>s.trim()).includes(item) }
    input.addEventListener('input',sync)
    sync()
    list.append(chip)
  }
  wrap.append(list)
  return wrap
}
function showProposal(editable) {
  if (proposal.status !== 'proposed' || (!editable && values.summary?.trim() === proposal.value)) return
  const box = element('div', '助手建议 · 待确认', 'note proposal')
  box.append(element('p', proposal.value))
  if (editable) box.append(button('填入空白简介', () => {
    if ($('summary').value.trim()) return error('已有简介，请自行编辑，工作台不会覆盖。')
    $('summary').value = proposal.value
    $('summary').dispatchEvent(new Event('input'))
  }, 'light'))
  panel.append(box)
}
function preview() {
  steps.slice(0,3).forEach(([name,,,,keys], i) => {
    const section = element('section', '', 'preview')
    const row = element('div', '', 'row')
    row.append(element('h3',name), button('修改', () => go(i)))
    const dl = element('dl')
    for (const key of keys) {
      const value = values[key]
      dl.append(element('dt', key === 'detail' ? categories[values.project_kind][2] : fields[key][0]),
        element('dd', value || '待确认', value ? '' : 'unknown'))
    }
    section.append(row, dl)
    panel.append(section)
  })
  showProposal(false)
  panel.append(element('p','保存位置为当前项目的 .peach-miniapp/state.json。保存不会发起支付、开通资源或启动开发。','note'))
}
function go(index, initial = false) {
  if (busy) return
  error()
  if (index > step) {
    // Don't block a return to a later step that still needs a correction.
    const previous = steps.slice(0, index).flatMap(s => s[4])
    try { validate(Object.fromEntries(previous.map(k => [k, values[k]]))) }
    catch (e) { error(e.message); return }
  }
  step = index
  furthest = Math.max(step, furthest)
  $('steps').replaceChildren()
  $('meter').replaceChildren()
  steps.forEach(([name,desc], i) => {
    const b = button('', () => go(i), i === step ? 'current' : i < step ? 'done' : '')
    b.disabled = i > furthest
    if (i === step) b.setAttribute('aria-current','step')
    const num = element('span', i < step ? '' : String(i+1),'num')
    if (i < step) num.append(icon('check'))
    const text = element('span')
    text.append(element('strong',name), element('small',desc))
    b.append(num,text)
    $('steps').append(b)
    $('meter').append(element('i','',i <= step ? 'lit' : ''))
  })
  $('counter').textContent = '步骤 ' + (step+1) + ' / 4'
  $('heading').textContent = steps[step][2]
  $('intro').textContent = steps[step][3]
  panel.replaceChildren()
  if (step === 0) {
    panel.append(choices('project_kind'),field('project_name','例如，蜜桃美甲预约'))
    showProposal(true)
    panel.append(field('summary','用一句话介绍你想为谁解决什么问题…',true),choices('entity'))
  } else if (step === 1) {
    const [,,question, example, features, roles] = categories[values.project_kind]
    panel.append(withSuggestions('features','描述各角色要完成的事情',features),
      withSuggestions('roles','例如，顾客、店主',roles),choices('payment'),
      field('detail', example, false, question),field('extra','如有其他要求，可以写在这里',true))
  } else if (step === 2) {
    const split = element('div','','split')
    split.append(field('budget_min','最低金额'),field('budget_max','最高金额'))
    panel.append(split,choices('preference'),field('resources','如已有域名、服务器，或愿意自行维护',true),
      element('p','预算用于比较资源方案，不代表购买授权。只需说明资源类型，请勿填写账号密码。','note'))
  } else preview()
  $('actions').hidden = false
  $('previous').hidden = step === 0
  $('hint').hidden = step !== 0
  $('next').textContent = step === 3 ? '确认并生成项目档案' : step === 2 ? '预览项目档案' : '下一步'
  $('next').append(icon(step === 3 ? 'check' : 'right'))
  if (!initial) {
    $('heading').focus({preventScroll:true})
    window.scrollTo(0,0)
  }
}
function complete(result) {
  $('actions').hidden = true
  $('counter').textContent = '已保存'
  $('heading').textContent = '项目档案已生成'
  $('intro').textContent = '资料已保存到本机。请回到原对话，让编程助手读取档案并继续规划。'
  const card = element('div','项目档案路径','success')
  card.append(element('code',result.file))
  const prompt = '请读取当前项目的 .peach-miniapp/state.json，按已确认的资料继续规划，建议和未知项单列。'
  const note = element('div','下一步 · 发送给编程助手','note')
  note.append(element('p',prompt))
  const copy = button('复制接续提示',async () => {
    try { await navigator.clipboard.writeText(prompt); copy.textContent='已复制' }
    catch { copy.textContent='请手动复制上方文字' }
  },'light')
  const again = result.once ? element('p','本次服务已停止。再次编辑请在同一目录重新启动工作台。','muted')
    : button('继续编辑',()=>go(0),'light')
  const design = result.once
    ? element('p','准备设计时，可请助手从当前目录用 --design 启动设计参考。','muted')
    : button('下一步 · 设计参考（可选）',()=>{ location.href='/design'+location.hash },'primary')
  panel.replaceChildren(card,note,copy,design,again)
  $('steps').querySelectorAll('button').forEach(b=>{ b.disabled = true })
  window.scrollTo(0,0)
}
$('previous').onclick = () => go(step-1)
$('form').onsubmit = async e => {
  e.preventDefault()
  if (busy) return
  if (step < 3) return go(step+1)
  busy = true
  error()
  $('next').disabled = true
  try {
    if(!await drafts.flush()) return
    const result = await api({confirm:true,workspace,revision,draftId,values:validate(values)})
    draftId=null
    draftStatus.textContent=''
    revision = result.revision
    complete(result)
  } catch (e) { error(e.message) }
  finally { busy = false; $('next').disabled = false }
}
try {
  const data = await api()
  workspace=data.workspace
  draftId=data.draft?.id??null
  values = data.draft?.values??data.values
  revision = data.revision
  proposal = data.proposal
  go(0,true)
  if(data.draft) draftStatus.textContent='已恢复本机草稿，尚未确认。'
  else if (revision) $('intro').textContent = '已载入上次确认的资料。修改后请重新核对并保存。'
} catch (e) {
  $('heading').textContent = '暂时无法打开项目'
  error(e.message)
}
