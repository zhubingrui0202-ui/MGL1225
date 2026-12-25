<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowLeft, ArrowRight, Delete, Download, Plus, Refresh, Search } from '@element-plus/icons-vue'
import StaffHeader from '../../components/StaffHeader.vue'
import FamilyCreateDialog from './components/FamilyCreateDialog.vue'
import FamilyDetailDialog from './components/FamilyDetailDialog.vue'
import FamilyExportDialog from './components/FamilyExportDialog.vue'
import FamilyRemovalDialog from './components/FamilyRemovalDialog.vue'

const isMobile = document.documentElement.dataset.area === 'mobile'
const CustomerFilters = defineAsyncComponent(() => isMobile
  ? import('../../../mobile/src/pages/customer/components/CustomerFilters.vue')
  : import('../../../admin/src/pages/customer/components/CustomerFilters.vue'))

const labels = { campus: '校区', source: '来源', owner: '负责人' }
const emptyFilters = { keyword: '', campus: '', source: '', owner: '' }
const filters = ref({ ...emptyFilters })
const result = ref(null)
const loading = ref(false)
const error = ref('')
const isCreating = ref(false)
const selectedFamily = ref(null)
const listMode = ref('all')
const showingDeleted = computed(() => listMode.value === 'deleted')
const showingReview = computed(() => listMode.value === 'review')
const pendingRemoval = ref(null)
const pendingExport = ref(null)
const success = ref(null)
const listTitle = computed(() => ({ all: '客户列表', review: '待核对家庭', deleted: '已删除家庭' })[listMode.value])
const filterKey = ref(0)
const filterPanel = ref(null)
const hasUnappliedFilters = computed(() => isMobile && filterPanel.value?.hasUnappliedFilters)
const groups = computed(() => Object.entries(labels).map(([key, label]) => ({
  key, label, options: result.value?.options[key] ?? [],
})))
const hasFilters = computed(() => Object.values(filters.value).some(value => value.trim()))
const pageCount = computed(() => result.value ? Math.ceil(result.value.total / result.value.pageSize) : 0)
const pageNumbers = computed(() => {
  const start = Math.max(1, Math.min(result.value.page - 2, pageCount.value - 4))
  return Array.from({ length: Math.min(5, pageCount.value) }, (_, i) => start + i)
})
const top = ref(null)
let request
let delay
let messageTimer
let pressedRow

// 快速输入时只显示最后一次查询，搜索内容不写进网址。
async function load(page = 1, scrollToTop = false) {
  clearTimeout(delay)
  request?.abort()
  const current = new AbortController()
  request = current
  error.value = ''
  loading.value = true
  try {
    const response = await fetch('/api/customers/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...filters.value, page, deleted: showingDeleted.value, pending: showingReview.value }),
      signal: current.signal,
    })
    if (current.signal.aborted) return
    if (response.status === 401) {
      result.value = null
      return window.location.replace('./')
    }
    if (response.status === 403 && listMode.value !== 'all') return switchList('all')
    if (!response.ok) throw new Error()
    const data = await response.json()
    if (current.signal.aborted) return
    if (result.value && result.value.username !== data.username) return switchList('all')
    result.value = data
    if (scrollToTop) top.value?.scrollIntoView({ block: 'start' })
  } catch {
    if (current.signal.aborted) return
    result.value = null
    error.value = '暂时无法读取' + listTitle.value + '，请检查连接后重试。'
  } finally {
    if (request === current) loading.value = false
  }
}

function change(values) {
  success.value = null
  Object.assign(filters.value, values)
  if (!values.keyword) return load()
  clearTimeout(delay)
  request?.abort()
  request = null
  loading.value = true
  delay = setTimeout(() => load(), 250)
}

function reset() {
  filters.value = { ...emptyFilters }
  load()
}

function refresh() {
  if (!isCreating.value && !selectedFamily.value && !pendingRemoval.value && !pendingExport.value) {
    load(result.value?.page ?? 1)
  }
}

function openExport() {
  if (loading.value || hasUnappliedFilters.value || !result.value?.exportSummary?.familyCount || listMode.value !== 'all') return
  const { username, isDemo, exportSummary } = result.value
  success.value = null
  pendingExport.value = { username, isDemo, ...exportSummary, filters: { ...filters.value } }
}

function closeExport(reload) {
  pendingExport.value = null
  if (reload) refresh()
}

function switchList(mode) {
  listMode.value = mode
  result.value = null
  success.value = null
  filters.value = { ...emptyFilters }
  filterKey.value++
  load(1, true)
}

function rememberRow(event) {
  pressedRow = { element: event.currentTarget, width: event.currentTarget.clientWidth }
}

function openFamily(event, family) {
  if (!result.value || loading.value || selectedFamily.value || pendingRemoval.value) return
  const row = event.currentTarget
  const start = pressedRow
  pressedRow = null
  // 刷新或旋转屏幕时可能发生换行。触摸或鼠标按下和松开都要落在同一户，键盘操作按焦点打开。
  if (event.detail > 0 && window.PointerEvent) {
    if (start?.element !== row || start.width !== row.clientWidth) return
    if (!row.contains(document.elementFromPoint(event.clientX, event.clientY))) return
  }
  if (!event.target.closest('button') && window.getSelection()?.isCollapsed === false) return
  const { username, isDemo } = result.value
  const target = { id: family.id, username, isDemo }
  if (showingDeleted.value) {
    pendingRemoval.value = { family, target, restore: true }
  } else {
    selectedFamily.value = target
  }
}

function requestDelete(family) {
  if (family.id !== selectedFamily.value?.id || !family.canDelete) return
  pendingRemoval.value = { family, target: selectedFamily.value, restore: false }
}

function finishRemoval(done) {
  const { restore } = pendingRemoval.value
  pendingRemoval.value = null
  selectedFamily.value = null
  if (done) showSuccess(restore ? '家庭已恢复，可在客户列表查看。' : '已移到「已删除家庭」，可随时恢复。')
  else success.value = null
  load(result.value?.page ?? 1, true)
}

function closeDetail() {
  selectedFamily.value = null
  refresh()
}

function reviewed() {
  selectedFamily.value = null
  showSuccess('已核对，原家庭档案保留在客户列表中。')
  load(result.value?.page ?? 1, true)
}

function openForm() {
  success.value = null
  isCreating.value = true
}

function showSuccess(message, id) {
  success.value = { message, id }
  clearTimeout(messageTimer)
  messageTimer = setTimeout(() => { success.value = null }, 6000)
}

function showSavedFamily(family) {
  isCreating.value = false
  showSuccess(family.needsReview ? '已另建一户，标为「待核对」。' : '家庭已保存。', family.id)
  // 清掉原来的查询条件和手机端未应用的筛选，避免新家庭被挡在列表外。
  filters.value = { ...emptyFilters }
  filterKey.value++
  load(1, true)
}

onMounted(() => {
  load()
  window.addEventListener('focus', refresh)
})
onBeforeUnmount(() => {
  clearTimeout(delay)
  clearTimeout(messageTimer)
  request?.abort()
  window.removeEventListener('focus', refresh)
})
</script>

<template>
  <div ref="top" class="customer-page staff-page">
    <StaffHeader active="customers" :username="result?.username" />
    <main class="wrap">
      <div class="heading">
        <div class="title">
          <h1>{{ listTitle }}</h1>
          <div v-if="result" class="counts">
            <span class="total" role="status">共 {{ result.total }} 户</span>
            <span v-if="result.isDemo || result.isShowcase" class="demo">示例数据</span>
          </div>
          <button v-if="listMode === 'all' && result" class="pending-entry" type="button" @click="switchList('review')">
            待核对 <strong>{{ result.reviewCount }}</strong>
          </button>
        </div>
        <div class="tools">
          <button v-if="listMode !== 'all'" type="button" class="switch-list" @click="switchList('all')">
            <ArrowLeft aria-hidden="true" />返回客户列表
          </button>
          <button v-else-if="result?.canViewDeleted" type="button" class="switch-list" @click="switchList('deleted')">
            <Delete aria-hidden="true" />已删除家庭
          </button>
          <button v-if="listMode === 'all' && result?.exportSummary" class="export" type="button"
            aria-label="导出客户资料" aria-haspopup="dialog"
            :disabled="loading || !result.total || hasUnappliedFilters" @click="openExport">
            <Download aria-hidden="true" /><span>导出<span class="export-text">客户资料</span></span>
          </button>
          <button class="refresh" type="button" aria-label="刷新列表" :disabled="loading" @click="refresh">
            <Refresh aria-hidden="true" /><span>刷新</span>
          </button>
          <button v-if="listMode === 'all' && result?.canCreate" class="primary-action create" type="button" :disabled="loading" @click="openForm">
            <Plus aria-hidden="true" />新增家庭
          </button>
        </div>
      </div>

      <p v-if="success" class="success" role="status">
        {{ success.message }}
        {{ error ? '请重新加载列表，无需重复操作。' : '' }}
      </p>
      <section class="directory" aria-label="客户中心">
        <CustomerFilters ref="filterPanel" :key="filterKey" :groups="groups" :values="filters"
          @change="change" @search="load()" @reset="reset" />
        <p v-if="hasUnappliedFilters && result?.exportSummary" role="status" class="export-hint">
          导出前请先点「应用筛选」。点「收起」会保留原来的筛选条件。
        </p>
        <div class="results" :aria-busy="loading">
          <div v-if="error" class="notice" role="alert">
            <p>{{ error }}</p>
            <button @click="load()">重新加载</button>
          </div>
          <div v-else-if="!result" class="notice" role="status">正在读取{{ listTitle }}…</div>
          <div v-else-if="!result.total" class="notice">
            <Search aria-hidden="true" />
            <strong v-if="hasFilters">没有找到符合条件的家庭</strong>
            <strong v-else-if="showingDeleted">暂无已删除的家庭</strong>
            <template v-else-if="showingReview">
              <strong>暂无待核对的家庭</strong>
              <p class="empty-review">新增或编辑时因重名、号码重复或换号而标记的家庭会出现在这里。</p>
            </template>
            <strong v-else>暂无可查看的客户</strong>
            <button v-if="hasFilters" @click="reset">清空查询条件</button>
          </div>
          <template v-else>
            <table :class="{ 'with-reasons': showingReview }" aria-label="每户家庭的家长、孩子和归属信息">
              <thead>
                <tr>
                  <th scope="col">家长 / 手机号</th>
                  <th scope="col">孩子 / 会员身份</th>
                  <th v-if="showingReview" scope="col">标记原因</th>
                  <th scope="col">归属校区</th>
                  <th scope="col" :class="{ 'deleted-at': showingDeleted }">{{ showingDeleted ? '删除时间' : '客户来源' }}</th>
                  <th scope="col">负责人</th>
                  <th scope="col">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="family in result.rows" :key="(result.isDemo ? 'demo-' : 'family-') + family.id"
                  :class="{ added: !result.isDemo && family.id === success?.id, deleted: showingDeleted }"
                  @pointerdown="rememberRow" @pointercancel="pressedRow = null" @click="openFamily($event, family)">
                  <td class="parents">
                    <div v-for="(person, index) in family.guardians" :key="index" class="contact">
                      <span class="avatar" aria-hidden="true">{{ person.name.slice(0, 1) }}</span>
                      <div>
                        <strong>{{ person.name }}</strong>
                        <span v-if="family.needsReview && !showingReview && index === 0" class="review">待核对</span>
                        <span class="phone">{{ person.phone || '未留手机' }}</span>
                      </div>
                    </div>
                    <span v-if="!family.guardians.length">暂未登记家长</span>
                  </td>
                  <td class="children">
                    <span class="mobile-label">孩子</span>
                    <div>
                      <div v-for="(child, index) in family.children" :key="index" class="student">
                        <span>{{ child.name }}<small v-if="child.nickname">（{{ child.nickname }}）</small></span>
                        <span class="membership" :data-membership="child.membership">{{ child.membership }}</span>
                      </div>
                      <span v-if="!family.children.length" class="muted">暂未登记</span>
                    </div>
                  </td>
                  <td v-if="showingReview" class="traits">
                    <span class="mobile-label">标记原因</span>
                    <span class="reason">{{ family.reviewReasons || '早期记录，未保存原因' }}</span>
                  </td>
                  <td class="campus"><span class="mobile-label">校区</span>{{ family.campus || '未设置' }}</td>
                  <td v-if="showingDeleted" class="deleted-at"><span class="mobile-label">删除时间</span>{{ family.deletedAt }}</td>
                  <td v-else><span class="mobile-label">来源</span>{{ family.source || '未记录' }}</td>
                  <td><span class="mobile-label">负责人</span>{{ family.owner || '未分配' }}</td>
                  <td class="detail-link">
                    <button type="button" aria-haspopup="dialog">
                      {{ showingDeleted ? '恢复家庭' : showingReview && result.canReview ? '去核对' : '查看详情' }}<ArrowRight aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
            <nav v-if="pageCount > 1" class="pager" aria-label="客户列表分页">
              <span>第 {{ (result.page - 1) * result.pageSize + 1 }}–{{ (result.page - 1) * result.pageSize + result.rows.length }} 户，共 {{ result.total }} 户</span>
              <div>
                <button aria-label="上一页" :disabled="loading || result.page <= 1" @click="load(result.page - 1, true)">
                  <ArrowLeft aria-hidden="true" />
                </button>
                <button v-for="page in pageNumbers" :key="page" class="number" :aria-label="'第 ' + page + ' 页'"
                  :aria-current="result.page === page ? 'page' : undefined" :disabled="loading"
                  @click="load(page, true)">{{ page }}</button>
                <span class="position">{{ result.page }} / {{ pageCount }}</span>
                <button aria-label="下一页" :disabled="loading || result.page >= pageCount" @click="load(result.page + 1, true)">
                  <ArrowRight aria-hidden="true" />
                </button>
              </div>
            </nav>
          </template>
        </div>
      </section>
    </main>
    <FamilyCreateDialog v-if="isCreating" :is-demo="result.isDemo" :options="result.isDemo ? {} : result.options"
      @close="isCreating = false" @saved="showSavedFamily" />
    <FamilyDetailDialog v-if="selectedFamily" :target="selectedFamily" :keyword="filters.keyword"
      :options="result?.options || {}" @close="closeDetail" @request-delete="requestDelete" @reviewed="reviewed" />
    <FamilyExportDialog v-if="pendingExport" :target="pendingExport" :labels="labels" @close="closeExport" />
    <FamilyRemovalDialog v-if="pendingRemoval" v-bind="pendingRemoval"
      @cancel="pendingRemoval = null" @done="finishRemoval(true)" @refresh="finishRemoval(false)" />
  </div>
</template>

<style scoped>
.customer-page {
  --gutter: clamp(24px, 4.4cqw, 80px);
  min-height: 100vh; min-height: 100dvh; padding-bottom: max(32px, env(safe-area-inset-bottom));
  background: var(--canvas);
}
.wrap { width: min(calc(100% - 2 * var(--gutter)), 1440px); margin: 0 auto; }
.heading, .title, .tools, .contact, .student, .pager, .pager > div, button {
  display: flex; align-items: center;
}
.heading, .pager { justify-content: space-between; }
button { justify-content: center; gap: 6px; min-width: 44px; min-height: 44px; }
svg { width: 18px; height: 18px; display: block; flex: none; fill: currentColor; }
.heading {
  position: sticky; top: var(--staff-header-height); z-index: 3;
  margin: 16px calc(-1 * var(--gutter)) 8px;
  padding: 16px var(--gutter);
  background: var(--frost); -webkit-backdrop-filter: saturate(180%) blur(20px);
  backdrop-filter: saturate(180%) blur(20px);
}
.title { gap: 16px; flex-wrap: wrap; }
.counts { display: flex; align-items: center; gap: inherit; }
.pending-entry {
  color: var(--review-text); font-size: 15px; font-weight: 600; gap: 7px; white-space: nowrap;
  border-radius: var(--pill); padding: 0 12px; background: var(--review-bg);
}
.pending-entry strong {
  border-radius: var(--pill); padding: 2px 6px; min-width: 23px; font-size: 13px;
  font-variant-numeric: tabular-nums; background: var(--paper);
}
.pending-entry:hover { box-shadow: inset 0 0 0 1px var(--review-text); }
.reason { font-size: 14px; color: var(--review-text); }
.empty-review { margin: 10px auto 0; max-width: 28em; font-size: 15px; }
.total { color: var(--muted); white-space: nowrap; }
.demo { color: var(--muted); font-size: 14px; letter-spacing: -.224px; }
.demo::before { content: ''; display: inline-block; margin: 0 12px 0 0; width: 1px; height: 12px; background: var(--chip); }
.tools { gap: 20px; flex: none; }
.switch-list, .export { color: var(--blue); font-size: 15px; }
.switch-list:hover, .export:enabled:hover { text-decoration: underline; text-underline-offset: 3px; }
.export-hint { margin-top: 12px; color: var(--body-subtle); font-size: 14px; }
.deleted-at { font-size: 14px; font-variant-numeric: tabular-nums; }
th.deleted-at { width: 104px; }
.refresh { color: var(--blue); font-size: 17px; }
.refresh span { line-height: 1.47; }
.refresh:disabled svg { animation: turning 1.2s linear infinite; }
@keyframes turning { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .refresh:disabled svg { animation: none; }
}
.success { margin-bottom: 16px; font-size: 17px; font-weight: 600; color: var(--text-mint); }
.results {
  position: relative; overflow: hidden; margin-top: 24px;
  background: var(--paper); border: 1px solid var(--line); border-radius: var(--card);
}
.results[aria-busy="true"]::before {
  content: ""; position: absolute; inset: 0 0 auto; height: 2px; background: var(--blue);
}
table { width: 100%; border-collapse: collapse; table-layout: fixed; text-align: left; }
th, td { padding: 16px 10px; border-bottom: 1px solid var(--divider); overflow-wrap: anywhere; }
th {
  padding-block: 14px; background: var(--sky); color: var(--body-subtle); font-size: 14px;
  font-weight: 400; line-height: 1.43; letter-spacing: -.224px; border-color: var(--line);
}
th:first-child, td:first-child { padding-left: 24px; }
th:first-child { width: 24%; }
th:nth-child(2) { width: 27%; }
.with-reasons th:first-child { width: 20%; }
.with-reasons th:nth-child(2) { width: 23%; }
.with-reasons th:nth-child(3) { width: 17%; }
th:last-child { width: 128px; }
th:last-child, td:last-child { padding-right: 24px; text-align: right; }
td { color: var(--body-subtle); }
tbody tr { cursor: pointer; }
tbody tr:last-child td { border-bottom: 0; }
tbody tr:hover, tbody tr:focus-within { background: var(--pearl); }
tbody tr.added { background: var(--canvas); }
.detail-link button { margin-left: auto; color: var(--blue); gap: 4px; white-space: nowrap; }
.detail-link svg { width: 14px; height: 14px; }
.detail-link button:hover, .refresh:hover { text-decoration: underline; text-underline-offset: 3px; }
.contact { gap: 12px; color: var(--ink); }
.contact + .contact, .student + .student { margin-top: 12px; }
.contact > div, .student > span:first-child { min-width: 0; }
.review { margin-left: 6px; vertical-align: 1px; }
.phone, .student small, .muted {
  color: var(--muted); font-size: 14px; letter-spacing: -.224px; line-height: 1.47;
}
.phone { display: block; font-variant-numeric: tabular-nums; letter-spacing: 0; }
.student { flex-wrap: wrap; gap: 6px 8px; color: var(--ink); }
.mobile-label, .position { display: none; }
.pager { border-top: 1px solid var(--divider); padding: 12px 24px; font-size: 14px; color: var(--muted); }
.pager > div { gap: 6px; }
.pager button { border-radius: 50%; color: var(--blue); background: var(--canvas); }
.pager button:disabled { color: var(--disabled); }
.pager button[aria-current="page"] { background: var(--blue); color: var(--paper); }
.pager svg { width: 16px; height: 16px; }
.notice { padding: 80px 24px; text-align: center; color: var(--muted); }
.notice strong { font-size: 21px; color: var(--ink); font-weight: 600; }
.notice svg { margin: 0 auto 16px; width: 34px; height: 34px; }
.notice button { margin: 12px auto 0; color: var(--blue); }
[role="alert"] { color: var(--danger); font-weight: 600; }
@container (max-width: 1120px) {
  .customer-page { --gutter: 24px; }
  .export-text { display: none; }
  th, td { padding-inline: 6px; }
  th:first-child, td:first-child { padding-left: 17px; }
  th:last-child, td:last-child { padding-right: 17px; }
  th:last-child { width: 100px; }
  .contact { gap: 8px; }
  .contact .avatar { width: 34px; height: 34px; }
  .detail-link button { font-size: 14px; }
}
@container (max-width: 960px) {
  .title { gap: 8px; }
  .tools { gap: 10px; }
  .refresh span { display: none; }
  td.campus, td.campus ~ td { font-size: 14px; }
  .contact .avatar { display: none; }
}
@container (max-width: 833px) {
  .customer-page { --gutter: 20px; }
  .heading { padding-block: 12px; margin-block: 8px; }
  .title { gap: 4px 12px; }
  .total, .demo { font-size: 14px; }
  .tools { gap: 8px; }
  .refresh { background: var(--paper); border-radius: 50%; }
  .results { background: none; border: 0; overflow: visible; margin-top: 17px; }
  .notice, tbody tr { background: var(--paper); border: 1px solid var(--line); border-radius: var(--card); }
  table { display: block; }
  thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  tbody { display: grid; gap: 16px; }
  tbody tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) auto; padding: 20px; }
  tbody tr.deleted { grid-template-columns: repeat(2, minmax(0, 1fr)) auto; }
  tr.deleted td.deleted-at {
    grid-column: 1 / -1; grid-row: 3; display: flex; gap: 12px;
    align-items: baseline; margin-bottom: 10px; color: var(--muted);
  }
  tbody tr.added { border-color: var(--blue); background: var(--paper); }
  tbody td, tbody td:first-child, tbody td:last-child {
    display: block; border: 0; padding: 0; font-size: 14px; letter-spacing: -.224px;
  }
  td.parents, td.children, td.traits { grid-column: 1 / -1; }
  tbody td.parents { display: flex; flex-wrap: wrap; gap: 12px 20px; align-items: center; margin-bottom: 16px; }
  .contact { min-width: 0; font-size: 17px; }
  .contact .avatar { display: grid; }
  .contact + .contact { margin-top: 0; }
  .mobile-label { display: block; color: var(--muted); line-height: 1.47; margin-bottom: 4px; }
  tbody td.children, tbody td.traits { display: flex; gap: 16px; align-items: flex-start; }
  .children .mobile-label, .traits .mobile-label { flex: none; margin: 3px 0 0; }
  .student { font-size: 17px; gap: 4px; }
  .student + .student { margin-top: 8px; }
  tbody td.traits { margin-top: 12px; }
  table:not(.with-reasons) td.children, tbody td.traits {
    margin-bottom: 12px; padding-bottom: 16px; border-bottom: 1px solid var(--divider);
  }
  .detail-link { align-self: center; }
  .pager { border: 0; padding: 16px 0 0; }
  .pager button { background: var(--paper); }
  .pager .number { display: none; }
  .position { display: inline; min-width: 44px; text-align: center; }
  .heading { flex-wrap: wrap; row-gap: 12px; }
  .title { width: 100%; }
  .pending-entry { margin-left: auto; }
  .tools:has(.switch-list) { width: 100%; }
  .switch-list { margin-right: auto; }
}
@container (max-width: 550px) {
  .customer-page { --gutter: 16px; }
  .title { align-items: center; gap: 3px 10px; }
  .demo { font-size: 12px; }
  .demo::before { display: none; }
  .heading { margin-block: 4px; }
  .contact .avatar { width: 32px; height: 32px; }
  tbody tr { padding: 16px; }
  tbody td.parents { gap: 12px; }
  .phone { font-size: 13px; }
  .pager { flex-wrap: wrap; gap: 8px; }
  .pager > div { margin-left: auto; }
}
@container (max-width: 419px) {
  .title:has(.pending-entry) .counts { flex-direction: column; align-items: flex-start; gap: 0; }
  .tools .create svg { display: none; }
}
@container (max-width: 385px) {
  .customer-page { --gutter: 12px; }
  .contact .avatar, .detail-link svg { display: none; }
  .tools { gap: 4px; }
  .title { column-gap: 6px; }
  .title .total { font-size: 12px; }
  .pending-entry { padding-inline: 8px; gap: 4px; font-size: 14px; }
  .tools .export svg, .tools .switch-list svg { display: none; }
  .tools .switch-list, .tools .export { font-size: 14px; }
  tbody tr { padding: 14px; }
  .detail-link button { font-size: 14px; }
}
</style>
