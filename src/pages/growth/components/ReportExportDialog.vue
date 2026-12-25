<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { Check, Close, Download, Upload } from '@element-plus/icons-vue'
import {
  activityPhotoUrl, coverArch, coverCrop, coverFrame, coverTitle, maxArchiveBytes, reportFilename, requestArchive,
} from '../../../modules/growth/archive.js'
import logo from '../../../assets/logo.png'
import bookstore from '../../../assets/bookstore.png'

const props = defineProps({ target: Object, report: Object, checking: Boolean })
const emit = defineEmits(['close', 'reload'])
const dialog = ref(null)
const picker = ref(null)
const link = ref(null)
const downloadUrl = ref('')
const error = ref('')
const busy = ref(false)
const loading = ref(false)
const outdated = ref(false)
const controller = new AbortController()
const { name, activities, startDate, endDate, studentId, revision, sourceKey } = props.report
const filename = reportFilename(props.report)
const volunteers = activities.filter(item => item.role === '义工').length
const counts = [activities.length, activities.length - volunteers, volunteers]
const photos = activities.flatMap(item => item.photoIds.map((photoId, index) => ({
  kind: 'activity', photoId, src: activityPhotoUrl(props.target, item.id, photoId),
  label: item.date + ' ' + item.project + ' · 第 ' + (index + 1) + ' 张',
})))
const includePhotos = ref(photos.length > 0)
const illustration = { kind: 'bookstore', src: bookstore, label: '书店插画' }
const selected = shallowRef(illustration)
const position = reactive({ x: .5, y: .5, zoom: 1 })
const dimensions = ref(null)
const frame = coverFrame
const preview = computed(() => {
  if (!dimensions.value) return null
  const { width, height } = dimensions.value
  const crop = coverCrop(width, height, position)
  const scaleX = frame.width / crop.width
  const scaleY = frame.height / crop.height
  return {
    x: frame.x - crop.left * scaleX, y: frame.y - crop.top * scaleY,
    width: width * scaleX, height: height * scaleY,
  }
})

function reset() {
  Object.assign(position, { x: selected.value.kind === 'bookstore' ? .25 : .5, y: .5, zoom: 1 })
}

function releaseUpload(photo) {
  if (photo.kind === 'upload') URL.revokeObjectURL(photo.src)
}

async function select(photo) {
  loading.value = true
  error.value = ''
  const image = new Image()
  image.src = photo.src
  try {
    await image.decode()
    if (controller.signal.aborted) return releaseUpload(photo)
    if (image.naturalWidth * image.naturalHeight > 80_000_000) throw new Error()
    releaseUpload(selected.value)
    selected.value = photo
    dimensions.value = { width: image.naturalWidth, height: image.naturalHeight }
    reset()
  } catch {
    releaseUpload(photo)
    error.value = '无法读取这张图片，请换一张较小的照片。'
  } finally {
    loading.value = false
  }
}

function upload() {
  const file = picker.value.files[0]
  picker.value.value = ''
  if (!file) return
  if (!file.size || file.size > maxArchiveBytes || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    error.value = '请选择不超过 20 MB 的 JPG、PNG 或 WebP 照片。'
    return
  }
  select({ kind: 'upload', file, src: URL.createObjectURL(file), label: '本次上传的封面照' })
}

const clamp = n => Math.max(0, Math.min(1, n))
let drag
function startDrag(event) {
  if (busy.value || !preview.value || selected.value.kind === 'bookstore' || !event.isPrimary) return
  const rect = event.currentTarget.getBoundingClientRect()
  drag = {
    ...position, startX: event.clientX, startY: event.clientY,
    dx: rect.width * (preview.value.width / frame.width - 1),
    dy: rect.height * (preview.value.height / frame.height - 1),
  }
  event.currentTarget.setPointerCapture(event.pointerId)
}

function move(event) {
  if (!drag || !event.currentTarget.hasPointerCapture(event.pointerId)) return
  if (drag.dx > 0) position.x = clamp(drag.x - (event.clientX - drag.startX) / drag.dx)
  if (drag.dy > 0) position.y = clamp(drag.y - (event.clientY - drag.startY) / drag.dy)
}

function nudge(event) {
  if (busy.value || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
  event.preventDefault()
  const axis = ['ArrowLeft', 'ArrowRight'].includes(event.key) ? 'x' : 'y'
  position[axis] = clamp(position[axis] + (['ArrowLeft', 'ArrowUp'].includes(event.key) ? .05 : -.05))
}

function clearDownload() {
  if (downloadUrl.value) URL.revokeObjectURL(downloadUrl.value)
  downloadUrl.value = ''
}

async function confirmExport() {
  if (busy.value || loading.value || props.checking || !preview.value || downloadUrl.value || outdated.value) return
  busy.value = true
  error.value = ''
  const { kind, photoId, file } = selected.value
  const data = new FormData()
  data.set('details', JSON.stringify({
    ...props.target, startDate, endDate, revision, sourceKey, confirmed: true,
    includePhotos: includePhotos.value, cover: { kind, photoId, ...position },
  }))
  if (file) data.set('media', file)
  try {
    const blob = await requestArchive('export-report', props.target, controller.signal, data)
    if (controller.signal.aborted) return
    if (props.checking || document.hidden) {
      error.value = '请回到当前档案后重新确认导出。'
      return
    }
    if (!blob.size || blob.type !== 'application/pdf') throw new Error()
    downloadUrl.value = URL.createObjectURL(blob)
    await nextTick()
    link.value?.click()
  } catch (reason) {
    if (controller.signal.aborted) return
    if ([401, 403, 404].includes(reason.status)) return emit('reload')
    outdated.value = reason.status === 409
    error.value = reason.status ? reason.message : '未能下载 PDF，请检查连接后重试。草稿仍然保留。'
  } finally {
    busy.value = false
  }
}

function close() {
  if (!busy.value) emit(outdated.value ? 'reload' : 'close')
}

watch(() => props.checking, checking => {
  if (checking && downloadUrl.value) emit('close')
})
onMounted(() => {
  dialog.value.showModal()
  select(illustration)
})
onBeforeUnmount(() => {
  controller.abort()
  releaseUpload(selected.value)
  clearDownload()
  dialog.value.close()
})
</script>

<template>
  <dialog ref="dialog" class="pdf-dialog" aria-labelledby="export-report-title" @cancel.prevent="close">
    <header>
      <h3 id="export-report-title">导出成长报告</h3>
      <button type="button" aria-label="关闭导出窗口" :disabled="busy" @click="close"><Close /></button>
    </header>
    <p v-if="checking" class="checking" role="status">正在核对档案…</p>
    <div v-show="!checking" class="content">
      <div class="proof">
        <svg class="page" viewBox="0 0 595.28 841.89" role="img" :aria-label="name + '的成长报告封面预览'">
          <defs>
            <clipPath id="report-cover-arch"><path :d="coverArch()" /></clipPath>
            <path id="cover-leaves" d="M0 0 Q25 0 50 -19 M10 -1 Q9 -6 15 -11 Q15 -5 10 -1 M16 -2 Q22 4 29 2 Q23 -3 16 -2 M23 -4 Q23 -12 28 -17 Q29 -9 23 -4 M31 -8 Q37 -3 44 -6 Q37 -11 31 -8 M37 -11 Q37 -18 43 -23 Q43 -16 37 -11 M44 -15 Q52 -14 58 -21 Q49 -20 44 -15" fill="#C19962" stroke="#C19962" />
          </defs>
          <rect width="100%" height="100%" fill="#FBF7ED" />
          <rect x="19" y="19" width="557.28" height="803.89" fill="none" stroke="#C19962" stroke-width=".7" />
          <rect x="23" y="23" width="549.28" height="795.89" fill="none" stroke="#E5D4B8" stroke-width=".5" />
          <image :href="logo" x="42.3" y="36.6" width="144.4" height="35" />
          <path fill="#092C9B" d="M489 0 H549 V81 L519 71 L489 81Z" />
          <path fill="#E3B76E" d="M519 16 L521 21 L525 23 L521 25 L519 30 L517 25 L513 23 L517 21Z" />
          <text x="519" y="51" fill="white" font-size="15">{{ endDate.slice(0, 4) }}</text>
          <path stroke="#C19962" d="M194 104 H249 M346 104 H402 M288 203 H308" />
          <text x="298" y="109" fill="#A7712A" font-size="14" letter-spacing="5">社会实践</text>
          <text v-for="line in coverTitle(name)" :key="line.y" x="298" :y="line.y" :font-size="line.size"
            :letter-spacing="line.size * .06" :stroke-width="line.size * .02" stroke="#102D69">{{ line.value }}</text>
          <g fill="#526275" font-size="14" letter-spacing="1.2">
            <text x="229" y="207">{{ startDate.replaceAll('-', '.') }}</text>
            <text x="367" y="207">{{ endDate.replaceAll('-', '.') }}</text>
          </g>
          <path :d="coverArch(5)" fill="none" stroke="#C19962" />
          <use href="#cover-leaves" transform="translate(58 274) scale(.87)" />
          <use href="#cover-leaves" transform="translate(537 274) scale(-.87 .87)" />
          <image v-if="preview" v-bind="preview" :href="selected.src" preserveAspectRatio="none"
            clip-path="url(#report-cover-arch)" />
          <path stroke="#C19962" stroke-width=".7" d="M220 688 V753 M375 688 V753" />
          <g v-for="(count, i) in counts" :key="i" :transform="'translate(' + (143 + i * 155) + ' 0)'">
            <text x="-8" y="721" font-size="37">{{ count }}</text>
            <text :x="String(count).length * 9 + 4" y="720" font-size="13">场</text>
            <text y="753" font-size="12" letter-spacing="1.8">{{ ['参加活动', '担任学员', '担任义工'][i] }}</text>
          </g>
          <rect v-if="selected.kind !== 'bookstore' && !downloadUrl" class="drag" v-bind="frame" fill="transparent"
            tabindex="0" aria-label="拖动照片或按方向键调整位置" @keydown="nudge"
            @pointerdown="startDrag" @pointermove="move" @lostpointercapture="drag = null" />
        </svg>
      </div>
      <div class="settings">
        <h4>{{ name }}<span>学员编号 {{ studentId }}</span></h4>
        <p>{{ startDate }} 至 {{ endDate }} · 共 {{ activities.length }} 场</p>
        <div v-if="downloadUrl" class="ready" role="status">
          <strong><Check />PDF 已生成</strong>
          <p>已请求下载。若没有自动保存，请点下方链接。</p>
          <a ref="link" :href="downloadUrl" :download="filename"><Download />{{ filename }}</a>
          <p>请保存好文件，只发给这名孩子的家长。</p>
        </div>
        <fieldset v-else :disabled="busy || loading || outdated">
          <legend>封面照片</legend>
          <div class="choices" role="group" aria-label="选择封面">
            <button type="button" class="upload" @click="picker.click()"><Upload />上传照片</button>
            <button v-for="photo in [illustration, ...photos]" :key="photo.src" type="button"
              :title="photo.label" :aria-label="photo.label" :aria-pressed="selected.src === photo.src"
              @click="select(photo)">
              <img :src="photo.src" alt="" loading="lazy">
              <Check v-if="selected.src === photo.src" />
            </button>
          </div>
          <input ref="picker" type="file" accept="image/jpeg,image/png,image/webp" hidden @change="upload">
          <p>{{ selected.kind === 'bookstore'
            ? (photos.length ? '可选本期活动照片，也可单独上传一张。' : '这段时间没有活动照片，可单独上传。')
            : selected.label }}</p>
          <div v-if="selected.kind !== 'bookstore'" class="adjust">
            <label for="cover-zoom">缩放</label>
            <input id="cover-zoom" v-model.number="position.zoom" type="range" min="1" max="3" step="0.01">
            <button type="button" @click="reset">重置</button>
          </div>
          <p v-if="selected.kind !== 'bookstore'">拖动封面照片调整位置。<button type="button" class="inline" @click="select(illustration)">改用书店插画</button></p>
          <p v-if="selected.kind === 'upload'">单独上传的照片仅用于本次导出。</p>
          <label v-if="photos.length" class="include">
            <input v-model="includePhotos" type="checkbox">内页附上每场活动的第一张照片
          </label>
          <p class="note">请核对孩子、照片和评语。空白内容会略过，内部观察和录音不会导出。</p>
        </fieldset>
      </div>
    </div>
    <footer v-if="!checking">
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-else role="status">{{ busy ? '正在生成 PDF…' : loading ? '正在读取照片…' : '仅下载，不会自动发布或发送。' }}</p>
      <div class="actions">
        <button v-if="downloadUrl || outdated" type="button" class="primary-action" @click="close">{{ outdated ? '返回档案' : '完成' }}</button>
        <template v-else>
          <button type="button" class="secondary-action" :disabled="busy" @click="close">取消</button>
          <button type="button" class="primary-action" :disabled="busy || loading || !preview" @click="confirmExport">
            <Download />{{ busy ? '生成中…' : '确认导出' }}
          </button>
        </template>
      </div>
    </footer>
  </dialog>
</template>

<style scoped>
.pdf-dialog {
  --pad: 24px; display: flex; flex-direction: column; width: min(770px, 95vw);
  margin: auto; border-radius: var(--card); overflow-wrap: anywhere;
}
.pdf-dialog:not([open]) { display: none; }
header, footer, .actions, .adjust, .include, button, .ready strong, a {
  display: flex; align-items: center; gap: 10px;
}
header, footer { flex: none; justify-content: space-between; }
header { padding: 8px calc(var(--pad) - 10px) 8px var(--pad); border-bottom: 1px solid var(--line); }
h3 { font-size: 21px; }
button, a { color: var(--blue); min-height: 44px; justify-content: center; }
button svg, .ready svg { width: 17px; height: 17px; flex: none; fill: currentColor; }
header button { color: var(--body-subtle); border-radius: 50%; width: 44px; }
header button:hover { background: var(--sky); }
p, h4 span { color: var(--muted); font-size: 14px; line-height: 1.55; }
.checking { padding: var(--pad); }
.content { display: grid; grid-template-columns: 45% 55%; overflow: auto; overscroll-behavior: contain; }
.proof { display: grid; place-items: center; padding: 22px; background: var(--canvas); }
.page {
  display: block; width: 100%; max-width: 300px; user-select: none; box-shadow: 0 6px 20px rgb(31 61 94 / 13%);
  font-family: Georgia, "Songti SC", SimSun, serif; text-anchor: middle; fill: #102d69; letter-spacing: normal;
}
.drag { touch-action: none; cursor: grab; }
.drag:active { cursor: grabbing; }
.drag:focus-visible { outline: 3px solid var(--focus); }
.settings { padding: var(--pad); min-width: 0; align-self: center; }
h4 { font-size: 20px; margin-bottom: 4px; }
h4 span { display: inline-block; font-weight: 400; margin-left: 12px; }
fieldset { min-inline-size: 0; padding: 0; border: 0; border-top: 1px solid var(--divider); margin: 18px 0 0; }
legend { padding: 0 12px 0 0; color: var(--heading); font-weight: 600; }
.choices {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(53px, 1fr)); gap: 10px;
  padding: 6px 3px 10px; margin: 0 -3px; max-height: 154px; overflow: auto;
}
.choices button {
  position: relative; width: 100%; min-width: 0; aspect-ratio: 1; border: 1px solid var(--chip);
  border-radius: 12px; background: var(--canvas);
}
.choices img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; border-radius: 11px; }
.choices [aria-pressed=true] { outline: 2px solid var(--blue); outline-offset: 1px; }
.choices [aria-pressed=true] svg {
  position: absolute; right: 3px; bottom: 3px; background: var(--blue); color: white; border-radius: 50%; padding: 2px;
}
.choices .upload { flex-direction: column; gap: 4px; font-size: 13px; white-space: nowrap; }
.adjust { font-size: 14px; margin-top: 6px; }
input { margin: 0; accent-color: var(--blue); }
.adjust input { flex: 1; min-width: 0; height: 40px; }
.adjust button { min-width: 44px; }
.inline { display: inline; min-height: 0; }
.include { margin: 12px 0 0; font-size: 15px; min-height: 44px; cursor: pointer; }
.include input { width: 18px; height: 18px; flex: none; }
.note { padding: 12px 14px; background: var(--canvas); border-radius: 12px; margin-top: 12px; color: var(--body-subtle); }
footer { padding: 12px var(--pad); border-top: 1px solid var(--line); }
.actions { flex: none; }
[role=alert] { color: var(--danger); }
.ready { margin-top: 24px; }
.ready strong { color: var(--text-mint); margin-bottom: 8px; }
.ready a { justify-content: flex-start; padding-block: 10px; font-size: 15px; }
@container (max-width: 710px) {
  .pdf-dialog { --pad: 16px; width: min(480px, 100vw); height: 100dvh; border-radius: 0; }
  .content { display: block; flex: 1; }
  .proof { padding: 14px; }
  .page { max-width: min(54vw, 23dvh); }
  .settings { padding-block: 10px; }
  h4 { font-size: 18px; }
  fieldset { margin-top: 12px; }
  .choices { grid-template-columns: repeat(auto-fill, minmax(52px, 1fr)); gap: 8px; max-height: 143px; }
  .include { margin-top: 4px; }
  .note { margin-top: 6px; }
  footer { flex-direction: column; gap: 6px; padding: 8px var(--pad) max(10px, env(safe-area-inset-bottom)); }
  .actions { width: 100%; }
  .actions button { flex: 1; }
}
</style>
