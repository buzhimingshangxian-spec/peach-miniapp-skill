import { labels } from './design-schema.mjs'

// Match explicit restrictions only. Keep the offending field visible for review.
// This is a text check, not image recognition or arbitrary language inference.
const groups = [
  ['照片', /照片|摄影|实拍|写真|特写|近景|人像|真人照|相片|photo(?:graph)?/i],
  ['图片', /图片|配图|大图|插图|插画|照片|摄影|实拍|特写|近景|人像|photo/i],
  ['渐变', /渐变|gradient/i], ['阴影', /投影|阴影|shadow/i],
  ['轮播', /轮播|走马灯/], ['弹窗', /弹窗|弹框|弹出层/],
  ['动效', /动效|动画/], ['圆角', /圆角|胶囊/], ['荧光', /荧光|霓虹/]
]
const negative=/禁止|严禁|杜绝|拒绝|不能|不得|不要|不可|不允许|不使用|不用|无需|避免|避开|去掉|移除|取消|不含|没有|不带|无(?:任何)?|不加|不叠|不做|不放|不采用|不展示|不出现|不显示|不提供|不放置|不需要|no\s+/i
const clauses=s=>s.normalize('NFKC').toLowerCase().split(/[，,。；;！!\n]|但是?|改用|改为|而是/).map(v=>v.trim()).filter(Boolean)
function affirmative(s){
  return clauses(s).map(v=>v.split(negative)[0]).join(' ')
}
export function conflicts(input,direction){
  const prefs=input.confirmed
  const forbidden=clauses(prefs.avoid||'')
  for(const field of [prefs.notes,prefs.dislikes,prefs.likes,...input.references.flatMap(r=>[r.likes,r.dislikes])]){
    for(const clause of clauses(field||'')){
      const match=clause.match(negative)
      if(match && !match[0].startsWith('无')) forbidden.push(clause.slice(match.index))
    }
  }
  const fields={...labels,name:'方案名称',reason:'方案说明'}
  const intent={...direction.spec,name:direction.name,reason:direction.reason}
  delete intent.avoid
  const issues=new Set()
  for(const rule of forbidden){
    const terms=rule.split(/、|以及|和|与|或/).map(t=>t.replace(negative,'').replace(/^(使用|加入|放置|出现|采用|添加|展示|任何|有)+/,'').trim()).filter(Boolean)
    for(const term of terms){
      const group=groups.find(([name,pattern])=>term.includes(name) || pattern.test(term))
      const match=value=>group ? group[1].test(value) : value.includes(term)
      for(const [k,v] of Object.entries(intent)){
        if(match(affirmative(v))){
          issues.add('你要求「'+rule+'」，方案的'+fields[k]+'包含「'+v.slice(0,100).replace(/[。；]+$/,'')+'」。')
          break
        }
      }
    }
  }
  return [...issues].slice(0,10)
}
