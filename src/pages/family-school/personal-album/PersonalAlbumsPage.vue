<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowLeft, ArrowRight, Picture, Plus, Refresh } from '@element-plus/icons-vue'
import { ElButton } from 'element-plus'
import 'element-plus/es/components/button/style/css.mjs'
import { Button as VanButton } from 'vant'
import 'vant/es/button/style/index.mjs'
import StaffHeader from '../../../components/StaffHeader.vue'
import { counts, fileUrl, requestAlbum } from '../../../modules/family-school/personal-albums.js'
import AlbumEditor from './components/AlbumEditor.vue'

const ActionButton = document.documentElement.dataset.area === 'mobile' ? VanButton : ElButton
const albums = ref([])
const students = ref([])
const editing = ref(null)
const error = ref('')
const message = ref('')
const loading = ref(true)
const hidden = ref(document.hidden)
const filter = ref('全部')
const filtered = computed(() => albums.value.filter(a => filter.value === '全部' || filter.value === (a.delivered ? '已交付' : '草稿')))
const cover = album => album.media.find(f => f.mime.startsWith('image/'))
let controller

async function load() {
  controller?.abort()
  const request = new AbortController()
  controller = request
  loading.value = true
  error.value = ''
  try {
    const result = await requestAlbum('list', {}, request.signal)
    if (request.signal.aborted) return
    students.value = result.students
    albums.value = result.albums.map(album => ({
      ...album, name: result.students.find(student => student.studentId === album.studentId).name,
    }))
    hidden.value = false
  } catch {
    if (request.signal.aborted) return
    error.value = '暂时无法读取相册，请检查连接再试。'
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}

function open(album = null) {
  message.value = ''
  editing.value = { album }
}

function close(result = '') {
  editing.value = null
  message.value = result
  if (result) filter.value = '全部'
  load()
}

function visibilityChanged() {
  if (document.hidden) {
    controller?.abort()
    hidden.value = true
  } else load()
}

onMounted(() => {
  load()
  document.addEventListener('visibilitychange', visibilityChanged)
})
onBeforeUnmount(() => {
  controller?.abort()
  document.removeEventListener('visibilitychange', visibilityChanged)
})
</script>

<template>
  <div class="staff-page albums">
    <StaffHeader active="notices" username="admin" />
    <main>
      <a href="./notices"><ArrowLeft />项目通知</a>
      <div class="heading">
        <h1>个人相册</h1>
        <button type="button" class="reload" aria-label="刷新相册" :disabled="loading" @click="message = ''; load()"><Refresh /></button>
        <component :is="ActionButton" class="primary-action" :disabled="loading || !!error || hidden" @click="open()">
          <Plus />新建相册
        </component>
      </div>
      <p class="hint">仅限虚构家庭试用，文件保存在本机。</p>
      <p v-if="message" class="success" role="status">{{ message }}</p>
      <div v-if="error" class="empty" role="alert">{{ error }}<button type="button" @click="load">重新加载</button></div>
      <p v-else-if="hidden || (loading && !albums.length)" class="empty" role="status">正在读取相册…</p>
      <template v-else>
        <div v-if="albums.length" class="filters" role="group" aria-label="按交付状态筛选">
          <button v-for="key in ['全部', '草稿', '已交付']" :key="key" :aria-pressed="filter === key"
            type="button" @click="filter = key; message = ''">{{ key }}</button>
        </div>
        <div v-if="!filtered.length" class="empty">
          <Picture aria-hidden="true" />
          <h2>{{ albums.length ? '暂时没有符合条件的相册' : '还没有个人相册' }}</h2>
          <p v-if="!albums.length">点「新建相册」，为到场的孩子整理照片和评语。</p>
        </div>
        <div v-else class="grid">
          <button v-for="album in filtered" :key="album.id" type="button" class="album" :disabled="loading"
            aria-haspopup="dialog" @click="open(album)">
            <span class="cover">
              <img v-if="cover(album)" :src="fileUrl(album, cover(album), '?thumb=1')" alt="" loading="lazy">
              <Picture v-else aria-hidden="true" />
              <span>{{ counts(album.media) }}</span>
            </span>
            <span class="info">
              <span class="row">
                <strong>{{ album.name }}</strong>
                <span>{{ album.studentId }} · {{ album.role }}</span>
                <span class="status" :class="{ done: album.delivered }">{{ album.delivered ? '已交付' : '草稿' }}</span>
              </span>
              <span class="title">{{ album.project }} · 第 {{ album.period }} 期</span>
              <time>{{ album.day }}</time>
              <span class="more">{{ album.delivered ? '查看相册' : '继续编辑' }}<ArrowRight /></span>
            </span>
          </button>
        </div>
      </template>
    </main>
    <AlbumEditor v-if="editing" v-show="!hidden" :students="students" :initial="editing.album" @close="close" />
  </div>
</template>

<style scoped>
.albums { --gutter: clamp(20px, 4.4cqw, 80px); padding-bottom: max(36px, env(safe-area-inset-bottom)); }
main { width: min(calc(100% - 2 * var(--gutter)), 1120px); margin: 12px auto; overflow-wrap: anywhere; }
a, .heading, .row, .filters, .more, .reload { display: flex; align-items: center; }
a, button { color: var(--blue); min-height: 44px; }
a { display: inline-flex; gap: 4px; font-size: 15px; text-decoration: none; }
a:hover { text-decoration: underline; }
svg { width: 18px; fill: currentColor; flex: none; }
.heading { gap: 6px; margin-top: 5px; }
.reload { width: 44px; justify-content: center; }
.heading :deep(.primary-action span) { display: inline-flex; align-items: center; gap: 5px; }
#app .heading .primary-action { margin-left: auto; }
.hint, time, .row { font-size: 14px; color: var(--muted); }
.hint { margin-top: 10px; }
.success { color: var(--text-mint); font-size: 16px; margin-top: 16px; }
.filters { margin: 22px 0 17px; gap: 6px; }
.filters button { padding: 6px 20px; font-size: 16px; border-radius: var(--pill); color: var(--body-subtle); }
.filters [aria-pressed=true] { background: var(--paper); color: var(--blue); box-shadow: 0 1px 5px #13528f18; font-weight: 600; }
.grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 22px; }
.album, .empty { background: var(--paper); border: 1px solid var(--line); border-radius: var(--card); }
.album { overflow: hidden; text-align: left; display: flex; flex-direction: column; }
.album:hover { border-color: #8ec1f6; }
.cover { aspect-ratio: 1.67; width: 100%; display: grid; place-items: center; position: relative; background: var(--sky); }
.cover img { position: absolute; width: 100%; height: 100%; object-fit: cover; object-position: center 20%; inset: 0; }
.cover span { position: absolute; bottom: 12px; right: 14px; color: white; font-size: 13px; background: #0b2138bd; border-radius: var(--pill); padding: 4px 10px; }
.cover svg, .empty svg { width: 48px; color: #6c98c4; }
.info { display: grid; width: 100%; padding: 17px 20px 10px; gap: 6px; }
.row { gap: 10px; }
strong { color: var(--heading); font-size: 20px; }
.status { margin-left: auto; padding: 3px 9px; color: var(--text-gold); background: var(--tint-gold); font-size: 13px; border-radius: 7px; }
.done { color: var(--text-mint); background: #e4f6f2; }
.title { font-size: 17px; color: var(--ink); }
.more { justify-content: flex-end; font-size: 15px; gap: 5px; border-top: 1px solid var(--divider); padding-top: 12px; margin: 5px 0 4px; }
.more svg { width: 14px; }
.empty { text-align: center; padding: 60px 20px; margin-top: 24px; }
.empty h2 { font-size: 22px; margin: 12px auto; }
.empty p { font-size: 16px; color: var(--muted); }
.empty button { display: block; margin: 12px auto; }
@container (max-width: 940px) { .grid { grid-template-columns: repeat(2, minmax(0,1fr)); } }
@container (max-width: 625px) {
  .albums { --gutter: 16px; }
  main { margin-top: 4px; }
  .grid { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .heading { gap: 0; }
  .filters { margin: 16px 0; }
}
</style>
