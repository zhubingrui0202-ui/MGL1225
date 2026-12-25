<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowDown, ArrowRight, Close, Lock, Picture, VideoPlay } from '@element-plus/icons-vue'
import { maxReportMessage, maxReportProgress, requestArchive } from '../../../modules/growth/archive.js'
import ReportExportDialog from './ReportExportDialog.vue'

const props = defineProps({
  target: Object, student: Object, albums: Array, drafts: { type: Array, default: () => [] }, checking: Boolean,
})
const emit = defineEmits(['close', 'preview', 'saved', 'reload'])
const dialog = ref(null)
const body = ref(null)
const progressField = ref(null)
const report = ref(null)
const exporting = ref(false)
const startDate = ref(props.albums.at(-1)?.date || '')
const endDate = ref(props.albums[0]?.date || '')
const progress = ref('')
const message = ref('')
const busy = ref(false)
const error = ref('')
const leaving = ref('')
const controller = new AbortController()
let requestId

const sameRange = item => item.startDate === startDate.value && item.endDate === endDate.value
const existing = computed(() => props.drafts.find(sameRange))
const rangeHint = computed(() => {
  if (!startDate.value || !endDate.value) return '请选择开始和结束日期。'
  if (startDate.value > endDate.value) return '开始日期不能晚于结束日期。'
  if (!existing.value && !props.albums.some(a => a.date >= startDate.value && a.date <= endDate.value)) {
    return '这段时间没有活动记录，请调整日期或先补录活动。'
  }
  return ''
})
const dirty = computed(() => report.value &&
  (progress.value !== report.value.progress || message.value !== report.value.message))
const canSave = computed(() => report.value?.activities.length &&
  (!report.value.revision || report.value.changed || dirty.value))
const canExport = computed(() => report.value?.activities.length && report.value.revision && !canSave.value)
const volunteers = computed(() => report.value.activities.filter(item => item.role === '义工').length)
const timeline = computed(() => {
  const byId = new Map(props.albums.map(item => [item.id, item]))
  return report.value.activities.map(item => {
    const album = byId.get(item.id)
    return { ...item, album: album?.revision === item.revision ? album : null }
  })
})

watch([startDate, endDate, progress, message], () => {
  requestId = null
  error.value = ''
}, { flush: 'sync' })

function leave(action, discard = false) {
  if (busy.value) return
  if (dirty.value && !discard) {
    leaving.value = action
    return
  }
  if (action === 'close') return emit('close')
  report.value = null
  error.value = ''
  leaving.value = ''
  body.value.scrollTop = 0
}

function jumpToWriting() {
  progressField.value.focus({ preventScroll: true })
  progressField.value.labels[0].scrollIntoView({ block: 'start' })
}

function handleError(reason) {
  if (controller.signal.aborted) return
  if ([401, 403, 404].includes(reason.status)) {
    emit('close')
    emit('reload')
    return
  }
  error.value = reason.status ? reason.message : '请检查网络后重试，当前填写的内容仍在。'
}

async function openReport(range) {
  if (busy.value || props.checking) return
  if (range) {
    startDate.value = range.startDate
    endDate.value = range.endDate
  }
  if (rangeHint.value) return
  error.value = ''
  busy.value = true
  try {
    const result = await requestArchive('report', {
      ...props.target, startDate: startDate.value, endDate: endDate.value,
    }, controller.signal)
    if (controller.signal.aborted || result.report.studentId !== props.target.studentId) return
    report.value = result.report
    progress.value = result.report.progress
    message.value = result.report.message
    requestId = null
    await nextTick()
    body.value?.focus()
    if (body.value) body.value.scrollTop = 0
  } catch (reason) {
    handleError(reason)
  } finally {
    busy.value = false
  }
}

async function save() {
  if (!canSave.value || busy.value || props.checking || leaving.value) return
  error.value = ''
  busy.value = true
  const { startDate, endDate, revision, sourceKey } = report.value
  requestId ??= crypto.randomUUID()
  try {
    const { archive } = await requestArchive('save-report', {
      ...props.target, startDate, endDate, revision, sourceKey, requestId,
      progress: progress.value, message: message.value,
    }, controller.signal)
    if (controller.signal.aborted || archive.student.studentId !== props.target.studentId) return
    const saved = archive.reports.find(sameRange)
    Object.assign(report.value, {
      revision: saved.revision, changed: false, progress: progress.value, message: message.value,
    })
    requestId = null
    emit('saved', archive)
  } catch (reason) {
    handleError(reason)
  } finally {
    busy.value = false
  }
}

onMounted(() => dialog.value.showModal())
onBeforeUnmount(() => {
  controller.abort()
  dialog.value.close()
})
</script>

<template>
  <dialog ref="dialog" class="report" :class="{ expanded: report }" aria-labelledby="report-title"
    @cancel.prevent="leave('close')">
    <div class="panel">
      <header>
        <h2 id="report-title">成长报告</h2>
        <span class="private"><Lock aria-hidden="true" />仅管理员可见</span>
        <button type="button" class="close" aria-label="关闭成长报告" autofocus :disabled="busy" @click="leave('close')">
          <Close aria-hidden="true" />
        </button>
      </header>
      <p v-if="checking" role="status" class="notice">正在核对档案…</p>
      <div v-else ref="body" tabindex="-1" class="body">
        <template v-if="!report">
          <div class="identity">
            <span class="avatar" aria-hidden="true">{{ student.name.slice(0, 1) }}</span>
            <div><h3>{{ student.name }}</h3><p>学员编号 {{ student.studentId }}</p></div>
          </div>
          <form v-if="albums.length" @submit.prevent="openReport()">
            <div class="dates">
              <label>开始日期<input v-model="startDate" type="date" required :disabled="busy"></label>
              <label>结束日期<input v-model="endDate" type="date" required :disabled="busy"></label>
            </div>
            <p class="hint" role="status">{{ rangeHint || (existing
              ? '这段时间已有草稿，可以接着写。' : '包含起止当天的全部学员和义工经历。') }}</p>
            <button class="primary-action" type="submit" :disabled="busy || !!rangeHint">
              {{ busy ? '正在读取…' : existing ? '打开草稿' : '生成草稿' }}
            </button>
          </form>
          <p v-else class="hint">还没有活动记录。请先在学员档案中补录活动，再生成报告。</p>
          <section v-if="drafts.length" class="history">
            <h4>已保存的草稿</h4>
            <button v-for="draft in drafts" :key="draft.startDate + draft.endDate" type="button"
              :disabled="busy" @click="openReport(draft)">
              <span>{{ draft.startDate }} 至 {{ draft.endDate }}<small>上次保存于 {{ draft.updatedAt }}</small></span>
              <ArrowRight aria-hidden="true" />
            </button>
          </section>
          <p v-if="error" role="alert">{{ error }}</p>
        </template>
        <template v-else>
          <div class="cover">
            <div>
              <h3>{{ report.name }}的成长报告</h3>
              <p>{{ report.startDate }} 至 {{ report.endDate }}</p>
              <small>学员编号 {{ report.studentId }}</small>
            </div>
            <dl>
              <div><dt>参加活动</dt><dd>{{ report.activities.length }}<span> 场</span></dd></div>
              <div><dt>担任学员</dt><dd>{{ report.activities.length - volunteers }}<span> 场</span></dd></div>
              <div><dt>担任义工</dt><dd>{{ volunteers }}<span> 场</span></dd></div>
            </dl>
          </div>
          <p v-if="!report.activities.length" class="warning" role="alert">这段时间已没有活动。原来的文字已保留，请先核对活动日期。</p>
          <p v-else-if="report.changed" class="warning" role="alert">学员或活动资料已更新。已保留你写的文字，请对照最新记录后再保存。</p>
          <div class="columns">
            <section class="events">
              <div class="events-heading">
                <h4>活动经历与评语</h4>
                <button class="jump" type="button" :disabled="busy || !!leaving" @click="jumpToWriting">
                  填写报告<ArrowDown aria-hidden="true" />
                </button>
              </div>
              <article v-for="item in timeline" :key="item.id">
                <div class="meta"><time>{{ item.date }}</time>
                  <span :class="{ volunteer: item.role === '义工' }">{{ item.role }}</span>
                </div>
                <strong>{{ item.project }}<template v-if="item.period"> · 第 {{ item.period }} 期</template></strong>
                <p v-if="item.comment" class="comment">{{ item.comment }}</p>
                <p v-else class="hint">这场活动还没有老师评语。</p>
                <div v-if="item.album?.photos.length || item.album?.videos.length" class="media">
                  <button v-if="item.album.photos.length" type="button" aria-haspopup="dialog" @click="emit('preview', item.album, false)">
                    <Picture aria-hidden="true" />照片 {{ item.album.photos.length }} 张
                  </button>
                  <button v-if="item.album.videos.length" type="button" aria-haspopup="dialog" @click="emit('preview', item.album, true)">
                    <VideoPlay aria-hidden="true" />视频 {{ item.album.videos.length }} 段
                  </button>
                </div>
              </article>
            </section>
            <section class="writing" aria-label="填写报告">
              <label>成长表现
                <textarea ref="progressField" v-model="progress" rows="6" :maxlength="maxReportProgress"
                  :disabled="busy || !!leaving" placeholder="结合活动中的具体表现，写下孩子的变化。"></textarea>
              </label>
              <label>老师寄语
                <textarea v-model="message" rows="4" :maxlength="maxReportMessage"
                  :disabled="busy || !!leaving" placeholder="写一句鼓励，或给孩子一个小建议。"></textarea>
              </label>
              <p class="hint">两项都可以稍后再写。保存草稿不会发给家长。</p>
            </section>
          </div>
        </template>
      </div>
      <footer v-if="report && !checking">
        <template v-if="leaving">
          <p role="alert">还有文字没保存，要放弃这次修改吗？</p>
          <div class="actions">
            <button type="button" class="secondary-action" @click="leave(leaving, true)">放弃修改</button>
            <button type="button" class="primary-action" @click="leaving = ''">继续填写</button>
          </div>
        </template>
        <template v-else>
          <p v-if="error" role="alert">{{ error }}</p>
          <p v-else role="status">{{ busy ? '正在保存…' : canExport ? '草稿已保存' : '核对并保存后可导出 PDF' }}</p>
          <div class="actions">
            <button type="button" class="secondary-action" :disabled="busy" @click="leave('back')">重选日期</button>
            <button v-if="!canExport" type="button" class="primary-action" :disabled="busy || !canSave" @click="save">保存草稿</button>
            <button v-else type="button" class="primary-action" aria-haspopup="dialog"
              :disabled="busy" @click="exporting = true">导出 PDF</button>
          </div>
        </template>
      </footer>
    </div>
    <ReportExportDialog v-if="exporting" :target="target" :report="report" :checking="checking"
      @close="exporting = false" @reload="emit('close'); emit('reload')" />
  </dialog>
</template>

<style scoped>
.report { --pad: 24px; width: min(480px, 94vw); margin: auto; border-radius: var(--card); overflow-wrap: anywhere; }
.expanded { width: min(850px, 95vw); }
.panel { display: flex; flex-direction: column; max-height: 94dvh; }
header, footer, button, .identity, .cover, .private, .actions, .meta, .media { display: flex; align-items: center; gap: 10px; }
header, footer { flex: none; }
header { padding: 8px calc(var(--pad) - 10px) 8px var(--pad); border-bottom: 1px solid var(--line); }
h2 { font-size: 21px; }
h3 { font-size: 22px; }
h4, label { font-weight: 600; font-size: 17px; line-height: 1.45; color: var(--heading); }
svg { flex: none; width: 17px; height: 17px; fill: currentColor; }
button { min-height: 44px; color: var(--blue); }
.private { gap: 3px; color: var(--muted); font-size: 13px; }
.private svg { width: 14px; height: 14px; }
.close { margin-left: auto; width: 44px; justify-content: center; border-radius: 50%; color: var(--body-subtle); }
.close:hover { background: var(--sky); }
.body { overflow: auto; overscroll-behavior: contain; outline: none; padding: var(--pad); }
.notice { padding: var(--pad); }
.identity { margin-bottom: 20px; }
.identity p, small, .hint, .notice, .meta, footer p { font-size: 14px; color: var(--muted); }
.identity p, small { display: block; margin-top: 3px; }
.dates { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.dates label { font-size: 15px; }
input, textarea {
  display: block; width: 100%; min-width: 0; min-height: 44px; margin-top: 8px; padding: 10px 12px;
  border: 1px solid var(--chip); border-radius: 12px; background: var(--paper); color: var(--ink);
  font-size: 16px; line-height: 1.55; font-weight: 400;
}
input:focus, textarea:focus { outline: 2px solid var(--focus); outline-offset: 1px; }
textarea { resize: vertical; }
textarea::placeholder { color: var(--muted); }
.hint { margin-top: 10px; }
#app form .primary-action { width: 100%; margin-top: 20px; }
.history { margin-top: 26px; }
.history button { padding: 12px 0; width: 100%; justify-content: space-between; text-align: left; font-size: 16px; }
.history button + button { border-top: 1px solid var(--divider); }
.cover { border-radius: var(--card); background: var(--canvas); padding: 20px; justify-content: space-between; }
.cover p { font-size: 15px; margin-top: 6px; color: var(--body-subtle); }
dl { display: grid; grid-template-columns: repeat(3, 1fr); margin: 0; text-align: center; flex: none; }
dl div { padding: 0 18px; }
dl div + div { border-left: 1px solid var(--chip); }
dt { font-size: 14px; color: var(--body-subtle); }
dd { margin: 2px 0 0; font-size: 26px; font-weight: 600; color: var(--text-blue); line-height: 1.25; }
dd span { font-size: 14px; font-weight: 400; }
.columns { display: grid; grid-template-columns: 1.1fr 1fr; gap: 26px; margin-top: 22px; }
.columns section { min-width: 0; }
.events { padding-right: 24px; border-right: 1px solid var(--divider); }
.jump { display: none; font-size: 14px; gap: 4px; }
article { font-size: 16px; padding-top: 14px; }
article + article { border-top: 1px solid var(--divider); margin-top: 14px; }
.meta { margin-bottom: 6px; }
.meta span { color: var(--text-blue); background: var(--sky); border-radius: 5px; font-size: 13px; padding: 1px 6px; }
.meta .volunteer { background: #e4f6f2; color: var(--text-mint); }
.comment { margin-top: 4px; font-size: 15px; line-height: 1.65; white-space: pre-wrap; color: var(--body-subtle); }
.media { gap: 18px; }
.media button { font-size: 14px; gap: 5px; }
.writing label { display: block; }
.writing label + label { margin-top: 18px; }
footer { padding: 12px var(--pad); justify-content: space-between; border-top: 1px solid var(--line); }
.actions { flex: none; }
[role=alert] { font-size: 14px; color: var(--danger); }
.body [role=alert] { margin-top: 12px; }
.body .warning { padding: 10px 14px; border-radius: var(--control); color: var(--review-text); background: var(--review-bg); }
@container (min-width: 711px) {
  .writing { position: sticky; align-self: start; top: 0; }
}
@container (max-width: 710px) {
  .report { --pad: 16px; }
  .expanded { width: min(480px, 100vw); border-radius: 0; }
  .expanded .panel { height: 100dvh; max-height: 100dvh; }
  .expanded .body { flex: 1; }
  .cover { flex-direction: column; align-items: stretch; padding: 16px; gap: 16px; }
  .cover h3 { font-size: 20px; }
  dl div { padding: 0 2px; }
  dd { font-size: 23px; }
  .columns { display: flex; flex-direction: column; gap: 20px; }
  .events { border: 0; padding: 0; }
  .events-heading { display: flex; align-items: center; justify-content: space-between; margin: -10px 0; }
  .jump { display: flex; }
  .writing { border-top: 1px solid var(--line); padding-top: 16px; }
  footer { flex-direction: column; gap: 6px; padding: 8px var(--pad) max(10px, env(safe-area-inset-bottom)); }
  .actions { width: 100%; }
  .actions button { flex: 1; }
  .dates { gap: 8px; }
  input { padding-inline: 6px; font-size: 15px; }
}
@container (max-width: 375px) {
  .dates { grid-template-columns: 1fr; }
}
</style>
