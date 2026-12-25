<script setup>
import { computed, nextTick, onUnmounted, provide, ref, watch } from 'vue'
import { Reading } from '@element-plus/icons-vue'
import { createPreview, demoKey, students, tabs, upcoming } from '../../../modules/family-school/parent-preview.js'
import ParentHome from './components/ParentHome.vue'
import Activities from './components/Activities.vue'
import Album from './components/Album.vue'
import Growth from './components/Growth.vue'
import Study from './components/Study.vue'
import Account from './components/Account.vue'
import CoverSettings from './components/CoverSettings.vue'
import logo from '../../../assets/logo.png'

const pages = {
  home: ParentHome, activities: Activities, event: Activities, notices: Activities, films: Activities,
  album: Album, growth: Growth, galleries: Growth, report: Growth, tasks: Study, homework: Study, feedback: Study,
  mine: Account, family: Account, edit: Account, rights: Account, member: Account, login: Account,
  covers: CoverSettings, desktop: CoverSettings,
}
const titles = {
  event: '活动详情', notices: '项目通知', films: '往期回顾', album: '活动相册',
  report: '成长报告', galleries: '我的相册', tasks: '学生作业', homework: '作业详情', feedback: '活动反馈',
  family: '家庭资料', edit: '申请更正', rights: '授权管理', member: '我的会员',
}
const state = createPreview()
const scroll = ref(null)
const showChildren = ref(false)
const current = computed(() => state.route.page)
const isMain = computed(() => tabs.some(tab => tab[0] === current.value))
const isEditor = computed(() => ['covers','desktop'].includes(current.value))
const toast = ref('')
const section = ref(null)
const positions = new Map()
let timer
let rootId = 0
let depth = 0
function inform(text) {
  clearTimeout(timer)
  toast.value = text
  timer = setTimeout(() => { toast.value = '' }, 2700)
}
function display(page, id, mode, y = 0) {
  if (!Object.hasOwn(pages, page)) page = 'home'
  const record = state.history.find(item => item.id === id)
  const future = upcoming.find(item => item.id === id)
  if ((page === 'event' && !record && !future) ||
    (['homework','album','feedback'].includes(page) && !record) ||
    (page === 'report' && !state.history.length) ||
    (page === 'album' && !state.photosAllowed)) {
    page = 'home'
    id = null
  }
  state.route = { page, id, mode }
  state.item = record || future
  toast.value = ''
  showChildren.value = false
  nextTick(() => {
    if (scroll.value) scroll.value.scrollTop = y
    section.value?.focus({ preventScroll: true })
  })
}
function navigate(page, id = null, mode = '', reset = false) {
  const replace = reset || tabs.some(t => t[0] === page) || ['covers','desktop','login'].includes(page)
  if (replace) {
    rootId++
    depth = 0
    positions.clear()
  } else {
    positions.set(depth++, scroll.value?.scrollTop || 0)
  }
  const data = { page, id, mode, rootId, depth }
  window.history[replace ? 'replaceState' : 'pushState'](data, '', '#' + [page,id,mode].filter(Boolean).join('/'))
  display(page, id, mode)
}
function restore({ state: entry }) {
  if (!entry || entry.rootId !== rootId) {
    navigate(current.value === 'login' ? 'login' : 'home')
    return
  }
  depth = entry.depth
  display(entry.page, entry.id, entry.mode, positions.get(depth))
}
function back() {
  if (depth) window.history.back()
  else navigate('home')
}
function choose(student) {
  showChildren.value = false
  if (state.child === student.id) return
  state.child = student.id
  state.filters = {}
  const page = current.value
  navigate(isMain.value || ['notices','member','galleries','tasks','family','rights'].includes(page) ? page : 'home', null, '', true)
}
const [page, id, mode] = location.hash.slice(1).split('/')
Object.assign(state, { go: navigate, back, inform, switchChild: () => { showChildren.value = true } })
navigate(Object.hasOwn(pages, page) ? page : 'home', id, mode, true)
provide(demoKey, state)
window.addEventListener('popstate', restore)
onUnmounted(() => { clearTimeout(timer); window.removeEventListener('popstate', restore) })
watch(current, page => { document.title = (titles[page] || '迷宫蓝') + ' · 手机设计预览' }, { immediate: true })
</script>

<template>
  <div class="preview" :class="{ desktop: current === 'desktop' }">
    <aside class="preview-tools" aria-label="设计预览切换">
      <img :src="logo" alt="迷宫蓝共创书店">
      <strong>界面预览</strong>
      <button v-for="[view, icon, label] in [['home','user-o','家长端 · 手机'], ['covers','setting-o','选图 · 工作手机'], ['desktop','desktop-o','选图 · 工作电脑']]"
        :key="view" :class="{on: view === 'home' ? !isEditor : current === view}" @click="navigate(view)">
        <van-icon :name="icon" />{{ label }}
      </button>
      <p>虚构家庭 · 仅供体验<br>刷新后恢复初始状态</p>
    </aside>

    <section ref="section" class="phone" tabindex="-1" aria-label="界面预览" @keydown.esc="showChildren = false">
      <div ref="scroll" class="screen-scroll" :class="{ 'has-nav': isMain }">
        <header v-if="titles[current]" class="bar">
          <button class="icon" aria-label="返回" @click="back"><van-icon name="arrow-left" /></button>
          <h1>{{ titles[current] }}</h1>
          <button v-if="current === 'notices'" class="icon" aria-label="刷新通知" @click="inform('已显示各期最新通知')"><van-icon name="replay" /></button>
        </header>
        <component :is="pages[current]" :key="current + '-' + state.child + '-' + state.route.id" />
      </div>
      <nav v-if="isMain" class="bottom-nav" aria-label="家长端导航">
        <button v-for="[key, label, icon, filled] in tabs" :key="key"
          :aria-current="current === key ? 'page' : undefined" @click="navigate(key)">
          <Reading v-if="key === 'growth'" aria-hidden="true" style="width:25px;height:25px;fill:currentColor" />
          <van-icon v-else :name="current === key && filled ? filled : icon" />{{ label }}
        </button>
      </nav>
      <div v-if="showChildren" class="shade" @click.self="showChildren = false">
        <div class="sheet" role="dialog" aria-modal="true" aria-label="切换孩子">
          <div class="line"><h2>切换孩子</h2><button class="icon" aria-label="关闭" @click="showChildren = false"><van-icon name="cross" /></button></div>
          <button v-for="child in students" :key="child.id" class="row" @click="choose(child)">
            <img v-if="child.avatar && state.published[child.id]" :src="child.avatar" class="avatar" alt="">
            <van-icon v-else name="user-circle-o" size="36" color="#4067a7" />
            <span class="grow">{{ child.name }}<small>{{ child.member }}</small></span>
            <van-icon v-if="child.id === state.child" name="checked" color="#0066cc" />
          </button>
        </div>
      </div>
      <div v-if="toast" class="preview-toast" role="status">{{ toast }}</div>
    </section>
  </div>
</template>
