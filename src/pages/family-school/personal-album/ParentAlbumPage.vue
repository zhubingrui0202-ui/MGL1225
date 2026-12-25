<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Button as VanButton } from 'vant'
import 'vant/es/button/style/index.mjs'
import { ArrowDown, ArrowLeft, Picture, Refresh } from '@element-plus/icons-vue'
import { requestAlbum } from '../../../modules/family-school/personal-albums.js'
import AlbumContent from './components/AlbumContent.vue'

const data = ref(null)
const selected = ref(new URLSearchParams(location.search).get('student'))
const albumId = ref(null)
const loading = ref(true)
const error = ref('')
const activeAlbum = computed(() => data.value?.albums.find(item => item.id === albumId.value))
const child = computed(() => data.value?.children.find(item => item.studentId === selected.value))
let request
let timer

function clear() {
  clearTimeout(timer)
  request?.abort()
  data.value = null
}

async function load(studentId = selected.value, background = false) {
  clearTimeout(timer)
  request?.abort()
  const current = new AbortController()
  request = current
  error.value = ''
  if (!background) loading.value = true
  if (studentId !== selected.value) {
    selected.value = studentId
    albumId.value = null
  }
  try {
    const result = await requestAlbum('mine', { studentId }, current.signal)
    if (current.signal.aborted) return
    selected.value = result.studentId
    if (!result.albums.some(a => a.id === albumId.value)) albumId.value = result.albums[0]?.id ?? null
    data.value = result
    history.replaceState(null, '', '?student=' + result.studentId)
  } catch {
    if (current.signal.aborted) return
    data.value = null
    error.value = '暂时无法读取相册，请检查连接后重试。'
  } finally {
    if (!current.signal.aborted) {
      loading.value = false
      timer = setTimeout(() => load(selected.value, true), 30000)
    }
  }
}

function onVisibility() {
  if (document.hidden) clear()
  else load()
}

onMounted(() => {
  load()
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', clear)
})
onBeforeUnmount(() => {
  clear()
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('pagehide', clear)
})
</script>

<template>
  <main>
    <header>
      <a :href="selected ? './notices?student=' + encodeURIComponent(selected) : './notices'"><ArrowLeft />项目通知</a>
      <h1>个人相册</h1>
      <button type="button" aria-label="刷新相册" :disabled="loading" @click="load()"><Refresh /></button>
    </header>
    <div class="page">
      <div v-if="data" class="choices">
        <div class="children" role="group" aria-label="选择孩子">
          <button v-for="student in data.children" :key="student.studentId" type="button"
            :aria-pressed="selected === student.studentId" @click="load(student.studentId)">{{ student.name }}</button>
        </div>
        <label v-if="!loading && data.albums.length > 1">
          切换活动<ArrowDown />
          <select v-model="albumId" aria-label="切换活动">
            <option v-for="item in data.albums" :key="item.id" :value="item.id">
              {{ item.project }} · 第 {{ item.period }} 期 · {{ item.day }}
            </option>
          </select>
        </label>
      </div>
      <div v-if="error" class="state" role="alert">
        <p>{{ error }}</p>
        <VanButton round type="primary" @click="load()">重新加载</VanButton>
      </div>
      <p v-else-if="loading" class="state" role="status">正在打开相册…</p>
      <AlbumContent v-else-if="activeAlbum" :key="activeAlbum.id + '-' + activeAlbum.version"
        :album="activeAlbum" :name="child.name" can-download />
      <div v-else-if="child" class="state">
        <Picture aria-hidden="true" />
        <h2>{{ child.name }}还没有个人相册</h2>
        <p>老师交付后，就能在这里看照片和评语了。</p>
        <VanButton plain round type="primary" @click="load()">刷新相册</VanButton>
      </div>
    </div>
  </main>
</template>

<style scoped>
main {
  --blue: #075cc0; --van-primary-color: #075cc0;
  min-height: 100dvh; background: white; color: #142338; font-size: 16px;
  padding-bottom: max(30px, env(safe-area-inset-bottom));
}
header, a, button, .choices, .children, label { display: flex; align-items: center; }
header { justify-content: space-between; position: relative; padding: max(7px, env(safe-area-inset-top)) 14px 7px; border-bottom: 1px solid #e8eef5; }
h1 { position: absolute; left: 50%; transform: translateX(-50%); color: inherit; font-size: 18px; }
a, button, label { color: var(--blue); min-height: 44px; gap: 4px; font-size: 15px; text-decoration: none; justify-content: center; }
svg { width: 17px; fill: currentColor; }
header button { min-width: 44px; }
header button svg { width: 21px; }
.page { padding: 0 clamp(16px, 5.4cqw, 24px); }
.choices { flex-wrap: wrap; gap: 4px; margin: 15px 0 22px; justify-content: space-between; }
.children { gap: 3px; border-radius: 24px; background: #f0f5fb; padding: 3px; }
.children button { min-height: 40px; color: #40516b; padding: 0 16px; border-radius: 22px; font-weight: 500; }
.children [aria-pressed=true] { background: white; color: var(--blue); box-shadow: 0 1px 5px #16365824; font-weight: 600; }
label { position: relative; }
label svg { width: 14px; }
label:focus-within { outline: 2px solid var(--blue); }
select { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
.state { text-align: center; margin-top: 14vh; color: #475970; font-size: 15px; }
.state svg { width: 46px; color: #547da7; }
.state p { margin: 12px 0 20px; }
.state h2 { font-size: 20px; color: #142338; margin-top: 16px; }
</style>
