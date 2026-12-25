<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Close, Lock, Microphone } from '@element-plus/icons-vue'
import { maxObservationLength, requestArchive } from '../../../modules/growth/archive.js'
import { useVoiceNote } from '../../../modules/growth/voice-note.js'

const props = defineProps({ activity: Object, student: Object, target: Object, checking: Boolean })
const emit = defineEmits(['close', 'saved', 'reload'])
const dialog = ref(null)
const note = ref('')
const busy = ref(false)
const discard = ref(false)
const error = ref('')
const saved = ref(false)
const { canRecord, phase, seconds, recording, preview, hint, start, finish, clear } = useVoiceNote()
const hasDraft = computed(() => !!(note.value.trim() || recording.value || phase.value))
const controller = new AbortController()
let requestId

function voiceUrl(entry) {
  const { id, studentId, isDemo } = props.target
  return '/api/growth/voice/' + [id, studentId, props.activity.id, entry.id].join('/') + '?demo=' + Number(isDemo)
}

function press(event) {
  if (phase.value || event.repeat || busy.value || props.checking || discard.value) return
  if (event.type === 'pointerdown') {
    if (!event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  saved.value = false
  error.value = ''
  start()
}

function close() {
  if (busy.value) return
  if (!hasDraft.value) return emit('close')
  finish()
  discard.value = true
}

// 同一条观察重试沿用原编号，内容变化后再生成新编号。
watch([note, recording], () => {
  requestId = null
  saved.value = false
  error.value = ''
}, { flush: 'sync' })

async function save() {
  if (!hasDraft.value || phase.value || busy.value || props.checking || discard.value) return
  error.value = ''
  requestId ??= crypto.randomUUID()
  const payload = new FormData()
  payload.set('details', JSON.stringify({
    ...props.target, activityId: props.activity.id, revision: props.activity.revision,
    requestId, note: note.value.trim(),
  }))
  if (recording.value) payload.append('media', recording.value, 'voice')
  busy.value = true
  try {
    const { archive } = await requestArchive('observe', props.target, controller.signal, payload)
    if (controller.signal.aborted) return
    emit('saved', archive)
    note.value = ''
    clear()
    saved.value = true
  } catch (reason) {
    if ([401, 403, 404, 409].includes(reason.status)) emit('reload')
    error.value = reason.status ? reason.message : '无法确认是否已保存，请检查连接后重试。'
  } finally {
    busy.value = false
  }
}

watch(() => props.checking, checking => { if (checking) finish() })
onMounted(() => {
  dialog.value.showModal()
  window.addEventListener('blur', finish)
})
onBeforeUnmount(() => {
  controller.abort()
  window.removeEventListener('blur', finish)
  clear()
  dialog.value.close()
})
</script>

<template>
  <dialog ref="dialog" class="observation" aria-labelledby="observation-title" @cancel.prevent="close">
    <header>
      <h3 id="observation-title">导师观察</h3>
      <button type="button" autofocus aria-label="关闭导师观察" :disabled="busy" @click="close"><Close aria-hidden="true" /></button>
    </header>
    <div v-if="!checking" class="body">
      <h4>{{ student.name }} · {{ activity.project }}<template v-if="activity.period"> · 第 {{ activity.period }} 期</template></h4>
      <p class="privacy">{{ activity.date }} <Lock aria-hidden="true" />仅管理员可见</p>
      <form @submit.prevent="save">
        <textarea v-model="note" aria-label="观察内容" :maxlength="maxObservationLength" rows="3"
          placeholder="记下孩子做了什么、说了什么…" :disabled="busy || discard"></textarea>
        <audio v-if="preview" :src="preview" aria-label="试听录音" controls></audio>
        <div v-if="discard" class="confirm">
          <p>这条观察还没保存，要放弃吗？</p>
          <div class="actions">
            <button type="button" class="secondary-action" @click="emit('close')">放弃记录</button>
            <button type="button" class="primary-action" @click="discard = false">继续记录</button>
          </div>
        </div>
        <div v-else class="actions">
          <button v-if="preview" type="button" class="secondary-action" :disabled="busy" @click="clear">移除录音</button>
          <button v-else-if="canRecord" type="button" class="secondary-action speak" :disabled="busy"
            @pointerdown.prevent="press" @pointerup="finish" @pointercancel="finish" @lostpointercapture="finish"
            @keydown.space.prevent="press" @keydown.enter.prevent="press" @keyup.space.prevent="finish" @keyup.enter.prevent="finish"
            @blur="finish" @contextmenu.prevent>
            <Microphone aria-hidden="true" />
            <template v-if="phase === 'recording'">松开结束 {{ seconds }}s</template>
            <template v-else-if="phase">准备中…</template>
            <template v-else>按住说话</template>
          </button>
          <button type="submit" class="primary-action" :disabled="busy || !!phase || !hasDraft">{{ busy ? '保存中…' : '保存观察' }}</button>
        </div>
        <p v-if="error" role="alert">{{ error }}</p>
        <p v-else-if="saved" class="success" role="status">已保存到本场活动。</p>
        <p v-else-if="hint || !canRecord" role="status">{{ hint || '当前浏览器无法录音，可以直接打字。' }}</p>
        <p v-else-if="phase === 'recording'" role="status">最多录 60 秒，松开后可试听。</p>
      </form>
      <section v-if="activity.observations.length" aria-label="已保存的观察">
        <h4>观察记录 <span>{{ activity.observations.length }} 条</span></h4>
        <article v-for="entry in activity.observations" :key="entry.id">
          <p class="byline">{{ entry.username }} · <time>{{ entry.time.slice(0, 16) }}</time></p>
          <p v-if="entry.note" class="note">{{ entry.note }}</p>
          <audio v-if="entry.hasVoice" :src="voiceUrl(entry)" controls preload="none" :aria-label="entry.time + ' 的观察录音'"></audio>
        </article>
      </section>
    </div>
  </dialog>
</template>

<style scoped>
.observation { width: min(490px, 95vw); margin: auto; border-radius: var(--card); --pad: 24px; }
header, .actions, .privacy { display: flex; align-items: center; gap: 8px; }
header { justify-content: space-between; padding: 8px calc(var(--pad) - 10px) 8px var(--pad); border-bottom: 1px solid var(--line); }
header button { width: 44px; height: 44px; display: grid; place-items: center; border-radius: 50%; color: var(--muted); }
header button:hover { background: var(--sky); }
svg { width: 18px; height: 18px; fill: currentColor; flex: none; }
.body { padding: 20px var(--pad); max-height: calc(94dvh - 62px); overflow: auto; overflow-wrap: anywhere; overscroll-behavior: contain; }
h4 { font-size: 17px; line-height: 1.45; }
.privacy, .byline, h4 span, form p { color: var(--muted); font-weight: 400; font-size: 14px; }
.privacy { margin: 5px 0 16px; gap: 4px; }
.privacy svg { margin-left: 10px; width: 14px; height: 14px; }
textarea { display: block; padding: 12px 14px; width: 100%; border: 1px solid var(--chip); border-radius: 13px; resize: vertical; font-size: 16px; }
textarea::placeholder { color: var(--muted); }
textarea:focus { outline: 2px solid var(--focus); outline-offset: 1px; }
.actions { margin-top: 12px; justify-content: space-between; }
.actions button:only-child { margin-left: auto; }
.speak { touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
audio { display: block; width: 100%; margin-top: 10px; height: 44px; }
form p { margin-top: 10px; }
[role=alert] { color: var(--danger); }
.success { color: var(--text-mint); }
section { border-top: 1px solid var(--line); margin-top: 20px; padding-top: 18px; }
section span { margin-left: 4px; }
article { padding-top: 12px; }
article + article { border-top: 1px solid var(--divider); margin-top: 14px; }
.note { white-space: pre-wrap; font-size: 16px; line-height: 1.65; margin-top: 4px; }
@container (max-width: 480px) {
  .observation { --pad: 16px; }
  #app .actions button { padding-inline: 12px; font-size: 15px; }
}
</style>
