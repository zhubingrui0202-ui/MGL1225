<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowDown, Bell, Close, Picture, Plus, Refresh, User } from '@element-plus/icons-vue'
import StaffHeader from '../../components/StaffHeader.vue'
import { requestNotices } from '../../modules/family-school/project-notices.js'
import NoticeContent from './components/NoticeContent.vue'
import NoticeEditor from './components/NoticeEditor.vue'

const loginUrl = window.location.origin + '/mobile/login'
const records = ref([])
const students = ref([])
const editing = ref(null)
const accounts = ref(null)
const parents = ref([])
const demoMode = ref(false)
const loading = ref(false)
const error = ref('')
const result = ref('')
const accountError = ref('')
const hidden = ref(document.hidden)
let listRequest
let accountRequest

const periods = computed(() => {
  const groups = new Map()
  for (const notice of records.value) {
    const key = JSON.stringify([notice.project, notice.period])
    if (!groups.has(key)) groups.set(key, { latest: notice, older: [] })
    else groups.get(key).older.push(notice)
  }
  return Array.from(groups.values())
})

function recipients(ids) {
  return students.value.filter(s => ids.includes(s.studentId)).map(s => s.name + '（' + s.studentId + '）').join('、')
}

async function load() {
  listRequest?.abort()
  const controller = new AbortController()
  listRequest = controller
  loading.value = true
  error.value = ''
  try {
    const data = await requestNotices('list', {}, controller.signal)
    if (controller.signal.aborted) return
    students.value = data.students
    records.value = data.notices
    hidden.value = false
  } catch {
    if (controller.signal.aborted) return
    error.value = '通知暂时无法读取，请重试。'
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

function edit(previous = null) {
  result.value = ''
  editing.value = { previous }
}

function published() {
  editing.value = null
  result.value = '已发布，名单对应的试用家长登录后即可查看。'
  load()
}

function closeAccounts() {
  accountRequest?.abort()
  parents.value = []
  accounts.value?.close()
}

async function showAccounts() {
  accounts.value.showModal()
  accountError.value = ''
  const controller = new AbortController()
  accountRequest = controller
  try {
    const data = await requestNotices('accounts', {}, controller.signal)
    if (!controller.signal.aborted) {
      parents.value = data.parents
      demoMode.value = data.demoMode
    }
  } catch {
    if (!controller.signal.aborted) accountError.value = '无法读取试用账号，请关闭后重试。'
  }
}

function visibilityChanged() {
  if (document.hidden) {
    hidden.value = true
    listRequest?.abort()
    closeAccounts()
  } else load()
}

onMounted(() => {
  load()
  document.addEventListener('visibilitychange', visibilityChanged)
})
onBeforeUnmount(() => {
  listRequest?.abort()
  closeAccounts()
  document.removeEventListener('visibilitychange', visibilityChanged)
})
</script>

<template>
  <div class="staff-page notices">
    <StaffHeader active="notices" username="admin" />
    <main>
      <div class="heading">
        <h1>项目通知</h1>
        <button type="button" class="refresh" aria-label="刷新通知" :disabled="loading" @click="result = ''; load()"><Refresh /></button>
        <a class="albums" href="./albums"><Picture />个人相册</a>
        <div class="actions">
          <button type="button" aria-haspopup="dialog" :disabled="!students.length || hidden" @click="showAccounts"><User />家长试用账号</button>
          <button type="button" class="primary-action" aria-haspopup="dialog" :disabled="loading || !!error || hidden" @click="edit()"><Plus />新建通知</button>
        </div>
      </div>
      <p class="scope"><span>虚构家庭试用</span>家长只看每期最新一条通知。</p>
      <p v-if="result" role="status" class="success">{{ result }}</p>
      <div v-if="error" class="empty" role="alert">{{ error }}<button type="button" @click="load">重新加载</button></div>
      <p v-else-if="hidden || (loading && !records.length)" class="empty" role="status">正在读取通知…</p>
      <div v-else-if="!periods.length" class="empty">
        <span class="bell"><Bell /></span>
        <h2>还没有项目通知</h2>
        <p>点「新建通知」，填好内容后选择本期孩子。</p>
      </div>
      <section v-else aria-label="已发布的通知">
        <article v-for="({ latest, older }, index) in periods" :key="latest.id" class="period">
          <div class="top">
            <div>
              <span class="published">已发布</span>
              <time>{{ latest.publishedAt }}</time>
            </div>
            <button type="button" aria-haspopup="dialog" :disabled="loading" @click="edit(latest)">更新通知</button>
          </div>
          <details :open="index === 0">
            <summary>
              <strong>{{ latest.project }} · 第 {{ latest.period }} 期</strong>
              <span>{{ latest.title }}</span><ArrowDown />
            </summary>
            <div class="detail">
              <NoticeContent :notice="latest" compact />
              <p class="recipients">本期孩子　{{ recipients(latest.studentIds) }}</p>
            </div>
          </details>
          <details v-if="older.length" class="history">
            <summary>历史通知（{{ older.length }}） · 仅管理员可见<ArrowDown /></summary>
            <div v-for="old in older" :key="old.id" class="detail">
              <time>{{ old.publishedAt }}</time>
              <NoticeContent :notice="old" />
              <p class="recipients">当时的名单　{{ recipients(old.studentIds) }}</p>
            </div>
          </details>
        </article>
      </section>
    </main>
    <NoticeEditor v-if="editing" v-show="!hidden" :students="students" :previous="editing.previous"
      @published="published" @close="editing = null; load()" />
    <dialog ref="accounts" aria-labelledby="account-title" @cancel.prevent="closeAccounts">
      <header>
        <h2 id="account-title">家长试用账号</h2>
        <button type="button" aria-label="关闭试用账号" autofocus @click="closeAccounts"><Close /></button>
      </header>
      <div class="credentials">
          <p v-if="demoMode">演示版只开通了小满和小禾的妈妈。在本机另一个浏览器或无痕窗口打开下方地址登录。</p>
          <p v-else>在本机另一个浏览器或无痕窗口打开下方地址，用任一账号登录。重启服务后试用密码会更新。</p>
        <p class="url">{{ loginUrl }}</p>
        <p v-if="accountError" role="alert">{{ accountError }}</p>
        <p v-else-if="!parents.length" role="status">正在读取…</p>
        <section v-for="parent in parents" :key="parent.username">
          <h3>{{ parent.name }}</h3>
          <p>{{ recipients(parent.children) }}</p>
          <dl>
            <dt>账号</dt><dd>{{ parent.username }}</dd>
            <dt>密码</dt><dd>{{ parent.password }}</dd>
          </dl>
        </section>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.notices { --gutter: clamp(20px, 4.4cqw, 80px); padding-bottom: max(32px, env(safe-area-inset-bottom)); }
main { width: min(calc(100% - 2 * var(--gutter)), 1120px); margin: auto; overflow-wrap: anywhere; }
.heading, .actions, button, .top, .top div, summary, header, dl { display: flex; align-items: center; gap: 12px; }
.heading { margin: 32px 0 18px; }
.albums { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; font-size: 16px; color: var(--blue); text-decoration: none; }
.albums:hover { text-decoration: underline; }
button { justify-content: center; min-width: 44px; min-height: 44px; color: var(--blue); gap: 6px; font-size: 15px; }
button:hover:not(.primary-action) { text-decoration: underline; }
svg { width: 18px; height: 18px; fill: currentColor; flex: none; }
.actions { margin-left: auto; gap: 24px; }
.scope, .recipients, .credentials p { font-size: 15px; line-height: 1.65; color: var(--body-subtle); }
.scope span, .published { display: inline-block; font-size: 13px; padding: 3px 9px; border-radius: 7px; }
.scope span { background: var(--paper); color: var(--text-blue); margin-right: 10px; }
.published { color: var(--text-mint); background: #e4f6f2; }
.success { margin-top: 20px; color: var(--text-mint); }
.period, .empty { border: 1px solid var(--line); border-radius: var(--card); background: var(--paper); margin-top: 18px; }
.empty { padding: 68px 22px; color: var(--muted); text-align: center; }
.empty h2 { font-size: 22px; margin: 18px 0 10px; }
.empty p { font-size: 16px; }
.bell { display: grid; place-items: center; margin: auto; width: 68px; height: 68px; border-radius: 50%; background: var(--sky); color: var(--text-blue); }
.bell svg { width: 30px; height: 30px; }
.empty button { margin: auto; }
.period { padding: 10px 26px 14px; }
.top, header { justify-content: space-between; }
time { color: var(--muted); font-size: 14px; }
summary { cursor: pointer; min-height: 48px; color: var(--body-subtle); }
summary::-webkit-details-marker { display: none; }
summary strong { font-size: 20px; color: var(--heading); }
summary span { min-width: 0; font-size: 16px; }
summary svg { margin-left: auto; width: 15px; color: var(--blue); }
details[open] > summary svg { transform: rotate(180deg); }
.detail { padding: 4px 0 12px; }
.recipients { margin-top: 14px; }
.history { border-top: 1px solid var(--divider); margin-top: 8px; }
.history summary { font-size: 15px; color: var(--blue); }
.history .detail { padding: 16px 0; border-top: 1px solid var(--divider); }
.history time { display: block; margin-bottom: 10px; }
dialog { margin: auto; width: min(470px, 94vw); border-radius: var(--card); }
header { padding: 8px 10px 8px 22px; border-bottom: 1px solid var(--line); }
h2 { font-size: 21px; }
.credentials { max-height: calc(90dvh - 62px); padding: 18px 22px; overflow: auto; overscroll-behavior: contain; }
.credentials section { border-top: 1px solid var(--line); padding: 14px 0; }
.credentials .url { margin: 8px 0 16px; color: var(--text-blue); user-select: all; word-break: break-all; }
.credentials h3 { font-size: 17px; margin-bottom: 4px; }
dl { flex-wrap: wrap; margin: 6px 0 0; font-size: 15px; gap: 6px 12px; }
dt { color: var(--muted); }
dd { margin: 0; user-select: all; font-family: ui-monospace, monospace; }
[role=alert] { color: var(--danger); }
@container (max-width: 710px) {
  .notices { --gutter: 16px; }
  .heading { flex-wrap: wrap; gap: 8px; margin: 16px 0 12px; }
  .actions { width: 100%; gap: 8px; justify-content: space-between; }
  .scope { font-size: 14px; }
  .period { padding: 8px 16px; }
  .top div { gap: 6px; }
  time { font-size: 13px; }
  summary { display: grid; grid-template-columns: 1fr auto; gap: 5px; padding: 8px 0; }
  summary svg { grid-column: 2; grid-row: 1; }
  summary strong { font-size: 18px; }
  .published { padding-inline: 5px; }
}
</style>
