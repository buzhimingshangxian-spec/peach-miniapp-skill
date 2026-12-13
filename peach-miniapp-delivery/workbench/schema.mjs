// Shared by the local form and the server. No defaults for business decisions.
export const categories = {
  预约服务: ['calendar', '美甲、理发、场地预订', '顾客要预约什么？', '例如，选择美甲服务和到店时间', ['选择服务', '预约时间', '管理预约'], ['顾客', '店主']],
  商品零售: ['bag', '零售、选品、下单', '商品如何交付？', '例如，门店自提或快递配送', ['商品列表', '购物车', '订单管理'], ['买家', '商家']],
  信息展示: ['layout', '品牌、门店、作品集', '最想展示哪些内容？', '例如，作品、地址或服务介绍', ['内容展示', '门店地图', '在线咨询'], ['访客', '编辑']],
  课程活动: ['book', '课程、报名、签到', '用户要报名什么？', '例如，单次活动或系列课程', ['活动列表', '在线报名', '签到核验'], ['学员', '老师']],
  社区互动: ['users', '社群、分享、交流', '谁可以发布和查看内容？', '例如，仅参与活动的成员', ['发布内容', '评论', '内容审核'], ['成员', '管理员']],
  其他类型: ['grid', '从自己的想法出发', '最重要的使用场景是什么？', '描述你希望解决的问题', ['信息采集', '进度查询'], ['用户', '管理员']]
}

export const fields = {
  project_kind: ['小程序类型', Object.keys(categories)],
  project_name: ['项目名称', 48],
  summary: ['业务简介', 500],
  entity: ['经营主体', ['个体工商户', '企业', '个人', '其他主体']],
  features: ['核心功能', 800],
  roles: ['用户角色', 200],
  payment: ['在线支付', ['需要，方式待定', '在线全额付款', '不需要']],
  detail: ['业务场景', 300],
  extra: ['补充需求', 800],
  budget_min: ['首年预算下限（元）', 12],
  budget_max: ['首年预算上限（元）', 12],
  preference: ['资源偏好', ['优先省钱', '优先省维护', '两者平衡']],
  resources: ['现有资源', 500]
}

export function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !Object.hasOwn(fields, key))) throw new Error('存在不支持的字段')
  const clean = {}
  for (const [key, [label, rule]] of Object.entries(fields)) {
    const raw = input[key] ?? ''
    if (typeof raw !== 'string') throw new Error(label + '格式有误')
    const value = raw.trim()
    if (!value && ['project_name', 'project_kind'].includes(key)) throw new Error('请填写' + label)
    if (key === 'project_name' && /^(?:[\\/]|[a-z]:[\\/])|(?:^|[\\/])\.\.(?:[\\/]|$)/i.test(value))
      throw new Error('项目名称请填写名称，不要填写路径')
    if (value && (Array.isArray(rule) ? !rule.includes(value) : value.length > rule))
      throw new Error(label + '不在允许范围内')
    if (/[\x00-\x09\x0b\x0c\x0e-\x1f\x7f]/.test(value)) throw new Error(label + '含无效字符')
    if (key.startsWith('budget_') && value && !/^(0|[1-9]\d{0,8})(\.\d{1,2})?$/.test(value))
      throw new Error('预算请填非负金额，最多两位小数')
    clean[key] = value
  }
  if (clean.budget_min && clean.budget_max && Number(clean.budget_min) > Number(clean.budget_max))
    throw new Error('预算下限不能高于上限')
  return clean
}
