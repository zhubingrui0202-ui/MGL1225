<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Camera, Close } from '@element-plus/icons-vue'
import { maxActivityBytes, requestArchive } from '../../../modules/growth/archive.js'

const props = defineProps({ activity: Object, student: Object, target: Object, checking: Boolean })
const emit = defineEmits(['close', 'saved', 'reload'])
const original = props.activity
const form = ref({
  project: original.project ?? '', period: original.period || '', date: original.date ?? '',
  role: original.role ?? '学员', comment: original.comment ?? '',
})
const initial = JSON.stringify(form.value)
const dialog = ref(null)
const picker = ref(null)
const files = ref([])
const busy = ref(false)
const discard = ref(false)
const error = ref('')
const denied = ref(false)
const tooLarge = computed(() => files.value.reduce((total, file) => total + file.size, 0) > maxActivityBytes)
const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const requestId = crypto.randomUUID()
const controller = new AbortController()

function choose() {
  const added = Array.from(picker.value.files)
  picker.value.value = ''
  error.value = ''
  for (const file of added) {
    if (!file.size || !/\.(jpe?g|png|webp|mp4|webm)$/i.test(file.name)) {
      error.value = '已跳过空文件或不支持的格式。'
    } else if (!files.value.some(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) {
      files.value.push(file)
    }
  }
}

function cancel() {
  if (busy.value) return
  if (denied.value) return emit('reload')
  if (JSON.stringify(form.value) === initial && !files.value.length) return emit('close')
  discard.value = true
}

async function save() {
  if (busy.value || props.checking || tooLarge.value || discard.value || denied.value) return
  error.value = ''
  if (!form.value.project.trim()) {
    error.value = '请填写活动名称。'
    return
  }
  busy.value = true
  const payload = new FormData()
  payload.set('details', JSON.stringify({
    ...form.value, period: Number(form.value.period), ...props.target, requestId,
    activityId: original.id ?? null, revision: original.revision,
  }))
  for (const file of files.value) payload.append('media', file)
  try {
    const { archive } = await requestArchive('record', props.target, controller.signal, payload)
    if (!controller.signal.aborted) emit('saved', archive)
  } catch (reason) {
    denied.value = [401, 403, 404].includes(reason.status)
    error.value = denied.value ? '这份档案已不可用。' : reason.status ? reason.message : '未能确认保存结果，请检查连接后重试。'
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
  <dialog ref="dialog" class="activity-form" aria-labelledby="form-title" @cancel.prevent="cancel">
    <form @submit.prevent="save">
      <header>
        <h3 id="form-title">{{ original.id ? '编辑活动记录' : '补录活动' }}</h3>
        <p>{{ student.name }} · 学员编号 {{ student.studentId }}</p>
      </header>
      <div class="body">
        <fieldset :disabled="busy || denied || discard || checking">
          <label>活动名称<input v-model="form.project" autofocus required maxlength="100" placeholder="例如 小小书店店长"></label>
          <div class="pair">
            <label>活动日期<input v-model="form.date" type="date" required :max="today"></label>
            <label>第几期（选填）<input v-model="form.period" type="number" inputmode="numeric" min="1" max="99999" placeholder="填数字"></label>
          </div>
          <div role="radiogroup" aria-label="本场身份" class="roles">
            本场身份
            <label v-for="role in ['学员', '义工']" :key="role">
              <input v-model="form.role" type="radio" name="role" :value="role">{{ role }}
            </label>
          </div>
          <label>老师评语（选填）<textarea v-model="form.comment" rows="3" maxlength="4000" placeholder="填写孩子这次活动中的表现"></textarea></label>
          <input ref="picker" type="file" hidden multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" @change="choose">
          <button type="button" class="media-picker" @click="picker.click()"><Camera aria-hidden="true" />添加照片或视频</button>
          <p>支持 JPG、PNG、WebP、MP4 和 WebM。本次合计最多 100 MB。</p>
          <p v-if="original.media?.length">已保存的 {{ original.media.length }} 个文件会保留。</p>
          <div v-for="(file, i) in files" :key="i" class="file">
            <span>{{ file.name }}</span>
            <button type="button" :aria-label="'移除 ' + file.name" @click="files.splice(i, 1)"><Close aria-hidden="true" /></button>
          </div>
          <p class="help">{{ target.isDemo ? '示例记录会在服务重启时清除。' : '只保存在本机的成长档案里。' }}家长看不到，不扣会员次数。</p>
        </fieldset>
      </div>
      <footer>
        <p v-if="tooLarge || error" role="alert">{{ tooLarge ? '本次文件超过 100 MB，请移除部分文件再保存。' : error }}</p>
        <div v-if="denied"><button type="button" @click="emit('reload')">重新查看</button></div>
        <template v-else-if="discard">
          <p role="alert">还没保存，确定要放弃这次填写吗？</p>
          <div>
            <button type="button" @click="discard = false">继续填写</button>
            <button type="button" class="discard" @click="emit('close')">放弃填写</button>
          </div>
        </template>
        <div v-else>
          <button type="button" :disabled="busy" @click="cancel">取消</button>
          <button class="primary-action" type="submit" :disabled="busy || checking || tooLarge">
            {{ busy ? '正在保存…' : '保存记录' }}
          </button>
        </div>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.activity-form { width: min(540px, 96vw); margin: auto; border-radius: var(--card); --pad: 24px; }
form { display: flex; flex-direction: column; max-height: 94dvh; }
header { padding: 18px var(--pad); border-bottom: 1px solid var(--line); }
p { font-size: 14px; color: var(--muted); margin-top: 6px; }
.body { overflow: auto; padding: 20px var(--pad); overscroll-behavior: contain; }
fieldset { border: none; margin: 0; padding: 0; min-width: 0; }
label { display: block; min-width: 0; }
input:not([type="radio"], [type="file"]), textarea {
  appearance: none; display: block; width: 100%; min-width: 0; min-height: 44px; padding: 9px 12px; margin-top: 6px;
  border-radius: 10px; background: var(--paper); border: 1px solid var(--chip); outline-color: var(--focus);
}
textarea { resize: vertical; }
.pair { display: grid; grid-template-columns: 1.2fr 1fr; gap: 14px; margin-top: 16px; }
.roles, .roles label, button, .file, footer div { display: flex; align-items: center; gap: 8px; }
.roles { gap: 20px; margin: 10px 0; flex-wrap: wrap; }
.roles label { min-height: 44px; cursor: pointer; }
input[type="radio"] { width: 18px; height: 18px; margin: 0; accent-color: var(--blue); }
button { min-height: 44px; min-width: 44px; justify-content: center; color: var(--blue); }
.media-picker { margin-top: 12px; }
svg { width: 19px; height: 19px; fill: currentColor; }
.help { margin-top: 12px; }
.file { font-size: 14px; justify-content: space-between; border-bottom: 1px solid var(--line); }
footer { border-top: 1px solid var(--line); padding: 12px var(--pad) max(12px, env(safe-area-inset-bottom)); }
footer div { justify-content: flex-end; gap: 20px; }
.discard, [role="alert"] { color: var(--danger); }
footer p { margin: 0 0 8px; }
@container (max-width: 560px) {
  .activity-form { width: 100vw; --pad: 16px; border-radius: 0; }
  form { height: 100dvh; max-height: 100dvh; }
  .body { flex: 1; }
  header { padding-top: max(14px, env(safe-area-inset-top)); }
  .pair { grid-template-columns: minmax(153px, 1.4fr) minmax(0, 1fr); font-size: 15px; gap: 8px; }
  .pair input { font-size: 16px; }
}
</style>
