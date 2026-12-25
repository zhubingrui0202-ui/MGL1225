<script setup>
import { computed } from 'vue'
import { Bell } from '@element-plus/icons-vue'
import { usePreview, titleOf } from '../../../../modules/family-school/parent-preview.js'

const p = usePreview()
const recent = computed(() => p.history[0])
</script>

<template>
  <main>
    <section class="hero">
      <img class="hero-photo" :src="p.image" :alt="p.student.name + '的首页封面'">
      <div class="hero-controls">
        <button class="child-pick" aria-label="切换孩子" @click="p.switchChild">
          <img v-if="p.student.avatar && p.photosAllowed" class="avatar" :src="p.student.avatar" alt="">
          <van-icon v-else name="user-circle-o" size="32" />
          {{ p.student.name }}<van-icon name="arrow-down" />
        </button>
        <button class="bell" aria-label="项目通知" @click="p.go('notices')">
          <Bell aria-hidden="true" /><i v-if="!p.read[p.child]" />
        </button>
      </div>
      <div class="hero-text">
        <h1>{{ p.featured ? titleOf(p.featured) : p.student.name + '的实践时光' }}</h1>
        <div class="line">
          <span>{{ p.featured?.date || '迷宫蓝共创书店' }}</span>
          <button @click="p.featured ? p.go('event',p.featured.id) : p.go('activities')">查看活动<van-icon name="arrow" /></button>
        </div>
      </div>
    </section>
    <div class="home-content pad">
      <button class="member-line" @click="p.go('member')">
        <strong><van-icon name="credit-pay" />{{ p.student.member }}</strong>
        <span>剩余 <b>{{ p.remaining }}</b> 次</span>
        <span>{{ p.student.expires }} 到期</span>
        <van-icon name="arrow" />
      </button>
      <button v-if="!p.isMan" class="note warm" @click="p.go('member')">会员还有 6 天到期，查看会员详情<van-icon name="arrow" /></button>
      <section>
        <div class="line next-title">
          <h2>下次活动</h2>
          <button class="link" @click="p.go('notices')">项目通知<van-icon name="arrow" /></button>
        </div>
        <button class="next-event" @click="p.go('event',p.booking.id)">
          <span class="date"><span>12月</span><b>{{ p.booking.date.slice(3,5) }}</b></span>
          <span class="grow details">
            <strong>{{ p.booking.name }}</strong>
            <span><van-icon name="clock-o" />{{ p.booking.day }} &nbsp;{{ p.booking.time }}</span>
            <span><van-icon name="location-o" />{{ p.booking.place }}</span>
          </span>
          <img :src="p.booking.cover" alt="">
        </button>
      </section>
      <section v-if="recent" class="separated">
        <h2>最新评语</h2>
        <button class="remark" @click="p.go('event',recent.id)">{{ recent.remark }}
          <small>{{ titleOf(recent) }}　{{ recent.date }} <van-icon name="arrow" /></small>
        </button>
      </section>
      <section class="separated">
        <h2>待办事项</h2>
        <button v-for="item in p.waitingWork" :key="item.id" class="row" @click="p.go('homework',item.id)">
          <van-icon name="records-o" /><span class="grow">{{ item.task }}<small>{{ titleOf(item) }}</small></span>
          <span class="tag">待交作业</span><van-icon name="arrow" />
        </button>
        <button v-for="item in p.waitingReview" :key="item.id" class="row" @click="p.go('feedback',item.id)">
          <van-icon name="star-o" /><span class="grow">{{ titleOf(item) }}</span>
          <span class="tag">待反馈</span><van-icon name="arrow" />
        </button>
        <p v-if="!p.waitingWork.length && !p.waitingReview.length" class="sub">暂时没有待交的作业或待反馈的活动。</p>
      </section>
    </div>
  </main>
</template>

<style scoped>
.hero { height: min(134cqw, 61.8cqh); min-height: 336px; position: relative; color: white; background: #5b4231; }
.hero-photo { width: 100%; height: 100%; object-fit: cover; object-position: center 38%; }
.hero-controls { position: absolute; top: calc(env(safe-area-inset-top) + 25px); left: 19px; right: 19px; display:flex; justify-content:space-between; }
.hero-controls button, .hero-text button { background: rgb(255 255 255 / 85%); backdrop-filter: blur(15px); color: #0b294d; border: 1px solid #ffffff73; border-radius: 60px; }
.child-pick { gap: 8px; padding: 4px 12px 4px 4px; font-size: 18px; font-weight: 650; }
.child-pick .van-icon-arrow-down { font-size: 15px; font-weight: 700; }
.bell { width: 45px; height: 45px; font-size: 25px; position: relative; }
.bell svg { width: 26px; height: 26px; fill: currentColor; }
.bell i { position: absolute; top: 2px; right: 1px; width: 12px; height: 12px; background: #ff7651; border-radius: 50%; }
.hero-text { position:absolute; bottom: 28px; left: 20px; right: 20px; text-shadow: 0 1px 8px #241402b3, 0 1px 2px #39200ad1; }
.hero-text h1 { font-size: clamp(21px,6.8cqw,28px); letter-spacing: -.2px; color: white; line-height: 1.25; }
.hero-text button { min-height: 36px; padding: 5px 13px; gap: 6px; font-size: 15px; color:#14387c; font-weight: 650; text-shadow:none; }
.hero-text .line { font-size: 16px; margin-top: 0; }
.home-content { position:relative; margin-top:-16px; border-radius: 24px 24px 0 0; background: #fff; }
.member-line { min-height: 76px; width: 100%; justify-content: space-between; color:#384c66; font-size: clamp(12px,3.7cqw,16px); border-bottom: 1px solid var(--line); }
.member-line strong { color: var(--blue); display:flex; align-items:center; gap: 5px; font-size: clamp(14px,4.2cqw,18px); }
.member-line strong i { font-size: 24px; }
.member-line span { display: block; padding-left: 3.3cqw; border-left: 1px solid #d3d9e1; line-height: 1; }
.member-line b { font-size: 1.23em; }
.member-line > i { font-size: 17px; }
.next-title { padding-top: 9px; }
.next-event { width: 100%; gap: 3.4cqw; text-align:left; padding: 8px 0 27px; }
.date { display:flex; flex-direction:column; align-items:center; padding-right: 4cqw; border-right: 1px solid var(--line); font-weight: 650; line-height:1.2; }
.date b { color:var(--blue); font-size: 10.8cqw; letter-spacing:-1px; }
.details { display: grid; gap: 6px; }
.details strong { font-size: 19px; }
.details span { display:flex; align-items:center; gap: 6px; font-size: clamp(13px,3.8cqw,16px); color: var(--muted); }
.next-event img { width: 24cqw; height: 23cqw; border-radius: 13px; object-fit: cover; }
@container (max-width:355px) {
  .next-event img { width: 18cqw; height: 19cqw; }
  .details strong { font-size:17px; }
}
.separated { border-top: 1px solid var(--line); padding: 22px 0 15px; }
.remark { display:block; text-align:left; margin-top:12px; line-height:1.75; color: var(--muted); }
</style>
