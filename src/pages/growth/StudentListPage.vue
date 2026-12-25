<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowDown, ArrowLeft, ArrowRight, Refresh, Search } from '@element-plus/icons-vue'
import StaffHeader from '../../components/StaffHeader.vue'
import { requestArchive } from '../../modules/growth/archive.js'
import StudentArchiveDialog from './components/StudentArchiveDialog.vue'

const isMobile = document.documentElement.dataset.area === 'mobile'
const SearchField = defineAsyncComponent(async () => {
  if (isMobile) {
    await import('vant/es/search/style/index.mjs')
    return import('vant/es/search/index.mjs')
  }
  await import('element-plus/es/components/input/style/css.mjs')
  return import('element-plus/es/components/input/index.mjs')
})

const result = ref(null)
const keyword = ref('')
const campus = ref('')
const loading = ref(false)
const error = ref('')
const selected = ref(null)
const pages = computed(() => result.value ? Math.ceil(result.value.total / result.value.pageSize) : 0)
let request
let timer

function stopSearch() {
  clearTimeout(timer)
  request?.abort()
}

async function load(page = 1) {
  stopSearch()
  const current = new AbortController()
  request = current
  loading.value = true
  error.value = ''
  try {
    const data = await requestArchive('search', { keyword: keyword.value, campus: campus.value, page }, current.signal)
    if (current.signal.aborted) return
    if ((result.value && result.value.username !== data.username) ||
        (campus.value && !data.campuses.includes(campus.value))) {
      result.value = null
      return reset()
    }
    result.value = data
    if (page > 1) window.scrollTo(0, 0)
  } catch {
    if (!current.signal.aborted) {
      result.value = null
      error.value = '暂时无法读取学员列表，请检查连接后重试。'
    }
  } finally {
    if (request === current) loading.value = false
  }
}

function search(text) {
  keyword.value = text
  stopSearch()
  loading.value = true
  timer = setTimeout(() => load(), text ? 250 : 0)
}

function reset() {
  keyword.value = ''
  campus.value = ''
  load()
}

function openArchive({ id, studentId }) {
  if (loading.value) return
  const { username, isDemo } = result.value
  selected.value = { username, isDemo, id, studentId }
}

function refresh() {
  if (!selected.value) load(result.value?.page)
}

function visibilityChanged() {
  if (document.hidden) stopSearch()
  else refresh()
}

onMounted(() => {
  load()
  document.addEventListener('visibilitychange', visibilityChanged)
})
onBeforeUnmount(() => {
  stopSearch()
  document.removeEventListener('visibilitychange', visibilityChanged)
})
</script>

<template>
  <div class="staff-page growth-page">
    <StaffHeader active="growth" :username="result?.username" />
    <main>
      <div class="heading">
        <h1>成长档案</h1>
        <span v-if="result" role="status">共 {{ result.total }} 位学员</span>
        <span v-if="result?.isDemo || result?.isShowcase" class="demo">示例数据</span>
        <button class="refresh" type="button" aria-label="刷新学员列表" @click="refresh">
          <Refresh aria-hidden="true" /><span>刷新</span>
        </button>
      </div>
      <div class="filters" role="search">
        <SearchField class="search" :model-value="keyword"
          v-bind="isMobile ? { clearTrigger: 'always' } : { prefixIcon: Search, 'aria-label': '搜索学员、小名或家长' }"
          maxlength="80" clearable autocomplete="off" placeholder="学员姓名、小名或家长姓名"
          @update:model-value="search" @keydown.enter.prevent="load()" @search="load()" />
        <label class="campus">
          <select v-model="campus" aria-label="筛选校区" @change="load()">
            <option value="">全部校区</option>
            <option v-for="name in result?.campuses" :key="name">{{ name }}</option>
          </select>
          <ArrowDown aria-hidden="true" />
        </label>
        <button class="primary-action" type="button" @click="load()">查询</button>
        <button class="reset" type="button" @click="reset">重置</button>
      </div>
      <section aria-label="学员列表" :aria-busy="loading">
        <div v-if="error" class="empty" role="alert">{{ error }}<button @click="load()">重新加载</button></div>
        <p v-else-if="!result" class="empty" role="status">正在读取学员…</p>
        <div v-else-if="!result.total" class="empty">
          <template v-if="keyword.trim() || campus">没找到符合条件的学员<button @click="reset">清空条件</button></template>
          <template v-else>暂无可查看的学员<p>在客户中心登记的孩子会按家庭权限出现在这里。</p></template>
        </div>
        <template v-else>
          <div class="row labels" aria-hidden="true">
            <span>学员 / 会员身份</span><span>家长</span><span>归属校区</span><span>{{ result.canManageFiles ? '参加活动' : '登记日期' }}</span><span>操作</span>
          </div>
          <ul>
            <li v-for="student in result.rows" :key="student.studentId">
              <button type="button" class="row" aria-haspopup="dialog" :disabled="loading" @click="openArchive(student)">
                <span class="person">
                  <span class="avatar" aria-hidden="true">{{ student.name.slice(0, 1) }}</span>
                  <span class="identity">
                    <span class="name">
                      <strong>{{ student.name }}<template v-if="student.nickname">（{{ student.nickname }}）</template></strong>
                      <span class="membership" :data-membership="student.membership">{{ student.membership }}</span>
                    </span>
                    <span class="number">学员编号 {{ student.studentId }}</span>
                  </span>
                </span>
                <span class="parents"><small>家长</small>{{ student.guardians || '未登记' }}</span>
                <span><small>校区</small>{{ student.campus || '未设置' }}</span>
                <span v-if="result.canManageFiles"><small>参加活动</small>{{ student.activityCount }} 场</span>
                <span v-else><small>登记日期</small>{{ student.registeredOn || '未记录' }}</span>
                <span class="open">查看档案<ArrowRight aria-hidden="true" /></span>
              </button>
            </li>
          </ul>
          <nav v-if="pages > 1" aria-label="学员列表分页">
            <button :disabled="loading || result.page === 1" @click="load(result.page - 1)"><ArrowLeft aria-hidden="true" />上一页</button>
            <span>第 {{ result.page }} / {{ pages }} 页</span>
            <button :disabled="loading || result.page === pages" @click="load(result.page + 1)">下一页<ArrowRight aria-hidden="true" /></button>
          </nav>
        </template>
      </section>
    </main>
    <StudentArchiveDialog v-if="selected" :target="selected" @close="selected = null; refresh()" />
  </div>
</template>

<style scoped>
.growth-page { --gutter: clamp(20px, 4.4cqw, 80px); padding-bottom: max(32px, env(safe-area-inset-bottom)); }
main { width: min(calc(100% - 2 * var(--gutter)), 1440px); margin: auto; }
.heading, .filters, .person, .name, .open, nav, button { display: flex; align-items: center; gap: 12px; }
.heading { gap: 16px; margin: 32px 0 24px; color: var(--muted); }
.demo { color: var(--text-blue); font-size: 14px; }
button { min-height: 44px; min-width: 44px; color: var(--blue); justify-content: center; gap: 5px; }
button:hover:not(.row, .primary-action) { text-decoration: underline; text-underline-offset: 3px; }
.refresh { margin-left: auto; }
svg { flex: none; width: 17px; height: 17px; fill: currentColor; }
.search { flex: 1; max-width: 520px; min-width: 0; padding: 0; background: none; }
.search :deep(.el-input__wrapper), .search :deep(.van-search__content), select {
  background: var(--paper); min-height: 44px; border: 1px solid var(--line); border-radius: var(--pill);
  padding-inline: 18px; box-shadow: none;
}
.search :deep(.van-search__content) { align-items: center; padding-inline: 16px 6px; }
.search :deep(.van-search__field) { height: auto; padding: 0; align-items: center; }
.search :deep(.van-field__left-icon) { color: var(--muted); }
.search :deep(input) { font: inherit; font-size: 17px; }
.search :deep(input::placeholder) { color: var(--muted); opacity: 1; }
.search :deep(.el-input__wrapper:focus-within), .search :deep(.van-search__content:focus-within), select:focus-visible {
  outline: 2px solid var(--focus); outline-offset: -2px;
}
.campus { position: relative; width: clamp(140px, 18cqw, 240px); }
select { width: 100%; appearance: none; padding-right: 36px; border-radius: var(--control); cursor: pointer; }
.campus svg { width: 14px; pointer-events: none; position: absolute; top: 14px; right: 13px; }
section { margin-top: 24px; background: var(--paper); border: 1px solid var(--line); border-radius: var(--card); }
.empty { padding: 64px 16px; text-align: center; color: var(--muted); }
.empty button { margin: 8px auto 0; }
ul { list-style: none; padding: 0; margin: 0; }
.row {
  display: grid; grid-template-columns: 2fr 1.25fr 1fr minmax(105px, 1fr) auto; gap: 16px;
  text-align: left; padding: 16px 24px; width: 100%; color: var(--ink); overflow-wrap: anywhere;
}
.labels { color: var(--body-subtle); font-size: 14px; background: var(--pearl); border-radius: var(--card) var(--card) 0 0; }
li { border-top: 1px solid var(--divider); }
button.row:hover { background: var(--pearl); }
li:last-child button { border-radius: 0 0 var(--card) var(--card); }
#app .row:enabled:active { transform: none; background: var(--sky); }
.name { flex-wrap: wrap; gap: 4px 8px; }
.number, small { font-size: 14px; color: var(--muted); }
.number { display: block; margin-top: 3px; }
small { display: none; }
.open { color: var(--blue); gap: 4px; }
nav { color: var(--muted); justify-content: center; padding: 10px; font-size: 14px; gap: 24px; border-top: 1px solid var(--divider); }
@container (max-width: 833px) {
  .heading { margin-block: 20px; font-size: 14px; gap: 10px; }
  section { background: none; border: none; margin-top: 16px; }
  .labels { display: none; }
  ul { display: grid; gap: 12px; }
  li, .empty { background: var(--paper); border: 1px solid var(--line); border-radius: var(--card); }
  button.row { grid-template-columns: 1fr auto; padding: 16px; gap: 8px; font-size: 14px; border-radius: var(--card); }
  .person { grid-column: 1; font-size: 17px; margin-bottom: 5px; }
  .parents { grid-column: 1 / -1; }
  small { display: inline; margin-right: 6px; }
  .open { grid-area: 1 / 2; justify-self: end; }
  nav { border: 0; gap: 16px; }
}
@container (max-width: 640px) {
  .growth-page { --gutter: 16px; }
  .heading { flex-wrap: wrap; gap: 5px 10px; margin: 12px 0; }
  .refresh span { display: none; }
  .refresh { background: var(--paper); border-radius: 50%; }
  .filters { flex-wrap: wrap; gap: 8px; }
  .search { flex: 0 0 100%; max-width: none; }
  .campus { flex: 1; min-width: 0; }
  .search :deep(input::placeholder) { font-size: 14px; }
  .row .avatar { display: none; }
}
@container (max-width: 385px) {
  .growth-page { --gutter: 12px; }
  .heading { gap: 5px; }
  .demo { font-size: 12px; }
  .open svg { display: none; }
  button.row { padding: 12px; }
}
</style>
