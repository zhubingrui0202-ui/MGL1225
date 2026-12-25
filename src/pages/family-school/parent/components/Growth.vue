<script setup>
import { computed, ref, watch } from 'vue'
import { usePreview, titleOf, pictures } from '../../../../modules/family-school/parent-preview.js'
import logo from '../../../../assets/logo.png'

const p = usePreview()
const filter = ref(p.filters.growth || '全部')
watch(filter, kind => { p.filters.growth = kind })
const page = p.route.page
const count = role => p.history.filter(e => e.role === role).length
const visible = computed(() => p.history.filter(e => filter.value === '全部' || filter.value === e.role))
</script>

<template>
  <main v-if="page === 'growth'" class="pad">
    <div class="line title-row">
      <h1>成长档案</h1>
      <button class="link" @click="p.switchChild">{{ p.student.name }}<van-icon name="arrow-down" /></button>
    </div>
    <div class="growth-head">
      <img :src="pictures.illustration" alt="">
      <div>
        <h2>{{ p.student.name }}</h2>
        <p>参加 {{ p.history.length }} 场活动</p>
        <span>学员 {{ count('学员') }} 场　义工 {{ count('义工') }} 场</span>
      </div>
    </div>
    <div class="shortcuts">
      <button @click="p.history.length ? p.go('report') : p.inform('还没有已发布的成长报告。')"><van-icon name="description-o" />成长报告</button>
      <button @click="p.go('galleries')"><van-icon name="photo-o" />我的相册</button>
      <button @click="p.go('tasks')"><van-icon name="records-o" />学生作业</button>
    </div>
    <h2>活动经历</h2>
    <div class="filter">
      <button v-for="kind in ['全部','学员','义工']" :key="kind" :aria-pressed="filter === kind" @click="filter=kind">{{ kind }}</button>
    </div>
    <button v-for="e in visible" :key="e.id" class="row" @click="p.go('event',e.id)">
      <img v-if="p.photosAllowed" :src="e.cover" alt="">
      <span class="grow"><strong>{{ titleOf(e) }}</strong><small>{{ e.date }} · {{ e.role }}</small></span>
      <van-icon name="arrow" />
    </button>
    <p v-if="!visible.length" class="empty">还没有对应的活动经历。</p>
  </main>

  <main v-else-if="page === 'galleries'" class="pad">
    <button class="link" @click="p.switchChild">{{ p.student.name }}<van-icon name="arrow-down" /></button>
    <template v-if="p.photosAllowed && p.history.length">
      <button v-for="e in p.history" :key="e.id" class="row" @click="p.go('album',e.id)">
        <img :src="e.cover" alt="">
        <span class="grow"><strong>{{ titleOf(e) }}</strong>
          <small>{{ e.date }}</small><small>个人照片 {{ e.photos.length }} 张{{ e.clip ? ' · 视频 1 段' : '' }}</small>
        </span><van-icon name="arrow" />
      </button>
      <button class="row" @click="p.go('films')"><van-icon name="video-o" />往期回顾<van-icon name="arrow" /></button>
    </template>
    <p v-else class="empty"><van-icon name="photo-o" />{{ p.photosAllowed ? '收到活动照片后，会在这里按期展示。' : '当前未开启照片和视频查看。' }}</p>
  </main>

  <main v-else class="report">
    <section class="cover">
      <img class="logo" :src="logo" alt="迷宫蓝共创书店">
      <h1>{{ p.student.name }}的成长报告</h1>
      <p>2026.10.18　—　2026.12.20</p>
      <img class="portrait" :src="p.photosAllowed ? pictures.sharing : pictures.illustration" alt="成长报告封面">
      <div class="line">
        <span><b>{{ p.history.length }}</b> 场<br>参加活动</span>
        <span><b>{{ count('学员') }}</b> 场<br>担任学员</span>
        <span><b>{{ count('义工') }}</b> 场<br>担任义工</span>
      </div>
    </section>
    <section class="pad section">
      <h2>成长表现</h2>
      <p class="text">从第一次主动整理书架，到向小读者介绍一本书，小满渐渐愿意站到大家面前，认真听完问题再回答。</p>
      <button v-for="e in p.history" :key="e.id" class="row" @click="p.go('event',e.id)">
        <span><strong>{{ titleOf(e) }}</strong><small>{{ e.date }} · {{ e.role }}</small><small>{{ e.remark }}</small></span><van-icon name="arrow" />
      </button>
      <h2 class="section">老师寄语</h2>
      <p class="text">小满，下次遇到一本好书，试着用自己的话说说最喜欢的那一页。期待听你讲故事！</p>
    </section>
  </main>
</template>

<style scoped>
.growth-head { background:#edf6ff; border-radius:18px; display:flex; align-items:center; justify-content:space-between; overflow:hidden; }
.growth-head img { width:40%; height:145px; object-fit:cover; object-position:50% 30%; }
.growth-head div { flex:1; padding:15px; }
.growth-head p { margin:8px 0 3px; }
.growth-head span { font-size:14px; color:var(--muted); }
.shortcuts { display:flex; justify-content:space-around; margin: 16px 0 25px; }
.shortcuts button { flex:1; flex-direction:column; font-size:15px; gap:7px; padding:10px 0; }
.shortcuts i { font-size:26px; color:var(--blue); }
.cover { padding:24px; margin: 0 16px; background:#fff9ed; text-align:center; border:1px solid #dab783; color:#102d69; }
.cover .logo { width:114px; margin:0 auto 14px; }
.cover h1, .report h2, .cover b { font-family: 'Songti SC', SimSun, serif; }
.cover p { font-size:14px; margin:10px 0 20px; }
.portrait { width:100%; aspect-ratio: 1.2; object-fit:cover; object-position:50% 34%; border-radius:50% 50% 0 0 / 29% 29% 0 0; outline:1px solid #b8833e; outline-offset:4px; }
.cover .line { margin-top:22px; font-size:14px; }
.cover b { font-size:24px; }
</style>
