import { digest } from './preview-store.mjs'

// Budget, timestamps and delivery stages do not change the design brief.
const keys=['project_name','project_kind','summary','entity','features','roles','payment','detail','extra']
export function requirements(workspace,state) {
  const form=state.intake
  const values=keys.map(k=>[k,state[k]??null,form?.fields?.[k]?.status??null,form?.fields?.[k]?.value??null])
  const tuple=[workspace,values]
  if(form?.generation) tuple.push(form.generation)
  return digest(JSON.stringify(tuple))
}

// Existing projects can keep their brief in the private notes template or
// reference a versioned PRD. Never follow links or hash unrelated progress logs.
export function withProjectNotes(base,notes,revision) {
  const sections=[]
  let active=false
  for(const line of notes.replace(/^\uFEFF/,'').split(/\r?\n/)){
    if(/^ {0,3}#{1,2}(?:\s|$)/.test(line)){
      active=/^ {0,3}##\s+需求与规则\s*#*\s*$/.test(line)
      if(active) sections.push([])
    } else if(active) sections.at(-1).push(line.trimEnd())
  }
  if(!sections.length && revision==null) return base
  return digest(JSON.stringify([base,sections.map(lines=>lines.join('\n').trim()),revision??null]))
}

export function mismatch(record,live) {
  if(!record?.workspace || !record.requirements || !record.project || !Object.hasOwn(record,'design'))
    return '缺少工程或需求版本，仅供历史查看。'
  if(record.workspace!==live.workspace || record.project!==live.project) return '工程已切换。'
  if(record.requirements!==live.requirements) return '项目需求已变化。'
  if((record.design?.sha256??null)!==(live.design?.sha256??null)) return '设计基线已变化。'
  return ''
}
