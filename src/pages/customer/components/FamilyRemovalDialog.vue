<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({ family: Object, target: Object, restore: Boolean })
const emit = defineEmits(['cancel', 'done', 'refresh'])
const dialog = ref(null)
const busy = ref(false)
const error = ref('')

function cancel() {
  if (!busy.value) emit(error.value ? 'refresh' : 'cancel')
}

function onVisibilityChange() {
  if (document.hidden) cancel()
}

async function confirm() {
  if (busy.value || error.value) return
  busy.value = true
  try {
    const response = await fetch('/api/customers/' + (props.restore ? 'restore' : 'delete'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...props.target, revision: props.family.revision, confirmed: true }),
      signal: AbortSignal.timeout?.(15000),
    })
    if (response.status === 401) return window.location.replace('./')
    if (response.status === 403) {
      error.value = '当前账号无法操作这户家庭，请返回列表。'
      return
    }
    const data = await response.json()
    if (!response.ok) {
      error.value = data.message || '暂时无法操作，请刷新列表后再试。'
      return
    }
    if (data.id !== props.family.id) throw new Error()
    emit('done')
  } catch {
    error.value = '没收到操作结果，请刷新列表核对这户家庭的状态。'
  } finally {
    busy.value = false
  }
}

onMounted(() => {
  dialog.value.showModal()
  document.addEventListener('visibilitychange', onVisibilityChange)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibilityChange)
  dialog.value.close()
})
</script>

<template>
  <dialog ref="dialog" class="removal-dialog" aria-labelledby="action-title" aria-describedby="action-description"
    @cancel.prevent="cancel" @click.self="cancel">
    <div class="panel">
      <h2 id="action-title">{{ restore ? '恢复这户家庭？' : '删除这户家庭？' }}</h2>
      <p id="action-description">{{ restore
        ? '整户将回到客户列表，原有资料和查看权限不变。'
        : '整户将移到「已删除家庭」。所有档案都会保留，管理员可随时恢复。' }}</p>
      <div class="members" tabindex="0" role="group" aria-label="核对家庭成员">
        <p v-if="target.isDemo" class="demo">示例数据</p>
        <h3>家长 · {{ family.guardians.length }} 位</h3>
        <p v-for="(guardian, index) in family.guardians" :key="index">
          {{ guardian.name }} <span>{{ guardian.phone || '未留手机' }}</span>
        </p>
        <h3>孩子 · {{ family.children.length }} 位</h3>
        <p>{{ family.children.map(child => child.name).join('、') || '暂未登记' }}</p>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <div class="actions">
        <button v-if="error" class="primary-action" type="button" @click="cancel">刷新列表</button>
        <template v-else>
          <button class="secondary-action" type="button" autofocus :disabled="busy" @click="cancel">取消</button>
          <button class="primary-action" :class="{ danger: !restore }" type="button" :disabled="busy" @click="confirm">
            {{ busy ? '处理中…' : restore ? '确认恢复' : '确认删除' }}
          </button>
        </template>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.removal-dialog { width: min(420px, 100vw - 32px); border-radius: var(--card); margin: auto; }
.panel {
  display: flex; flex-direction: column; gap: 16px; padding: 24px; overflow: auto;
  max-height: calc(100dvh - 32px); overflow-wrap: anywhere; overscroll-behavior: contain;
}
h2 { font-size: 24px; }
#action-description { color: var(--body-subtle); }
.members {
  min-height: 90px; overflow: auto; padding: 16px; background: var(--canvas); border-radius: 12px;
}
h3, span, .demo { font-size: 14px; color: var(--muted); font-weight: 400; }
h3 { margin-bottom: 4px; }
p + h3 { margin-top: 14px; }
span { font-variant-numeric: tabular-nums; white-space: nowrap; margin-left: 6px; }
.demo { color: var(--text-blue); }
.actions { display: flex; gap: 12px; justify-content: flex-end; }
.actions button { flex: 1; white-space: nowrap; }
#app .actions .danger { background: var(--danger); border-color: var(--danger); }
#app .actions .danger:hover { filter: brightness(.91); }
[role="alert"] { color: var(--danger); font-size: 15px; }
@container (max-width: 385px) {
  .panel { padding: 18px; gap: 12px; }
}
</style>
