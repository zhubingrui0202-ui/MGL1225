<script setup>
import { computed, ref, nextTick, watch } from 'vue'
import { usePreview, titleOf, upcoming } from '../../../../modules/family-school/parent-preview.js'

const p = usePreview()
const { page, mode } = p.route
const item = p.item
const filter = ref(mode || p.filters.activities || '已报名')
watch(filter, kind => { p.filters.activities = kind })
const booked = item?.id === p.booking.id
const playing = ref(false)
const video = ref(null)
const sheet = ref('')
const visible = computed(() => {
  if (filter.value === '已报名') return [p.booking]
  if (filter.value === '参加过') return p.history
  return upcoming.filter(event => event.id !== p.booking.id)
})
const films = computed(() => p.photosAllowed ? p.history.filter(e => e.film) : [])
if (page === 'notices') p.read[p.child] = true

async function play() {
  playing.value = true
  await nextTick()
  try {
    await video.value.play()
  } catch {
    playing.value = false
    p.inform('视频暂时无法播放，请重试或更换浏览器。')
  }
}
</script>

<template>
  <main v-if="page === 'activities'" class="pad">
    <div class="line title-row">
      <h1>活动</h1>
      <button class="link" @click="p.switchChild">{{ p.student.name }}<van-icon name="arrow-down" /></button>
    </div>
    <div class="filter">
      <button v-for="kind in ['可报名','已报名','参加过']" :key="kind" :aria-pressed="filter === kind" @click="filter = kind">{{ kind }}</button>
    </div>
    <button class="row" @click="p.go('notices')"><van-icon name="bell" /><span class="grow">项目通知</span><span class="tag">{{ p.read[p.child] ? '查看通知' : '有新通知' }}</span><van-icon name="arrow" /></button>
    <button v-for="event in visible" :key="event.id" class="listing" @click="p.go('event',event.id)">
      <img v-if="!event.role || p.photosAllowed" :src="event.cover" alt="">
      <span class="line"><strong>{{ titleOf(event) }}</strong><van-icon name="arrow" /></span>
      <span class="muted">{{ event.date }}　{{ event.role || event.day + ' ' + event.time + '–' + event.end }}</span>
      <span v-if="!event.role" class="muted">{{ event.camp }} · {{ event.id === p.booking.id ? event.result : '¥' + event.price }}</span>
    </button>
    <p v-if="!visible.length" class="empty">还没有参加过的活动。</p>
    <button v-if="films.length" class="row" @click="p.go('films')"><van-icon name="video-o" />往期回顾<van-icon name="arrow" /></button>
  </main>

  <main v-else-if="page === 'notices'" class="pad">
    <button class="link" @click="p.switchChild">{{ p.student.name }}<van-icon name="arrow-down" /></button>
    <div v-if="!p.isMan" class="note warm">会员到期提醒　12 月 31 日到期
      <button class="link" @click="p.go('member')">查看会员详情<van-icon name="arrow" /></button>
    </div>
    <article class="notice">
      <div class="line"><h3>{{ p.booking.notice }}</h3><time class="muted">{{ p.booking.sent }}</time></div>
      <h2>{{ titleOf(p.booking) }}</h2>
      <p class="text">{{ p.booking.note }}</p>
      <dl class="info-list">
        <div><dt>活动时间</dt><dd>{{ p.booking.date }} {{ p.booking.time }}–{{ p.booking.end }}</dd></div>
        <div><dt>集合地点</dt><dd>{{ p.booking.place }}</dd></div>
        <div><dt>携带物品</dt><dd>{{ p.booking.items }}</dd></div>
      </dl>
      <button class="link" @click="p.go('event',p.booking.id)">查看活动<van-icon name="arrow" /></button>
    </article>
    <template v-if="p.isMan">
      <article class="notice">
        <div class="line"><h3>活动照片已发布</h3><time class="muted">12月21日 14:00</time></div>
        <h2>小小书店店长 · 第3期</h2>
        <button class="link" @click="p.go('event','shop')">查看本期活动<van-icon name="arrow" /></button>
      </article>
      <article class="notice">
        <div class="line"><h3>取消通知</h3><time class="muted">12月12日 10:30</time></div>
        <h2>湖边观鸟 · 第2期</h2>
        <p class="text">因天气原因，本期活动取消，无需前往集合。已退回 1 次会员次数。</p>
        <button class="link" @click="p.go('member',null,'退回')">查看退次记录<van-icon name="arrow" /></button>
      </article>
    </template>
  </main>

  <main v-else-if="page === 'films'" class="pad">
    <button class="link" @click="p.switchChild">{{ p.student.name }}<van-icon name="arrow-down" /></button>
    <button v-for="event in films" :key="event.id" class="listing" @click="p.go('event',event.id)">
      <img :src="event.poster" alt="">
      <span class="line"><strong>{{ titleOf(event) }}</strong><van-icon name="play-circle-o" size="25" /></span>
      <span class="muted">{{ event.date }}</span>
    </button>
    <p v-if="!films.length" class="empty">目前没有可看的回顾视频。</p>
  </main>

  <main v-else-if="item.role">
    <header class="event-title pad">
      <h1>{{ titleOf(item) }}</h1>
      <p>{{ p.student.name }}　·　{{ item.date }}</p>
    </header>
    <template v-if="item.film && p.photosAllowed">
      <div class="line pad film-title">
        <h2>活动回顾</h2>
        <button class="link" @click="p.go('films')">往期回顾<van-icon name="arrow" /></button>
      </div>
      <button v-if="!playing" class="film" aria-label="播放本期回顾" @click="play" @contextmenu.prevent>
        <img :src="item.poster" alt="">
        <span><van-icon name="play" /></span><time>00:12</time>
      </button>
      <video v-else ref="video" class="film" :src="item.film" :poster="item.poster" controls playsinline
        controlslist="nodownload noremoteplayback" disablepictureinpicture @contextmenu.prevent @ended="playing=false" />
    </template>
    <div class="pad">
      <template v-if="p.photosAllowed">
        <div class="line photos-title">
          <h2>活动照片</h2>
          <button class="link" @click="p.go('album',item.id)">全部照片<van-icon name="arrow" /></button>
        </div>
        <div class="strip">
          <button v-for="(img,i) in item.photos.slice(0,3)" :key="img" @click="p.go('album',item.id,String(i))">
            <img :src="img" :alt="'活动照片 '+(i+1)">
          </button>
        </div>
      </template>
      <section class="section">
        <h2>老师评语</h2><p class="text">{{ item.remark }}</p>
        <button class="link" @click="p.go('feedback',item.id)">{{ p.feedbackFor(item) ? '已提交反馈' : '评价本次活动' }}<van-icon name="arrow" /></button>
      </section>
      <p v-if="!p.photosAllowed" class="note">已关闭照片和视频查看，评语仍可阅读。</p>
      <button v-if="p.photosAllowed && item.group.length" class="row" @click="p.go('album',item.id,'group')"><van-icon name="friends-o" />公共相册<van-icon name="arrow" /></button>
      <button class="row" @click="p.go('homework',item.id)"><van-icon name="records-o" />学生作业<van-icon name="arrow" /></button>
      <dl class="info-list">
        <div><dt>本期身份</dt><dd>{{ item.role }}</dd></div>
        <div><dt>参加情况</dt><dd>已到场 · {{ item.role === '义工' ? '免费，不扣次数' : '已扣 1 次' }}</dd></div>
      </dl>
    </div>
  </main>

  <main v-else class="pad">
    <img class="future-photo" :src="item.cover" alt="">
    <h1>{{ titleOf(item) }}</h1>
    <p class="sub">{{ item.camp }} · ¥{{ item.price }} / 人</p>
    <div v-if="booked" class="note">
      <strong>{{ p.student.name }} 已报名</strong>
      <p>{{ item.result }}</p>
      <p v-if="item.notice === '改期通知'">{{ item.note }}</p>
    </div>
    <dl class="info-list">
      <div><dt>活动时间</dt><dd>{{ item.date }} {{ item.day }}<br>{{ item.time }} – {{ item.end }}</dd></div>
      <div><dt>集合地点</dt><dd>{{ item.place }}</dd></div>
      <div><dt>带队老师</dt><dd>{{ item.teacher }}</dd></div>
      <div><dt>携带物品</dt><dd>{{ item.items }}</dd></div>
    </dl>
    <h3 class="section">活动流程</h3>
    <ol><li v-for="step in item.plan" :key="step">{{ step }}</li></ol>
    <van-button v-if="!booked" round type="primary" block @click="sheet='signup'">去小程序报名</van-button>
    <van-button v-else round type="primary" block @click="p.go('notices')">查看项目通知</van-button>
    <button class="link" @click="sheet='help'">联系工作人员<van-icon name="arrow" /></button>
    <div v-if="sheet" class="shade" @click.self="sheet = ''">
      <section class="sheet" role="dialog" aria-modal="true">
        <div class="line"><h2>{{ sheet === 'signup' ? '去小程序报名' : '联系工作人员' }}</h2><button class="icon" aria-label="关闭" @click="sheet=''"><van-icon name="cross" /></button></div>
        <strong>{{ titleOf(item) }}</strong>
        <p v-if="sheet === 'signup'" class="text">报名、扣次和付款都在原小程序中办理。设计预览不会打开小程序，也不会重复扣款。</p>
        <p v-else class="text">请在微信里联系为你报名的客服，发送下方内容。</p>
        <p class="note">您好，我想咨询「{{ titleOf(item) }}」{{ booked ? '的活动安排。' : '，请发我这期的报名入口。' }}</p>
        <van-button round block type="primary" @click="sheet=''">知道了</van-button>
      </section>
    </div>
  </main>
</template>

<style scoped>
.event-title { padding-block: 18px 16px; border-bottom: 1px solid var(--line); }
.event-title h1 { font-size:clamp(22px,6.8cqw,28px); }
.event-title p { margin-top: 8px; color: var(--muted); }
.film-title { margin: 9px 0 6px; }
.film { display:block; position:relative; width:100%; aspect-ratio: 3 / 2; background:#172134; color:white; }
.film img { width:100%; height:100%; object-fit:cover; }
.film span { display:grid; place-items:center; position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); width:20cqw; height:20cqw; background:rgb(43 43 58 / 38%); border:2px solid white; border-radius:100%; font-size: 40px; }
.film time { position:absolute; right:17px; bottom:13px; text-shadow:0 1px 5px #000; }
.photos-title { margin:12px 0 5px; }
.strip { display:grid; grid-template-columns:repeat(3,1fr); gap:9px; }
.strip button { display:block; width:100%; aspect-ratio:.94; }
.strip img { width:100%; height:100%; border-radius:12px; object-fit:cover; }
.text { margin-bottom: 0; }
.listing { display:block; width:100%; text-align:left; margin:18px 0; }
.listing img, .future-photo { width:100%; height:44cqw; object-fit:cover; object-position:center 35%; border-radius:16px; margin: 0 0 14px; }
.listing strong { font-size:19px; }
.listing .muted { margin-top:4px; }
.notice { padding-block: 20px 10px; border-bottom:1px solid var(--line); }
.notice h3 { font-size:15px; color:var(--blue); }
.notice h2 { font-size:19px; margin-top:10px; }
ol { padding-left:22px; line-height:2; }
</style>
