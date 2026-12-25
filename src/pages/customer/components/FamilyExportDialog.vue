<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { DocumentChecked, Download, Lock } from '@element-plus/icons-vue'

const props = defineProps({ target: Object, labels: Object })
const emit = defineEmits(['close'])
const dialog = ref(null)
const downloadLink = ref(null)
const downloadUrl = ref('')
const filename = ref('')
const busy = ref(false)
const error = ref('')
const { filters, username, isDemo, version } = props.target
const conditions = Object.entries({ keyword: '搜索', ...props.labels })
  .filter(([key]) => filters[key].trim())
  .map(([key, label]) => label + '「' + filters[key].trim() + '」')
const controller = new AbortController()

function close() {
  if (!busy.value) emit('close', Boolean(error.value))
}

function hide() {
  if (document.hidden) emit('close', true)
}

async function confirmExport() {
  if (busy.value || error.value || downloadUrl.value) return
  busy.value = true
  const timeout = setTimeout(() => controller.abort(), 30000)
  try {
    const response = await fetch('/api/customers/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...filters, username, isDemo, version, confirmed: true }),
      signal: controller.signal,
    })
    if (response.status === 401) return window.location.replace('./')
    if (response.status === 403) {
      error.value = '当前账号没有导出权限，请刷新列表。'
      return
    }
    if (!response.ok) {
      const result = await response.json()
      error.value = result.message || '导出未成功，请刷新后再试。'
      return
    }
    const file = await response.blob()
    if (controller.signal.aborted) return
    if (!file.size || !file.type.includes('spreadsheetml.sheet')) throw new Error()
    const encoded = response.headers.get('Content-Disposition')?.match(/filename\*=UTF-8''([^;]+)/i)
    filename.value = encoded ? decodeURIComponent(encoded[1]) : '客户资料.xlsx'
    downloadUrl.value = URL.createObjectURL(file)
    await nextTick()
    downloadLink.value?.click()
  } catch {
    error.value = '表格未能下载，请检查连接并刷新列表后重试。'
  } finally {
    clearTimeout(timeout)
    busy.value = false
  }
}

onMounted(() => {
  dialog.value.showModal()
  document.addEventListener('visibilitychange', hide)
})
onBeforeUnmount(() => {
  controller.abort()
  document.removeEventListener('visibilitychange', hide)
  if (downloadUrl.value) URL.revokeObjectURL(downloadUrl.value)
  dialog.value.close()
})
</script>

<template>
  <dialog ref="dialog" class="export-dialog" aria-labelledby="export-title" aria-describedby="export-description"
    @cancel.prevent="close" @click.self="close">
    <div class="panel">
      <h2 id="export-title">{{ downloadUrl ? '表格已生成' : '导出客户资料' }}</h2>
      <div class="scope">
        <div class="summary">
          <strong>{{ target.familyCount }} 户家庭 · {{ target.childCount }} 个孩子</strong>
          <span>{{ isDemo ? '示例数据' : 'Excel' }}</span>
        </div>
        <p v-if="conditions.length">{{ conditions.join('、') }}</p>
        <p id="export-description">{{ conditions.length ? '导出所有页中符合条件的整户资料' : '导出有权查看的全部家庭' }}。每个孩子一行，同户的家长资料会重复列出。</p>
      </div>
      <div class="privacy">
        <Lock aria-hidden="true" />
        <div>
          <strong>含家长完整手机号和微信号</strong>
          <p>不含已删除家庭、内部备注和核对备注。请妥善保管文件。</p>
        </div>
      </div>
      <template v-if="downloadUrl">
        <div role="status" class="ready">
          <strong><DocumentChecked aria-hidden="true" />{{ filename }}</strong>
          <p>请在浏览器下载记录中查看。若未自动下载，可点下方链接。</p>
        </div>
        <div class="actions">
          <a ref="downloadLink" class="secondary-action" :href="downloadUrl" :download="filename">
            <Download aria-hidden="true" />重新下载
          </a>
          <button type="button" class="primary-action" @click="close">完成</button>
        </div>
      </template>
      <template v-else>
        <p v-if="error" role="alert">{{ error }}</p>
        <div class="actions">
          <button type="button" class="secondary-action" autofocus :disabled="busy" @click="close">取消</button>
          <button v-if="error" type="button" class="primary-action" @click="close">刷新列表</button>
          <button v-else type="button" class="primary-action" :disabled="busy" @click="confirmExport">
            {{ busy ? '生成中…' : '确认导出' }}
          </button>
        </div>
      </template>
    </div>
  </dialog>
</template>

<style scoped>
.export-dialog { width: min(460px, 100vw - 32px); border-radius: var(--card); margin: auto; }
.panel {
  display: grid; gap: 18px; padding: 24px; overflow: auto; max-height: calc(100dvh - 32px);
  overflow-wrap: anywhere; overscroll-behavior: contain;
}
h2 { font-size: 24px; }
p { font-size: 15px; color: var(--body-subtle); margin-top: 6px; }
.scope { padding: 16px; border-radius: 12px; background: var(--canvas); }
.summary, .privacy, .ready strong, .actions { display: flex; gap: 10px; }
.summary { align-items: center; justify-content: space-between; color: var(--heading); flex-wrap: wrap; }
.summary span { padding: 2px 8px; border-radius: var(--label); background: var(--tint-blue); color: var(--text-blue); font-size: 13px; }
.privacy strong { font-size: 16px; }
.privacy svg { margin-top: 3px; color: var(--blue); }
svg { width: 19px; height: 19px; flex: none; }
.ready strong { align-items: center; color: var(--text-mint); font-size: 15px; word-break: keep-all; }
.actions > * { flex: 1; text-decoration: none; }
.actions a:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
[role="alert"] { margin: 0; color: var(--danger); }
@container (max-width: 385px) {
  .panel { padding: 18px; gap: 14px; }
  .scope { padding: 12px; }
  .actions svg { display: none; }
}
</style>
