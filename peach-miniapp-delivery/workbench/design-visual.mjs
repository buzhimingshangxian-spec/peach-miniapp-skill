// Only typed text and six-digit sRGB values reach the sketch. No remote resources.
const node=(tag,text='',cls='')=>{
  const item=document.createElement(tag)
  item.className=cls
  item.textContent=text
  return item
}
const colors=value=>value.match(/#[a-f\d]{6}(?![a-f\d])/gi)||[]
function ink(hex){
  const [r,g,b]=hex.slice(1).match(/../g).map(n=>parseInt(n,16))
  return (299*r+587*g+114*b)>145000?'#241f1c':'#ffffff'
}
export function sketch(direction){
  const {name,spec}=direction
  const frame=node('div','','sketch')
  const [primary='#374b4a']=colors(spec.primary)
  const [base='#ffffff',tone='#ecece8']=colors(spec.secondary)
  const layout=spec.layout+' '+spec.buttons
  const booking=/日期|时段|预约/.test(layout)
  const rows=/列表|行尾|日程表/.test(layout)
  frame.style.setProperty('--strong',primary)
  frame.style.setProperty('--base',base)
  frame.style.setProperty('--tone',tone)
  frame.style.setProperty('--base-ink',ink(base))
  frame.style.setProperty('--label',ink(primary))
  frame.style.setProperty('--tone-ink',ink(tone))
  const size=/直角/.test(spec.radius)?0:Number(spec.radius.match(/\d+/)?.[0]??18)
  frame.style.setProperty('--curve',Math.min(size/3,22)+'px')
  if(/宋体|衬线/.test(spec.typography) && !/无衬线/.test(spec.typography)) frame.classList.add('serif')
  const bar=node('div','','mockBar')
  bar.append(node('b',name.split('·')[0].trim().slice(0,12)),node('span','···　◉'))
  const content=node('div','','mockBody')
  if(!rows && /主图|特写|头图|轮播|近景|封面|横幅/.test(spec.layout)) content.append(node('div','封面占位','mockHero'))
  const title=booking?'选择日期':/课|活动/.test(layout)?'近期活动':/商品|零售/.test(layout)?'精选商品':'内容精选'
  const items=booking?['10:00','11:30','14:30','16:00']:['内容 01','内容 02','内容 03','内容 04']
  content.append(node('b',title))
  if(booking){
    const days=node('div','','mockDays')
    for(const day of ['12','13','14','15','16']) days.append(node('span',day))
    content.append(days,node('b','可选时段'))
  }
  const options=node('div','',rows?'mockOptions list':'mockOptions')
  for(const t of items) options.append(node('span',t))
  content.append(options)
  frame.append(bar,content,node('div',booking?'确认选择':'查看详情','mockCta'))
  if(/底部导航|标签栏/.test(spec.navigation)) frame.append(node('div','首页　　　　　我的','mockNav'))
  return frame
}
