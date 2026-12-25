<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { Document, Upload } from '@element-plus/icons-vue'
import { archiveFormats, checkArchiveFile, requestArchive } from '../../../modules/growth/archive.js'

const props = defineProps({ student: Object, target: Object, versions: Array, checking: Boolean })
const emit = defineEmits(['updated', 'reload', 'busy'])
const picker = ref(null)
const pending = ref(null)
const busy = ref(false)
const error = ref('')
const message = ref('')
const expanded = ref(null)
let original
let request
const files = computed(() => {
  const grouped = new Map()
  for (const item of props.versions) {
    if (!grouped.has(item.documentId)) grouped.set(item.documentId, [])
    grouped.get(item.documentId).push(item)
  }
  return Array.from(grouped.values())
})

function choose(version) {
  error.value = message.value = ''
  original = version
  picker.value.value = ''
  picker.value.click()
}

function picked() {
  const file = picker.value.files[0]
  if (!file) return
  error.value = checkArchiveFile(file.name, file.size)
  if (!error.value) pending.value = { file, original, requestId: crypto.randomUUID() }
}

async function transfer(version) {
  if (busy.value || props.checking) return
  request = new AbortController()
  error.value = message.value = ''
  busy.value = true
  emit('busy', true)
  try {
    if (version) {
      const blob = await requestArchive('file', { ...props.target, versionId: version.versionId }, request.signal)
      if (request.signal.aborted || document.hidden) return
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = version.filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    } else {
      const { file, original, requestId } = pending.value
      const { archive } = await requestArchive('upload', { ...props.target, requestId, filename: file.name,
        documentId: original?.documentId ?? null, baseVersion: original?.version ?? 0 }, request.signal, file)
      if (request.signal.aborted) return
      pending.value = null
      message.value = original ? '已更新，旧文件可在「历史版本」里查看。' : '文件已保存。'
      emit('updated', archive)
    }
  } catch (reason) {
    if ([401, 403, 404].includes(reason.status)) return emit('reload')
    error.value = reason.status ? reason.message : '传输未完成，请检查连接后重试。'
  } finally {
    busy.value = false
    emit('busy', false)
  }
}

onBeforeUnmount(() => request?.abort())
</script>

<template>
  <details class="files">
    <summary>其他档案文件（{{ files.length }}）</summary>
    <p>仅管理员可见。文件保存在本机，单个最多 20 MB。</p>
    <input ref="picker" type="file" hidden :accept="archiveFormats" @change="picked">
    <button v-if="!pending" type="button" :disabled="busy" @click="choose(null)">
      <Upload aria-hidden="true" />上传文件
    </button>
    <div v-else class="confirm">
      <p v-if="pending.original">更新《{{ pending.original.filename }}》，原文件会保留。</p>
      <strong>{{ student.name }} · {{ pending.file.name }}</strong>
      <div class="actions">
        <button type="button" :disabled="busy" @click="pending = null; error = ''">取消</button>
        <button type="button" :disabled="busy || checking" @click="transfer()">
          {{ busy ? '正在保存…' : pending.original ? '确认更新' : '确认上传' }}
        </button>
      </div>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="message" role="status">{{ message }}</p>
    <article v-for="group in files" :key="group[0].documentId">
      <div v-for="(item, index) in group" v-show="!index || expanded === item.documentId" :key="item.versionId" :class="{ old: index }">
        <strong><Document aria-hidden="true" />{{ item.filename }}</strong>
        <p>第 {{ item.version }} 版 · {{ item.uploadedAt }} · {{ item.uploadedBy }} · {{ Math.ceil(item.size / 1024) }} KB</p>
        <div class="actions">
          <button type="button" :disabled="busy" @click="transfer(item)">下载查看</button>
          <button v-if="!index" type="button" :disabled="busy || !!pending" @click="choose(item)">更新文件</button>
          <button v-if="!index && group.length > 1" type="button" :aria-expanded="expanded === item.documentId"
            @click="expanded = expanded === item.documentId ? null : item.documentId">
            {{ expanded === item.documentId ? '收起' : '历史版本（' + (group.length - 1) + '）' }}
          </button>
        </div>
      </div>
    </article>
  </details>
</template>

<style scoped>
.files { border-top: 1px solid var(--line); margin-top: 24px; font-size: 15px; }
summary { color: var(--body-subtle); cursor: pointer; padding: 15px 0; font-size: 17px; font-weight: 600; }
p { color: var(--muted); font-size: 14px; margin-bottom: 5px; }
button, .actions, strong { display: flex; gap: 6px; align-items: center; }
.actions { flex-wrap: wrap; gap: 0 18px; }
button { min-height: 44px; color: var(--blue); font-size: 14px; }
button:hover { text-decoration: underline; }
article { padding-top: 14px; border-top: 1px solid var(--divider); }
strong { margin-bottom: 4px; }
svg { width: 18px; height: 18px; flex: none; fill: currentColor; }
.confirm, .old { border-radius: 12px; background: var(--pearl); padding: 12px; margin: 8px 0; }
[role="alert"] { color: var(--danger); }
[role="status"] { color: var(--text-mint); }
</style>
