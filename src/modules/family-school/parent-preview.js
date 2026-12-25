import { computed, inject, reactive } from 'vue'
import cover from '../../assets/parent/bookshop-cover.webp'
import recap from '../../assets/parent/bookshop-recap.webp'
import shelving from '../../assets/parent/shelving.webp'
import sharing from '../../assets/parent/sharing.webp'
import writing from '../../assets/parent/writing.webp'
import xiaoman from '../../assets/parent/xiaoman.webp'
import ginkgo from '../../assets/parent/ginkgo.webp'
import store from '../../assets/parent/bookstore.webp'
import illustration from '../../assets/bookstore-portrait.png'
import film from '../../assets/parent/bookshop.mp4'
import personalClip from '../../assets/parent/reading.mp4'
import groupClip from '../../assets/parent/group.mp4'

// 仅供手机设计预览。这些虚构记录与正式登录、试用家长、业务接口相互独立。
export const pictures = { store, illustration, cover, recap, shelving, sharing, writing, ginkgo }
export const students = [
  { id: 'man', name: '顾小满', age: 9, gender: '男', avatar: xiaoman, member: '蓝会员', expires: '2027.06.30' },
  { id: 'he', name: '顾小禾', age: 7, gender: '女', member: '共创人', expires: '2026.12.31' },
]
export const experiences = [
  {
    id: 'shop', name: '小小书店店长', period: 3, date: '2026年12月20日', role: '学员',
    remark: '小满主动帮读者找书，还耐心地介绍了自己最喜欢的绘本。',
    photos: [shelving, sharing, writing, cover], cover, group: [recap, store], groupClip, film, poster: recap, clip: personalClip,
    task: '推荐一本喜欢的书', instruction: '选一本想推荐给朋友的书，说说书名和你最喜欢的地方。也可以拍下封面，或者录一段介绍。',
  },
  {
    id: 'autumn', name: '秋叶博物馆', period: 2, date: '2026年11月22日', role: '学员',
    remark: '小满把拾到的叶子按形状分类，还发现了银杏叶边缘的小缺口。',
    photos: [ginkgo], cover: ginkgo, group: [],
    task: '制作一张树叶观察卡', instruction: '选一片落叶，记录它的颜色和形状。',
    work: { text: '我在湖边找到了金黄色的银杏叶，它像一把打开的小扇子。', photo: ginkgo },
  },
  {
    id: 'fair', name: '周末图书义卖', period: 1, date: '2026年10月18日', role: '义工',
    remark: '小满帮忙把书按年龄摆好，收摊时还主动清点剩下的书。',
    photos: [sharing, shelving], cover: sharing, group: [store],
    task: '写下帮助别人的一件事', instruction: '回想今天帮助读者的一个小片段，写下你的感受。',
    work: { text: '我为一位小读者找到了他喜欢的恐龙绘本。', reply: '你记住了读者的喜好，还主动帮他找书，真棒！' },
  },
]
export const upcoming = [
  {
    id: 'garden', name: '冬日植物观察', period: 4, cover: ginkgo, date: '12月27日', day: '周日',
    time: '09:00', end: '12:00', place: '湘湖地铁站 A 口', camp: '半日营', price: 198, teacher: '林老师',
    items: '水杯、小背包、保暖外套和铅笔', plan: ['集合，领取观察手册', '沿湖寻找常绿植物', '画一张自己的叶片图鉴'],
    booked: 'man', result: '已扣本人会员次数 1 次', notice: '改期通知', note: '本期改到周日上午，请按新时间集合。', sent: '12月24日 16:20',
  },
  {
    id: 'story', name: '绘本里的冬天', period: 2, cover: store, date: '12月30日', day: '周三',
    time: '13:30', end: '16:30', place: '迷宫蓝共创书店 · 阅读区', camp: '半日营', price: 168, teacher: '夏老师',
    items: '一本喜欢的绘本和水杯', plan: ['老师带读绘本', '小组排练', '上台分享故事'],
    booked: 'he', result: '已付款 ¥168，未使用会员次数', notice: '集合通知', note: '请带好绘本，到店后找夏老师签到。', sent: '12月23日 10:00',
  },
  {
    id: 'newyear', name: '新年小书展', period: 1, cover: illustration, date: '1月2日', day: '周六',
    time: '09:30', end: '16:00', place: '迷宫蓝共创书店 · 杭州萧山店', camp: '一日营', price: 328, teacher: '陈老师',
    items: '水杯、彩笔和一本想分享的书', plan: ['认识书展策划人', '设计自己的小展台', '介绍图书并交流心得'],
  },
]
export const ledger = [
  { type: '消费', name: '冬日植物观察 · 第4期', date: '2026.12.23', change: -1, left: 6, note: '本人报名 · 付费次数' },
  { type: '消费', name: '小小书店店长 · 第3期', date: '2026.12.15', change: -1, left: 7, note: '本人报名 · 付费次数' },
  { type: '退回', name: '湖边观鸟 · 第2期', date: '2026.12.12', change: 1, left: 8, note: '活动取消 · 原路退回付费次数' },
  { type: '消费', name: '湖边观鸟 · 第2期', date: '2026.12.08', change: -1, left: 7, note: '本人报名 · 付费次数' },
  { type: '代用', name: '城市建筑探访 · 第1期', date: '2026.11.27', change: -1, left: 8, note: '给另一位会员使用 · 付费次数' },
  { type: '消费', name: '秋叶博物馆 · 第2期', date: '2026.11.16', change: -1, left: 9, note: '本人报名 · 付费次数' },
]
export const tabs = [
  ['home', '首页', 'wap-home-o', 'wap-home'], ['activities', '活动', 'calendar-o'],
  ['growth', '成长'], ['mine', '我的', 'user-o', 'user'],
]
export const demoKey = Symbol('parent-preview')
export const usePreview = () => inject(demoKey)
export const titleOf = item => item.name + ' · 第' + item.period + '期'

export function createPreview() {
  const state = reactive({
    child: 'man', student: computed(() => students.find(s => s.id === state.child)),
    isMan: computed(() => state.child === 'man'),
    published: { man: true, he: true }, personal: { man: cover, he: '' }, shared: store,
    photosAllowed: computed(() => state.published[state.child]),
    history: computed(() => state.isMan ? experiences : []),
    booking: computed(() => upcoming.find(event => event.booked === state.child)),
    remaining: computed(() => state.isMan ? 6 : 2),
    image: computed(() => (state.photosAllowed && state.personal[state.child]) || state.shared ||
      (state.photosAllowed && state.history[0]?.cover) || illustration),
    featured: computed(() => (state.photosAllowed &&
      state.history.find(e => e.photos.includes(state.personal[state.child]))) || state.history[0]),
    read: { man: false, he: false }, corrections: {}, homework: {}, filters: {},
    feedback: { 'man:autumn': { stars: 5, text: '孩子对身边的树更感兴趣了。' } },
    feedbackFor: item => state.feedback[state.child + ':' + item.id],
    workFor: item => state.homework[state.child + ':' + item.id] || item.work,
    waitingWork: computed(() => state.history.filter(item => item.task && !state.workFor(item))),
    waitingReview: computed(() => state.history.filter(item => !state.feedbackFor(item))),
  })
  return state
}
