<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowLeft } from '@element-plus/icons-vue'
import { requestArchive } from '../../../modules/growth/archive.js'
import ArchiveFiles from './ArchiveFiles.vue'
import ActivityHistory from './ActivityHistory.vue'

const props = defineProps({ target: Object, fromFamily: Boolean })
const emit = defineEmits(['close'])
const dialog = ref(null)
const content = ref(null)
const archive = ref(null)
const selectedId = ref(props.target.studentId)
const target = computed(() => ({ ...props.target, studentId: selectedId.value }))
const student = computed(() => archive.value?.student)
const busy = ref(false)
const checking = ref(true)
const error = ref('')
const unavailable = ref(false)
let request

async function load() {
  request?.abort()
  const current = new AbortController()
  request = current
  checking.value = true
  error.value = ''
  try {
    const result = await requestArchive('detail', target.value, current.signal)
    if (!current.signal.aborted) archive.value = result
  } catch (reason) {
    if (current.signal.aborted) return
    archive.value = null
    unavailable.value = [401, 403, 404].includes(reason.status)
    error.value = unavailable.value ? '无法查看这份档案，请返回后重新选择。' : '档案暂时无法读取，请检查连接后重试。'
  } finally {
    if (current === request && !current.signal.aborted) checking.value = false
  }
}

function switchStudent(id) {
  if (id === selectedId.value || busy.value) return
  selectedId.value = id
  archive.value = null
  content.value.scrollTop = 0
  load()
}

function close() {
  if (!busy.value) emit('close', selectedId.value)
}

function updated(result) {
  if (result.student.studentId !== selectedId.value) return
  request?.abort()
  archive.value = result
  checking.value = document.hidden
}

// 切走时隐藏资料，回来后重新核对。保留文件选择框，兼容手机切到系统文件选择器。
function visibilityChanged() {
  if (document.hidden) {
    request?.abort()
    checking.value = true
  } else {
    load()
  }
}

onMounted(() => {
  dialog.value.showModal()
  load()
  document.addEventListener('visibilitychange', visibilityChanged)
})
onBeforeUnmount(() => {
  request?.abort()
  document.removeEventListener('visibilitychange', visibilityChanged)
  dialog.value.close()
})
</script>

<template>
  <dialog ref="dialog" class="archive" aria-labelledby="archive-title" @cancel.prevent="close" @click.self="close">
    <div class="panel">
      <header>
        <button type="button" autofocus :disabled="busy" @click="close">
          <ArrowLeft aria-hidden="true" />{{ fromFamily ? '返回家庭' : '返回列表' }}
        </button>
        <h2 id="archive-title">成长档案</h2>
        <span class="local">{{ target.isDemo ? '示例数据' : '本机试用' }}</span>
      </header>
      <div ref="content" class="content">
        <p v-if="checking" class="notice" role="status">正在读取档案…</p>
        <div v-else-if="error" class="notice" role="alert">
          {{ error }}<button v-if="!unavailable" type="button" @click="load">重新加载</button>
        </div>
        <div v-if="student" v-show="!checking">
          <div v-if="archive.siblings.length > 1" class="switcher" role="group" aria-label="切换学员">
            <button v-for="(child, index) in archive.siblings" :key="child.studentId" type="button"
              :disabled="busy" :aria-pressed="selectedId === child.studentId" @click="switchStudent(child.studentId)">
              {{ child.name }}<template v-if="archive.siblings.some(other => other.name === child.name && other.studentId !== child.studentId)">（孩子 {{ index + 1 }}）</template>
            </button>
          </div>
          <section class="profile" aria-label="学员基本资料" aria-live="polite">
            <div class="identity">
              <span class="avatar" aria-hidden="true">{{ student.name.slice(0, 1) }}</span>
              <div>
                <div class="name">
                  <h3>{{ student.name }}</h3>
                  <span class="membership" :data-membership="student.membership">{{ student.membership }}</span>
                </div>
                <p>学员编号 {{ student.studentId }}<template v-if="student.campus"> · {{ student.campus }}</template></p>
              </div>
            </div>
            <details :open="!archive.canManageFiles">
              <summary>基本资料</summary>
              <dl>
                <div><dt>小名</dt><dd>{{ student.nickname || '未填写' }}</dd></div>
                <div><dt>年龄</dt><dd>{{ student.age == null ? '未填写' : student.age + ' 岁' }}</dd></div>
                <div><dt>性别</dt><dd>{{ student.gender || '未填写' }}</dd></div>
                <div><dt>登记日期</dt><dd>{{ student.registeredOn || '未记录' }}</dd></div>
                <div class="parents"><dt>家长</dt><dd>{{ student.guardians || '未登记' }}</dd></div>
              </dl>
            </details>
          </section>
          <ActivityHistory v-if="archive.canManageFiles" :key="'activity-' + selectedId" :student="student"
            :target="target" :activities="archive.activities" :reports="archive.reports" :checking="checking"
            @updated="updated" @reload="load" />
          <ArchiveFiles v-if="archive.canManageFiles" :key="selectedId" :target="target"
            :student="student" :versions="archive.versions" :checking="checking"
            @updated="updated" @reload="load" @busy="busy = $event" />
        </div>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.archive { width: min(660px, 94vw); margin: 0 0 0 auto; --pad: 32px; overflow-wrap: anywhere; }
.panel { height: 100vh; height: 100dvh; display: flex; flex-direction: column; }
header {
  display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; border-bottom: 1px solid var(--line);
  padding: max(4px, env(safe-area-inset-top)) var(--pad) 4px;
}
button { min-height: 44px; color: var(--blue); font-size: 14px; }
header button { display: flex; gap: 4px; align-items: center; justify-self: start; margin-left: -4px; }
.local { justify-self: end; font-size: 13px; color: var(--muted); }
svg { width: 17px; height: 17px; fill: currentColor; }
h2 { font-size: 21px; }
.content { padding: 20px var(--pad) max(28px, env(safe-area-inset-bottom)); overflow: auto; overscroll-behavior: contain; }
.notice { margin-top: 60px; text-align: center; color: var(--muted); }
.notice button { display: block; margin: 8px auto; }
.switcher, .identity, .name { display: flex; align-items: center; gap: 10px; }
.switcher { margin-bottom: 16px; flex-wrap: wrap; }
.switcher button { border: 1px solid var(--line); border-radius: var(--pill); padding: 6px 18px; color: var(--ink); }
.switcher [aria-pressed=true] { color: var(--text-blue); background: var(--sky); border-color: var(--blue); font-weight: 600; }
.profile { position: relative; padding: 16px 20px; border-radius: var(--card); background: var(--canvas); }
.identity { gap: 14px; padding-right: 82px; }
summary { position: absolute; top: 22px; right: 16px; color: var(--blue); font-size: 14px; cursor: pointer; padding-block: 9px; }
.identity .avatar { font-size: 21px; width: 48px; height: 48px; }
.name { flex-wrap: wrap; gap: 4px 10px; }
.identity p, dt { font-size: 14px; color: var(--muted); }
.identity p { margin-top: 4px; }
dl { display: grid; grid-template-columns: 1fr .8fr .8fr 1.2fr; margin: 18px 0 0; gap: 14px; }
dd { margin: 2px 0 0; }
.parents { grid-column: 1 / -1; }
@container (max-width: 660px) {
  .archive { --pad: 16px; width: min(480px, 100vw); margin: auto; }
  .profile { padding: 14px; }
  .identity { gap: 10px; }
  .identity .avatar { display: none; }
  summary { right: 12px; top: 16px; }
  dl { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .switcher button { padding-inline: 14px; }
}
</style>
