<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { Close, Plus } from '@element-plus/icons-vue'
import { albumLimit, counts, fileUrl, missingContent, readAlbum, requestAlbum, sizeHint, today } from '../../../../modules/family-school/personal-albums.js'
import AlbumContent from './AlbumContent.vue'

const props = defineProps({ students: Array, initial: Object })
const emit = defineEmits(['close'])
const dialog = ref(null)
const body = ref(null)
const picker = ref(null)
const saved = ref(props.initial)
const previewKey = ref(null)
const form = reactive({
  studentId: props.initial?.studentId || '', project: props.initial?.project || '',
  period: props.initial?.period || '', role: props.initial?.role || '学员',
  day: props.initial?.day || '', attended: !!props.initial, remark: props.initial?.remark || '',
})
const student = computed(() => props.students.find(s => s.studentId === form.studentId))
const preview = computed(() => !!saved.value?.delivered || !!previewKey.value)
const media = ref(props.initial?.media.slice() || [])
const error = ref('')
const busy = ref(false)
const confirm = ref('')
const controller = new AbortController()
const snapshot = () => JSON.stringify([form, media.value.map(f => f.id || f.url)])
let baseline = snapshot()
watch(snapshot, () => { error.value = '' })
watch(() => [form.studentId, form.project, form.period, form.role, form.day], () => {
  form.attended = false
}, { flush: 'sync' })

function release(file) {
  if (file.url) URL.revokeObjectURL(file.url)
}

function addFiles(event) {
  const chosen = Array.from(event.target.files)
  event.target.value = ''
  if (!chosen.length) return
  if (chosen.some(file => !file.size || !/\.(jpg|jpeg|webp|png|mp4|webm)$/i.test(file.name))) {
    error.value = '请选择非空的 JPG、PNG、WebP 照片或 MP4、WebM 视频。'
    return
  }
  if ([...media.value, ...chosen].reduce((sum, f) => sum + f.size, 0) > albumLimit) {
    error.value = sizeHint
    return
  }
  for (const file of chosen) media.value.push({
    file, size: file.size, url: URL.createObjectURL(file),
    mime: /\.(webm|mp4)$/i.test(file.name) ? 'video/local' : 'image/local',
  })
}

function remove(index) {
  release(media.value[index])
  media.value.splice(index, 1)
}

async function showStep() {
  error.value = ''
  confirm.value = ''
  await nextTick()
  body.value?.focus()
  if (body.value) body.value.scrollTop = 0
}

function close() {
  if (busy.value) return
  if (confirm.value) confirm.value = ''
  else if (snapshot() !== baseline) confirm.value = 'discard'
  else emit('close', previewKey.value ? '已保留预览时的草稿，家长暂时看不到。' : '')
}

async function submit(task) {
  if (busy.value) return
  error.value = ''
  busy.value = true
  try {
    await task()
  } catch (reason) {
    if (!controller.signal.aborted) error.value = reason instanceof TypeError
      ? '暂时无法确认保存结果，请检查连接，再刷新列表核对。' : reason.message
  } finally {
    busy.value = false
  }
}

function save(previewing) {
  const { album, error: problem } = readAlbum(form, props.students)
  const incomplete = problem || (previewing && missingContent(album, media.value))
  if (incomplete) {
    error.value = incomplete + (problem ? '' : ' 也可以先保存草稿。')
    return
  }
  submit(async () => {
    const payload = new FormData()
    payload.append('details', JSON.stringify({
      ...album, attended: form.attended, id: saved.value?.id || 0, version: saved.value?.version || 0,
      keepIds: media.value.filter(f => f.id).map(f => f.id), preview: previewing,
    }))
    for (const file of media.value) if (file.file) payload.append('media', file.file)
    const result = await requestAlbum('draft', payload, controller.signal)
    if (controller.signal.aborted) return
    if (!previewing) return emit('close', student.value.name + '的草稿已保存，家长暂时看不到。')
    media.value.forEach(release)
    saved.value = result.album
    media.value = result.album.media.slice()
    Object.assign(form, album, { attended: true })
    baseline = snapshot()
    previewKey.value = result.previewKey
    await showStep()
  })
}

function finish(action) {
  const { id, version, studentId } = saved.value
  submit(async () => {
    await requestAlbum(action, { id, version, studentId, previewKey: previewKey.value, confirmed: true }, controller.signal)
    if (controller.signal.aborted) return
    emit('close', action === 'deliver'
      ? student.value.name + '的个人相册已交付，对应的试用家长可以查看了。'
      : '已撤回并保留为草稿，家长无法再打开本期相册。')
  })
}

function warnBeforeLeaving(event) {
  if (snapshot() !== baseline || busy.value) {
    event.preventDefault()
    event.returnValue = true
  }
}
onMounted(() => {
  dialog.value.showModal()
  window.addEventListener('beforeunload', warnBeforeLeaving)
})
onBeforeUnmount(() => {
  controller.abort()
  media.value.forEach(release)
  window.removeEventListener('beforeunload', warnBeforeLeaving)
})
</script>

<template>
  <dialog ref="dialog" class="editor" aria-labelledby="album-title" @cancel.prevent="close">
    <header>
      <div>
        <h2 id="album-title">{{ saved?.delivered ? '已交付相册' : preview ? '家长视角预览' : saved ? '继续编辑' : '新建相册' }}</h2>
        <p v-if="student">{{ student.name }}（{{ student.studentId }}）· {{ form.role }} · {{ form.project || '待填项目' }} · 第 {{ form.period || '—' }} 期</p>
      </div>
      <button type="button" aria-label="关闭相册" :disabled="busy" @click="close"><Close /></button>
    </header>

    <div ref="body" class="body" tabindex="-1">
      <template v-if="preview">
        <div class="audience">
          <strong>可查看的家长</strong>　{{ student.parents.join('、') }}
          <p v-if="saved.delivered">{{ saved.updatedBy }} 于 {{ saved.updatedAt }} 完成交付</p>
          <p v-else>草稿已保存。请核对评语、照片和视频，确认无误后再交付。</p>
        </div>
        <AlbumContent class="preview" :album="saved" :name="student.name" />
      </template>
      <fieldset v-else :disabled="busy">
        <div class="fields">
          <label>到场孩子
            <select v-model="form.studentId" :disabled="!!saved || media.length > 0 || !!form.remark">
              <option disabled value="">请选择孩子</option>
              <option v-for="s in students" :key="s.studentId" :value="s.studentId">{{ s.name }}（{{ s.studentId }}）</option>
            </select>
          </label>
          <label>本期身份
            <select v-model="form.role"><option>学员</option><option>义工</option></select>
          </label>
          <label>项目名称
            <input v-model="form.project" maxlength="100" placeholder="如 小小书店店长" :readonly="!!saved">
          </label>
          <label>第几期
            <input v-model.number="form.period" type="number" inputmode="numeric" min="1" max="99999" placeholder="如 3" :readonly="!!saved">
          </label>
          <label class="full">活动日期
            <input v-model="form.day" type="date" :max="today()">
          </label>
        </div>
        <div class="audience">
          <p v-if="student">对应家长　<strong>{{ student.parents.join('、') }}</strong></p>
          <label class="check"><input v-model="form.attended" type="checkbox" :disabled="!student">我已核对孩子和期次，确认本期实际到场</label>
        </div>
        <label class="remark">老师评语 <small>交付必填</small>
          <textarea v-model="form.remark" :disabled="!student" rows="3" maxlength="4000" placeholder="记录孩子在本期活动中的表现…"></textarea>
        </label>
        <div class="media-head">
          <strong>个人照片和视频</strong>
          <button type="button" :disabled="!student" @click="picker.click()"><Plus />添加文件</button>
          <input ref="picker" type="file" multiple hidden accept=".jpg,.jpeg,.png,.webp,.mp4,.webm" @change="addFiles">
        </div>
        <p>交付至少需要 1 张个人照片，视频选填。仅用虚构素材。</p>
        <p>JPG、PNG、WebP、MP4、WebM，合计不超过 100 MB。</p>
        <div v-if="media.length" class="files">
          <div v-for="(file, i) in media" :key="file.id || file.url">
            <img v-if="file.mime.startsWith('image/')" :src="file.url || fileUrl(saved, file, '?thumb=1')" :alt="'照片 ' + (i+1)">
            <video v-else :src="file.url || fileUrl(saved, file)" playsinline controls preload="metadata" />
            <button type="button" :aria-label="'移除文件 ' + (i+1)" @click="remove(i)">移除</button>
          </div>
        </div>
        <p v-if="media.length">{{ counts(media) }}</p>
        <p v-if="saved" class="last">{{ saved.updatedBy }} 上次保存于 {{ saved.updatedAt }}</p>
      </fieldset>
    </div>

    <footer>
      <template v-if="confirm">
        <p v-if="confirm === 'discard'">放弃还没保存的修改？</p>
        <p v-else>撤回后家长无法继续查看，已下载的文件会保留在家长设备上。</p>
        <p v-if="error" role="alert">{{ error }}</p>
        <div class="actions">
          <button class="secondary-action" type="button" :disabled="busy" @click="close">取消</button>
          <button v-if="confirm === 'discard'" class="danger" type="button" @click="emit('close')">放弃修改</button>
          <button v-else class="danger" type="button" :disabled="busy" @click="finish('withdraw')">确认撤回</button>
        </div>
      </template>
      <template v-else>
        <p v-if="error" role="alert">{{ error }}</p>
        <p v-else-if="busy" role="status">正在保存，请稍候…</p>
        <p v-else-if="!preview">预览时会先保存草稿。</p>
        <div v-if="saved?.delivered" class="actions">
          <button class="danger" type="button" @click="confirm = 'withdraw'">撤回交付</button>
          <button class="secondary-action" type="button" @click="close">关闭</button>
        </div>
        <div v-else-if="preview" class="actions">
          <button class="secondary-action" type="button" :disabled="busy" @click="previewKey = null; showStep()">返回修改</button>
          <button class="primary-action" type="button" :disabled="busy" @click="finish('deliver')">完成交付</button>
        </div>
        <div v-else class="actions">
          <button class="secondary-action" type="button" :disabled="busy" @click="save(false)">保存草稿</button>
          <button class="primary-action" type="button" :disabled="busy" @click="save(true)">预览交付</button>
        </div>
      </template>
    </footer>
  </dialog>
</template>

<style scoped>
.editor {
  --pad: 24px; margin: auto; width: min(620px, 96vw); max-height: 94dvh; border-radius: var(--card);
  flex-direction: column; overflow-wrap: anywhere;
}
.editor[open] { display: flex; }
header, footer, .media-head, .actions, button, .check { display: flex; align-items: center; gap: 10px; }
header, footer, .media-head { justify-content: space-between; flex: none; }
header { border-bottom: 1px solid var(--line); padding: 10px calc(var(--pad) - 10px) 10px var(--pad); }
header h2 { font-size: 21px; }
header p { margin-top: 4px; max-height: 64px; overflow-y: auto; }
button { min-width: 44px; min-height: 44px; color: var(--blue); justify-content: center; font-size: 16px; gap: 4px; }
svg { width: 18px; fill: currentColor; }
.body { padding: var(--pad); overflow: auto; overscroll-behavior: contain; outline: none; }
fieldset { border: 0; padding: 0; min-width: 0; margin: 0; }
.fields { display: grid; grid-template-columns: minmax(0, 1.65fr) minmax(96px, 1fr); gap: 14px 12px; }
.full { grid-column: 1/-1; }
label, .media-head { display: block; font-size: 15px; font-weight: 500; min-width: 0; }
.media-head { display: flex; margin-top: 10px; }
p, small { font-size: 14px; color: var(--muted); line-height: 1.55; font-weight: 400; }
input:not([type=checkbox],[type=file]), select, textarea {
  display: block; width: 100%; min-width: 0; padding: 9px 10px; min-height: 44px; margin-top: 5px;
  background: var(--paper); color: var(--ink); border: 1px solid var(--chip); border-radius: 12px; font-size: 16px; font-weight: 400;
}
select:disabled, input[readonly] { background: var(--pearl); color: var(--muted); }
input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 2px solid var(--focus); }
textarea { resize: vertical; }
.audience { background: var(--pearl); padding: 12px 14px; border-radius: 12px; margin: 16px 0; font-size: 15px; }
.audience:first-child { margin-top: 0; }
.check { min-height: 40px; line-height: 1.45; cursor: pointer; }
.check input { flex: none; width: 18px; height: 18px; margin: 0; accent-color: var(--blue); }
.files { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 12px; margin-top: 16px; }
.files img, .files video { display: block; width: 100%; aspect-ratio: 1.25; border-radius: 10px; object-fit: cover; object-position: center 24%; background: var(--sky); }
.files button { margin: auto; font-size: 14px; }
.last { margin-top: 12px; }
.preview { max-width: 390px; margin: 22px auto 10px; }
footer { border-top: 1px solid var(--line); padding: 12px var(--pad); flex-wrap: wrap; }
.actions { margin-left: auto; }
.danger, [role=alert] { color: var(--danger); }
@container (max-width: 650px) {
  .editor { --pad: 16px; width: min(100vw, 480px); height: 100dvh; max-height: 100dvh; border-radius: 0; }
  header { padding-top: max(8px, env(safe-area-inset-top)); }
  .body { flex: 1; }
  .files { grid-template-columns: repeat(2, minmax(0,1fr)); }
  footer { flex-direction: column; gap: 6px; padding: 8px var(--pad) max(10px, env(safe-area-inset-bottom)); }
  .actions { width: 100%; }
  .actions button { flex: 1; }
}
</style>
