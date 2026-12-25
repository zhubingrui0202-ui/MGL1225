<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({ family: Object, target: Object, checking: Boolean, stale: Boolean })
const emit = defineEmits(['close', 'done', 'reload'])
const dialog = ref(null)
const note = ref('')
const busy = ref(false)
const error = ref('')

function cancel() {
  if (busy.value) return
  emit(error.value || props.stale ? 'reload' : 'close')
}

async function confirmReview() {
  if (busy.value || props.checking || props.stale || error.value) return
  busy.value = true
  try {
    const response = await fetch('/api/customers/review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...props.target, revision: props.family.revision, note: note.value.trim(), confirmed: true }),
      signal: AbortSignal.timeout?.(15000),
    })
    if (response.status === 401) return window.location.replace('./')
    if (response.status === 403) {
      error.value = '当前账号无法确认这户资料，请重新查看。'
      return
    }
    const result = await response.json()
    if (!response.ok) {
      error.value = result.message || '确认未成功，请重新查看这户资料。'
      return
    }
    if (result.id !== props.family.id) throw new Error()
    emit('done')
  } catch {
    error.value = '没收到确认结果，请重新查看这户的核对状态。'
  } finally {
    busy.value = false
  }
}

onMounted(() => dialog.value.showModal())
onBeforeUnmount(() => dialog.value.close())
</script>

<template>
  <dialog ref="dialog" class="review-dialog" aria-labelledby="review-title" aria-describedby="review-description"
    @cancel.prevent="cancel" @click.self="cancel">
    <div class="panel">
      <h2 id="review-title">确认这户资料无误？</h2>
      <p id="review-description">确认后只移除本户的「待核对」标记。家庭档案和查看权限保持不变。</p>
      <div class="summary">
        <strong>{{ family.reviewReasons || '早期记录，未保存原因' }}</strong>
        <p v-for="parent in family.guardians" :key="parent.id">{{ parent.name }}　{{ parent.phone || '未留手机' }}</p>
        <p>孩子　{{ family.children.map(child => child.name).join('、') || '未登记' }}</p>
      </div>
      <label>
        核对备注（选填）
        <textarea v-model="note" :disabled="busy" rows="3" maxlength="200" placeholder="最多 200 字。会显示在管理员的时间轴里，请勿填写联系方式。"></textarea>
      </label>
      <p v-if="error || stale" role="alert">{{ error || '资料或核对状态有变化，请重新查看。' }}</p>
      <div class="actions">
        <button v-if="error || stale" type="button" class="primary-action" :disabled="busy" @click="cancel">重新查看</button>
        <template v-else>
          <button type="button" class="secondary-action" autofocus :disabled="busy" @click="cancel">暂不处理</button>
          <button type="button" class="primary-action" :disabled="busy || checking" @click="confirmReview">
            {{ busy ? '提交中…' : checking ? '检查中…' : '确认无误' }}
          </button>
        </template>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.review-dialog { width: min(440px, 100vw - 32px); border-radius: var(--card); margin: auto; }
.panel {
  display: grid; gap: 16px; padding: 24px; overflow: auto; max-height: calc(100dvh - 32px);
  overflow-wrap: anywhere; overscroll-behavior: contain;
}
h2 { font-size: 24px; }
#review-description, label { color: var(--body-subtle); font-size: 15px; }
.summary { padding: 14px 16px; border-radius: 12px; background: var(--canvas); font-size: 15px; }
.summary strong { display: block; margin-bottom: 6px; color: var(--review-text); }
.summary p + p { margin-top: 4px; }
label { min-width: 0; }
textarea {
  display: block; width: 100%; resize: vertical; margin-top: 6px; border: 1px solid var(--chip);
  border-radius: 10px; padding: 10px 12px; font-size: 16px; color: var(--ink); background: var(--paper);
}
textarea:focus { outline: 2px solid var(--focus); outline-offset: -2px; }
.actions { display: flex; gap: 12px; }
.actions button { flex: 1; }
[role="alert"] { color: var(--danger); font-size: 15px; }
@container (max-width: 385px) {
  .panel { padding: 16px; gap: 12px; }
  .actions { gap: 8px; }
}
</style>
