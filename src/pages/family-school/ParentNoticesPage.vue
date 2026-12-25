<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Bell, Picture, Refresh, SwitchButton } from '@element-plus/icons-vue'
import BrandName from '../../components/BrandName.vue'
import { submitAccount } from '../../shared/session.js'
import { requestNotices } from '../../modules/family-school/project-notices.js'
import NoticeContent from './components/NoticeContent.vue'

const data = ref(null)
const selected = ref(new URLSearchParams(location.search).get('student'))
const loading = ref(true)
const error = ref('')
let request
let timer

async function load(studentId = selected.value, background = false) {
  clearTimeout(timer)
  request?.abort()
  const current = new AbortController()
  request = current
  if (!background) loading.value = true
  error.value = ''
  try {
    const response = await requestNotices('mine', { studentId }, current.signal)
    if (current.signal.aborted) return
    data.value = response
    selected.value = response.studentId
  } catch {
    if (current.signal.aborted) return
    data.value = null
    error.value = '暂时无法获取最新通知，请检查连接后重试。'
  } finally {
    if (!current.signal.aborted) {
      loading.value = false
      timer = setTimeout(() => load(selected.value, true), 30000)
    }
  }
}

function hide() {
  request?.abort()
  clearTimeout(timer)
  data.value = null
}

function visibilityChanged() {
  if (document.hidden) hide()
  else load()
}

async function logout() {
  hide()
  try {
    await submitAccount('logout')
  } catch {
    error.value = '退出未成功，请检查连接后重试。'
  }
}

onMounted(() => {
  load()
  document.addEventListener('visibilitychange', visibilityChanged)
})
onBeforeUnmount(() => {
  hide()
  document.removeEventListener('visibilitychange', visibilityChanged)
})
</script>

<template>
  <div class="family">
    <header>
      <BrandName />
      <button type="button" @click="logout"><SwitchButton />退出登录</button>
    </header>
    <main>
      <div class="heading">
        <h1>项目通知</h1>
        <a v-if="data && !loading" :href="'./albums?student=' + selected"><Picture />个人相册</a>
        <button type="button" aria-label="刷新通知" :disabled="loading" @click="load()"><Refresh /></button>
      </div>
      <div v-if="error" class="state" role="alert">{{ error }}<button type="button" @click="load()">重新加载</button></div>
      <template v-else-if="data">
        <p>{{ data.parent }} · 家长端试用</p>
        <div class="children" role="group" aria-label="选择孩子">
          <button v-for="student in data.children" :key="student.studentId" type="button"
            :aria-pressed="selected === student.studentId" @click="load(student.studentId)">
            {{ student.name }}
          </button>
        </div>
      </template>
      <p v-if="loading" role="status" class="state">正在查看最新通知…</p>
      <template v-else-if="data">
        <div v-if="!data.notices.length" class="state">
          <Bell /><h2>暂时没有项目通知</h2>
          <p>有新安排时，会显示在这里。</p>
        </div>
        <section v-for="item in data.notices" :key="item.id" class="card" :class="item.kind">
          <NoticeContent :notice="item" />
          <time>发布于 {{ item.publishedAt }}</time>
        </section>
      </template>
    </main>
  </div>
</template>

<style scoped>
.family { padding-bottom: max(28px, env(safe-area-inset-bottom)); }
header, .heading, .children, button { display: flex; align-items: center; }
header, .heading { justify-content: space-between; }
header {
  padding: max(6px, env(safe-area-inset-top)) 16px 6px; background: var(--paper);
  border-bottom: 1px solid var(--line);
}
header :deep(img) { width: 120px; }
header :deep(span) { display: none; }
button { min-height: 44px; min-width: 44px; justify-content: center; gap: 6px; font-size: 15px; color: var(--blue); }
svg { flex: none; fill: currentColor; width: 17px; height: 17px; }
main { padding: 18px 16px; }
h1 { font-size: 30px; }
p, time { font-size: 14px; color: var(--muted); }
.heading button { background: var(--paper); border-radius: 50%; }
.heading a { display: flex; gap: 5px; align-items: center; color: var(--blue); min-height: 44px; margin: 0 12px 0 auto; text-decoration: none; font-size: 16px; }
.children { gap: 10px; flex-wrap: wrap; margin: 18px 0; }
.children button { background: var(--paper); border: 1px solid var(--line); border-radius: var(--pill); padding: 6px 20px; font-size: 16px; }
.children [aria-pressed=true] { color: white; border-color: var(--blue); background: var(--blue); }
.card, .state { background: var(--paper); border: 1px solid var(--line); border-radius: var(--card); padding: 20px; margin-top: 14px; }
.card.change { border-top: 4px solid var(--text-gold); }
.card.cancel { border-top: 4px solid var(--danger); }
time { display: block; margin-top: 18px; border-top: 1px solid var(--divider); padding-top: 14px; font-size: 13px; }
.state { padding: 44px 16px; text-align: center; }
.state button { margin: auto; }
.state svg { color: var(--blue); width: 30px; height: 30px; }
h2 { margin: 8px 0; font-size: 18px; }
</style>
