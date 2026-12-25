<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, ChatDotSquare, Close, Document, EditPen, Plus, VideoPlay } from '@element-plus/icons-vue'
import { activityPhotoUrl } from '../../../modules/growth/archive.js'
import ActivityForm from './ActivityForm.vue'
import GrowthReportDialog from './GrowthReportDialog.vue'
import ObservationDialog from './ObservationDialog.vue'

const props = defineProps({ target: Object, student: Object, activities: Array, reports: Array, checking: Boolean })
const emit = defineEmits(['updated', 'reload'])
const filter = ref('')
const editing = ref(null)
const reporting = ref(false)
const observationActivityId = ref(null)
const observationActivity = computed(() => props.activities.find(item => item.id === observationActivityId.value))
const message = ref('')
const viewer = ref(null)
const album = ref(null)
const index = ref(0)
const mediaError = ref(false)
const current = computed(() => album.value?.items[index.value])
const counts = computed(() => {
  const total = props.activities.length
  const volunteers = props.activities.filter(item => item.role === '义工').length
  return [
    { role: '', label: '参加活动', count: total },
    { role: '学员', label: '担任学员', count: total - volunteers },
    { role: '义工', label: '担任义工', count: volunteers },
  ]
})
const albums = computed(() => props.activities.map(({ id, project, media, revision, date }) => ({
  id, project, revision, date, photos: media.filter(file => file.mime.startsWith('image/')),
  videos: media.filter(file => file.mime.startsWith('video/')),
})))
const visible = computed(() => props.activities.map((item, index) => ({ ...item, ...albums.value[index] }))
  .filter(item => !filter.value || item.role === filter.value))

function mediaUrl(activityId, fileId) {
  return activityPhotoUrl(props.target, activityId, fileId)
}

async function openAlbum(item, video) {
  album.value = { id: item.id, project: item.project, items: video ? item.videos : item.photos, video }
  index.value = 0
  mediaError.value = false
  await nextTick()
  viewer.value?.showModal()
}

function closeAlbum() {
  viewer.value?.close()
  album.value = null
}

watch(() => props.checking, checking => { if (checking) closeAlbum() })

function saved(archive) {
  message.value = editing.value.id ? '活动记录已更新。' : '活动已记入' + props.student.name + '的成长档案。'
  editing.value = null
  filter.value = ''
  emit('updated', archive)
}
</script>

<template>
  <section aria-label="参加过的活动">
    <div class="counts" role="group" aria-label="按活动身份查看">
      <button v-for="item in counts" :key="item.label" type="button" :aria-pressed="filter === item.role"
        @click="filter = item.role">
        {{ item.label }}<span><strong>{{ item.count }}</strong> 场</span>
      </button>
    </div>
    <button type="button" class="report-link" aria-haspopup="dialog" @click="reporting = true; message = ''">
      <Document aria-hidden="true" />生成成长报告
      <span v-if="reports?.length">{{ reports.length }} 份草稿</span>
      <ArrowRight aria-hidden="true" />
    </button>
    <div class="heading">
      <h3>{{ filter ? filter + '经历' : '活动记录' }}</h3>
      <button type="button" class="add" aria-haspopup="dialog" @click="editing = {}; message = ''">
        <Plus aria-hidden="true" />补录活动
      </button>
    </div>
    <p v-if="message" role="status">{{ message }}</p>
    <p v-if="!visible.length" class="empty">
      {{ filter ? '还没有担任' + filter + '的记录。' : '还没有活动记录。点「补录活动」添加孩子参加过的活动。' }}
    </p>
    <article v-for="item in visible" :key="item.id">
      <div class="line">
        <time>{{ item.date }}</time>
        <span class="role" :class="{ volunteer: item.role === '义工' }">{{ item.role }}</span>
        <button type="button" class="observe" aria-haspopup="dialog" @click="observationActivityId = item.id; message = ''">
          <ChatDotSquare aria-hidden="true" />导师观察
          <span v-if="item.observations.length">{{ item.observations.length }} 条</span>
        </button>
        <button type="button" aria-haspopup="dialog" @click="editing = item; message = ''"><EditPen aria-hidden="true" />编辑</button>
      </div>
      <h4>{{ item.project }}<template v-if="item.period"> · 第 {{ item.period }} 期</template></h4>
      <p class="comment"><strong>老师评语</strong>{{ item.comment || '暂无评语' }}</p>
      <div v-if="item.media.length" class="media">
        <button v-if="item.photos.length" type="button" aria-haspopup="dialog" @click="openAlbum(item, false)">
          <img :src="mediaUrl(item.id, item.photos[0].id)" loading="lazy" alt="">
          <span>照片 {{ item.photos.length }} 张</span>
        </button>
        <button v-if="item.videos.length" type="button" aria-haspopup="dialog" @click="openAlbum(item, true)">
          <VideoPlay aria-hidden="true" /><span>视频 {{ item.videos.length }} 段</span>
        </button>
      </div>
    </article>
  </section>

  <ActivityForm v-if="editing" :activity="editing" :target="target" :student="student" :checking="checking"
    @close="editing = null" @saved="saved" @reload="editing = null; emit('reload')" />
  <GrowthReportDialog v-if="reporting" :target="target" :student="student"
    :drafts="reports" :albums="albums" :checking="checking" @preview="openAlbum"
    @close="reporting = false" @saved="emit('updated', $event)" @reload="emit('reload')" />
  <ObservationDialog v-if="observationActivity" :key="observationActivity.id" :activity="observationActivity"
    :target="target" :student="student" :checking="checking" @close="observationActivityId = null"
    @saved="emit('updated', $event)" @reload="emit('reload')" />

  <dialog v-if="album" ref="viewer" class="viewer" aria-labelledby="media-title"
    @click.self="closeAlbum" @cancel.prevent="closeAlbum">
    <header>
      <h3 id="media-title">{{ student.name }} · {{ album.project }}</h3>
      <button type="button" autofocus aria-label="关闭预览" @click="closeAlbum"><Close aria-hidden="true" /></button>
    </header>
    <div class="stage">
      <p v-if="mediaError" role="alert">无法打开，请检查连接或文件格式后重试。</p>
      <video v-else-if="album.video" :key="current.id" :src="mediaUrl(album.id, current.id)"
        aria-label="活动视频" controls playsinline autoplay @error="mediaError = true"></video>
      <img v-else :key="current.id" :src="mediaUrl(album.id, current.id)" :alt="album.project + '第 ' + (index + 1) + ' 张照片'"
        @error="mediaError = true">
    </div>
    <footer>
      <button v-if="album.items.length > 1" type="button" :disabled="!index" @click="mediaError = false; index--">
        <ArrowLeft aria-hidden="true" />上一个
      </button>
      <span aria-live="polite">{{ index + 1 }} / {{ album.items.length }}</span>
      <button v-if="album.items.length > 1" type="button" :disabled="index === album.items.length - 1"
        @click="mediaError = false; index++">下一个<ArrowRight aria-hidden="true" /></button>
    </footer>
  </dialog>
</template>

<style scoped>
button, .heading, .line, .media, header, footer { display: flex; gap: 8px; align-items: center; }
button { justify-content: center; min-height: 44px; color: var(--blue); font-size: 14px; gap: 4px; }
svg { fill: currentColor; width: 16px; height: 16px; flex: none; }
.counts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 16px; }
.counts button {
  color: var(--body-subtle); border: 1px solid var(--line); border-radius: 14px; flex-direction: column;
  padding: 10px 0; font-size: 14px; gap: 0;
}
.counts button[aria-pressed=true] { background: var(--sky); border-color: var(--blue); color: var(--text-blue); }
.counts strong { font-size: 25px; font-variant-numeric: tabular-nums; }
.report-link {
  margin-top: 12px; padding: 0 14px; width: 100%; gap: 8px; justify-content: flex-start;
  background: var(--pearl); border: 1px solid var(--line); border-radius: 13px; font-size: 15px;
}
.report-link:hover { background: var(--sky); }
.report-link span { font-size: 13px; color: var(--muted); }
.report-link svg:last-child { margin-left: auto; }
.heading, header { justify-content: space-between; }
.heading { margin: 22px 0 12px; }
.add { border-radius: var(--pill); background: var(--blue); color: white; padding: 0 16px; font-size: 15px; }
.add:hover { background: var(--focus); }
.empty, article { border-radius: 16px; border: 1px solid var(--line); padding: 18px; }
.empty { color: var(--muted); padding-block: 26px; text-align: center; font-size: 15px; }
article + article { margin-top: 14px; }
.line { margin: -10px 0 2px; color: var(--muted); font-size: 14px; }
.observe { margin-left: auto; margin-right: 8px; }
.observe span { background: var(--sky); border-radius: var(--pill); padding: 1px 7px; font-size: 12px; }
.role { background: var(--tint-blue); color: var(--text-blue); font-size: 13px; border-radius: 6px; padding: 2px 8px; }
.volunteer { background: #e4f6f2; color: var(--text-mint); }
h4 { font-size: 19px; line-height: 1.4; }
.comment { font-size: 16px; white-space: pre-wrap; line-height: 1.65; margin-top: 10px; }
.comment strong { margin-right: 10px; font-size: 14px; color: var(--muted); }
.media { margin-top: 14px; gap: 12px; }
.media button { position: relative; width: min(148px, 48%); height: 94px; border-radius: 12px; background: var(--sky); overflow: hidden; }
.media img { width: 100%; height: 100%; object-fit: cover; }
.media svg { width: 32px; height: 32px; margin-bottom: 21px; }
.media span { position: absolute; bottom: 6px; left: 8px; font-size: 13px; }
.media img + span { background: rgb(10 38 72 / 78%); color: white; border-radius: 6px; padding: 2px 7px; }
[role="status"] { color: var(--text-mint); font-size: 15px; margin-bottom: 12px; }
.viewer { width: min(920px, 96vw); border-radius: 16px; margin: auto; }
header, footer { padding: 6px 16px; }
header h3 { font-size: 17px; max-height: 12dvh; overflow: auto; }
header button { min-width: 44px; }
.stage { display: grid; place-items: center; background: #102639; color: white; min-height: 140px; }
.stage img, video { width: 100%; height: min(65dvh, calc(100dvh - 165px)); object-fit: contain; }
footer { justify-content: center; gap: 15px; font-size: 14px; }
@container (max-width: 480px) {
  article { padding: 14px; }
  .line { gap: 6px; flex-wrap: wrap; }
  .observe { margin-right: 0; }
  .observe svg { display: none; }
  .media button { height: 82px; }
  .counts button { font-size: 13px; }
}
@container (max-width: 360px) {
  .line { font-size: 13px; gap: 4px; }
  .line svg { display: none; }
  .observe span { padding-inline: 4px; }
}
</style>
