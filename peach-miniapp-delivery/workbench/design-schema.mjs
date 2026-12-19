// Shared vocabulary and upload limits. Values are never used as paths.
export const maxImage = 4 * 1024 * 1024
export const maxTotal = 12 * 1024 * 1024
export const maxRefs = 6
export const maxPixels = 20_000_000
export const styles = ['简约克制','自然温暖','清新明亮','精致典雅','活泼趣味','专业理性','复古文艺','科技未来']
export const aspects = ['布局','配色','导航','按钮','卡片','字体与间距','交互']
export const labels = {
  style:'视觉风格', primary:'主色', secondary:'辅助色与背景', layout:'页面结构', navigation:'导航',
  buttons:'按钮', cards:'卡片', typography:'字体层级', spacing:'间距', radius:'圆角',
  interaction:'交互与状态', avoid:'禁止使用的元素'
}
export const preferences = {styles:'整体风格', focus:'关注的细节', likes:'喜欢的特点',
  dislikes:'不喜欢的特点', avoid:'明确禁止的元素', notes:'补充要求'}
export const refFields = {name:'名称', url:'网址', likes:'想借鉴', dislikes:'不想借鉴'}
