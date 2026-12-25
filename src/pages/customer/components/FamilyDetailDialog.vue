<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowLeft, ArrowRight, Clock, Delete, EditPen, Hide, Lock, View } from '@element-plus/icons-vue'
import FamilyCreateDialog from './FamilyCreateDialog.vue'
import FamilyReviewDialog from './FamilyReviewDialog.vue'
import FamilyTimeline from './FamilyTimeline.vue'
import StudentArchiveDialog from '../../growth/components/StudentArchiveDialog.vue'

const props = defineProps({ target: Object, keyword: String, options: Object })
const emit = defineEmits(['close', 'requestDelete', 'reviewed'])
const isMobile = document.documentElement.dataset.area === 'mobile'
const ContactButton = defineAsyncComponent(() => isMobile
  ? import('vant/es/button/index.mjs')
  : import('element-plus/es/components/button/index.mjs'))

const dialog = ref(null)
const family = ref(null)
const timeline = ref(null)
const archive = ref(null)
const editing = ref(null)
const reviewing = ref(null)
const savedMessage = ref('')
const childId = ref(null)
const activeChild = computed(() => family.value?.children.find(child => child.id === childId.value))
const contact = ref(null)
const revealingId = ref(null)
const error = ref('')
const contactError = ref('')
const isUnavailable = ref(false)
let detailRequest
let contactRequest

function hideContact() {
  contactRequest?.abort()
  contact.value = null
  contactError.value = ''
  revealingId.value = null
}

function editFamily() {
  if (!family.value?.canEdit) return
  hideContact()
  savedMessage.value = ''
  editing.value = family.value
}

function requestDelete() {
  if (!family.value?.canDelete) return
  hideContact()
  emit('requestDelete', family.value)
}

function startReview() {
  if (!family.value?.canReview) return
  hideContact()
  reviewing.value = family.value
}

function reloadDetail(result) {
  editing.value = null
  reviewing.value = null
  family.value = null
  if (result?.unchanged) savedMessage.value = '资料没有变化。'
  else if (result) savedMessage.value = result.needsReview ? '修改已保存，这户仍需核对。' : '修改已保存。'
  loadFamily()
}

function selectChild(id) {
  if (id === childId.value) return
  hideContact()
  childId.value = id
}

function openArchive() {
  hideContact()
  archive.value = { ...props.target, studentId: activeChild.value.id }
}

function closeArchive(studentId) {
  archive.value = null
  if (family.value?.children.some(child => child.id === studentId)) selectChild(studentId)
}

function firstChild(children) {
  const keyword = props.keyword.normalize('NFKC').trim().toLowerCase()
  if (!keyword) return children[0]
  const matches = (child, exact) => [child.name, child.nickname].some(value =>
    exact ? value.toLowerCase() === keyword : value.toLowerCase().includes(keyword))
  return children.find(child => matches(child, true)) || children.find(child => matches(child, false)) || children[0]
}

async function read(action, signal, guardianId) {
  const response = await fetch('/api/customers/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...props.target, guardianId }),
    signal: AbortSignal.any && AbortSignal.timeout ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : signal,
  })
  if (signal.aborted) return
  if (response.status === 401) {
    editing.value = null
    reviewing.value = null
    family.value = null
    window.location.replace('./')
    return
  }
  if (response.status === 403 || response.status === 404) {
    editing.value = null
    reviewing.value = null
    family.value = null
    hideContact()
    isUnavailable.value = true
    error.value = '当前无法查看这户家庭，请返回列表重新选择。'
    return
  }
  if (!response.ok) throw new Error()
  const result = await response.json()
  if (!signal.aborted) return result
}

async function loadFamily() {
  detailRequest?.abort()
  hideContact()
  error.value = ''
  isUnavailable.value = false
  const request = new AbortController()
  detailRequest = request
  try {
    const data = await read('detail', request.signal)
    if (!data || request.signal.aborted) return
    if (!data.canEdit) editing.value = null
    const selected = data.children.find(child => child.id === childId.value) || firstChild(data.children)
    childId.value = selected?.id
    family.value = data
  } catch {
    if (request.signal.aborted) return
    family.value = null
    error.value = '暂时无法读取家庭资料，请检查连接后重试。'
  }
}

async function toggleContact(guardianId) {
  const isVisible = contact.value?.id === guardianId
  hideContact()
  if (isVisible) return
  const request = new AbortController()
  contactRequest = request
  revealingId.value = guardianId
  try {
    const data = await read('contact', request.signal, guardianId)
    if (!request.signal.aborted && data?.id === guardianId) contact.value = data
  } catch {
    if (!request.signal.aborted) contactError.value = '暂时无法查看联系方式，请稍后重试。'
  } finally {
    if (!request.signal.aborted) revealingId.value = null
  }
}

// 切到别的页面时收起敏感资料，回来后重新核对账号和这户的查看权限。
function visibilityChanged() {
  if (document.hidden) {
    detailRequest?.abort()
    hideContact()
    family.value = null
  } else {
    loadFamily()
  }
}

onMounted(() => {
  dialog.value.showModal()
  loadFamily()
  document.addEventListener('visibilitychange', visibilityChanged)
  window.addEventListener('blur', hideContact)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', visibilityChanged)
  window.removeEventListener('blur', hideContact)
  detailRequest?.abort()
  hideContact()
  dialog.value.close()
})
</script>

<template>
  <dialog ref="dialog" class="detail" :class="{ editing: editing || archive }" aria-labelledby="detail-title" @cancel.prevent="emit('close')" @click.self="emit('close')">
    <div class="panel">
      <header>
        <button type="button" class="back" autofocus @click="emit('close')"><ArrowLeft aria-hidden="true" />返回列表</button>
        <h2 id="detail-title">家庭详情</h2>
        <button v-if="family?.canEdit" type="button" class="edit" @click="editFamily">
          <EditPen aria-hidden="true" />编辑家庭
        </button>
      </header>
      <div v-if="error" class="notice" role="alert">
        <p>{{ error }}</p>
        <button v-if="!isUnavailable" type="button" @click="loadFamily">重新加载</button>
      </div>
      <p v-else-if="!family" class="notice" role="status">正在读取家庭资料…</p>
      <div v-else class="content">
        <p v-if="savedMessage" class="saved" role="status">{{ savedMessage }}</p>
        <aside v-if="family.needsReview" class="review-panel" aria-label="家庭资料待核对">
          <div class="review-top">
            <div>
              <h3>家庭资料待核对</h3>
              <p>{{ family.reviewReasons || '早期记录，未保存原因' }}</p>
            </div>
            <button v-if="family.canReview" type="button" class="primary-action" aria-haspopup="dialog" @click="startReview">
              完成核对
            </button>
          </div>
          <details v-if="family.relatedFamilies?.length">
            <summary>对照其他家庭（{{ family.relatedFamilies.length }} 户）</summary>
            <article v-for="(other, index) in family.relatedFamilies" :key="index">
              <strong>{{ other.reasons }}</strong> · {{ other.campus || '未设置校区' }}
              <p v-for="(parent, i) in other.guardians" :key="i">{{ parent.name }}　{{ parent.phone || '未留手机' }}</p>
              <p>孩子　{{ other.children.join('、') || '未登记' }}</p>
            </article>
          </details>
          <p class="review-hint">{{ family.canReview ? '资料有误可先编辑，拿不准就保留待核对。' : '请由管理员核对这户资料。' }}</p>
        </aside>
        <section aria-labelledby="guardians-title">
          <div class="section-heading">
            <h3 id="guardians-title">家长信息</h3>
            <span v-if="target.isDemo" class="example">示例数据</span>
            <button class="history-link" type="button" aria-controls="history-title" @click="timeline.jumpToStart()">
              <Clock aria-hidden="true" />查看时间轴
            </button>
          </div>
          <article v-for="person in family.guardians" :key="person.id" class="guardian" :aria-label="person.name">
            <div class="person">
              <span class="avatar" aria-hidden="true">{{ person.name.slice(0, 1) }}</span>
              <div class="name">
                <strong>{{ person.name }}</strong><span v-if="person.relationship">{{ person.relationship }}</span>
              </div>
              <ContactButton v-if="family.canRevealContacts && (person.phone || person.wechat)"
                class="reveal" native-type="button" type="primary" :loading="revealingId === person.id"
                :aria-pressed="contact?.id === person.id" @click="toggleContact(person.id)">
                <component :is="contact?.id === person.id ? Hide : View" aria-hidden="true" />
                {{ contact?.id === person.id ? '隐藏联系方式' : '查看联系方式' }}
              </ContactButton>
            </div>
            <dl class="contact">
              <div><dt>手机号</dt><dd>{{ (contact?.id === person.id ? contact.phone : person.phone) || '未填写' }}</dd></div>
              <div><dt>微信号</dt><dd>{{ (contact?.id === person.id ? contact.wechat : person.wechat) || '未填写' }}</dd></div>
            </dl>
          </article>
          <p v-if="!family.guardians.length" class="empty">暂未登记家长</p>
          <p v-if="contactError" role="alert">{{ contactError }}</p>
        </section>

        <section aria-labelledby="children-title">
          <h3 id="children-title">孩子信息</h3>
          <template v-if="activeChild">
            <div v-if="family.children.length > 1" class="switcher" role="group" aria-label="切换孩子">
              <button v-for="(child, index) in family.children" :key="child.id" type="button"
                :aria-pressed="child.id === childId" @click="selectChild(child.id)">
                {{ child.name }}<template v-if="family.children.some(other => other.id !== child.id && other.name === child.name)">（孩子 {{ index + 1 }}）</template>
              </button>
            </div>
            <div class="student" aria-live="polite" aria-atomic="true">
              <div class="student-name">
                <strong>{{ activeChild.name }}</strong>
                <span class="membership" :data-membership="activeChild.membership">{{ activeChild.membership }}</span>
                <button type="button" class="archive-link" aria-haspopup="dialog" @click="openArchive">
                  成长档案<ArrowRight aria-hidden="true" />
                </button>
              </div>
              <dl class="facts child-facts">
                <div><dt>小名</dt><dd>{{ activeChild.nickname || '未填写' }}</dd></div>
                <div><dt>年龄</dt><dd>{{ activeChild.age == null ? '未填写' : activeChild.age + ' 岁' }}</dd></div>
                <div><dt>性别</dt><dd>{{ activeChild.gender || '未填写' }}</dd></div>
                <div><dt>登记日期</dt><dd>{{ activeChild.registeredOn || '未记录' }}</dd></div>
              </dl>
            </div>
          </template>
          <p v-else class="empty">暂未登记孩子</p>
        </section>

        <section aria-labelledby="family-title">
          <h3 id="family-title">家庭信息</h3>
          <dl class="facts household">
            <div><dt>归属校区</dt><dd>{{ family.campus || '未设置' }}</dd></div>
            <div><dt>客户来源</dt><dd>{{ family.source || '未记录' }}</dd></div>
            <div><dt>负责人</dt><dd>{{ family.owner || '未分配' }}</dd></div>
          </dl>
          <aside v-if="family.notes !== null" class="notes">
            <h4><Lock aria-hidden="true" />内部备注</h4>
            <p>{{ family.notes || '暂无备注' }}</p>
          </aside>
        </section>

        <FamilyTimeline ref="timeline" :events="family.timeline" />
        <div v-if="family.canDelete" class="removal">
          <button type="button" aria-haspopup="dialog" @click="requestDelete">
            <Delete aria-hidden="true" />删除家庭
          </button>
        </div>
      </div>
    </div>
  </dialog>
  <StudentArchiveDialog v-if="archive" :target="archive" from-family @close="closeArchive" />
  <FamilyCreateDialog v-if="editing" :original="editing" :target="target" :options="options"
    :is-demo="target.isDemo" :is-checking="!family" :check-error="error"
    @close="editing = null" @saved="reloadDetail" @reload="reloadDetail()" @retry="loadFamily" />
  <FamilyReviewDialog v-if="reviewing" :family="reviewing" :target="target" :checking="!family && !error"
    :stale="!!error || (family && (!family.canReview || family.revision !== reviewing.revision))"
    @close="reviewing = null" @reload="reloadDetail()" @done="emit('reviewed')" />
</template>

<style scoped>
.detail { --pad: 32px; width: min(660px, 94vw); margin: 0 0 0 auto; overflow-wrap: anywhere; }
.detail.editing, .detail.editing::backdrop { opacity: 0; }
.panel { height: 100vh; height: 100dvh; display: flex; flex-direction: column; }
.content { padding: 0 var(--pad) env(safe-area-inset-bottom); overflow: auto; overscroll-behavior: contain; }
header {
  display: grid; grid-template-columns: 1fr auto 1fr; align-items: center;
  padding: max(4px, env(safe-area-inset-top)) var(--pad) 4px; border-bottom: 1px solid var(--line);
}
h2 { font-size: 21px; }
h3 { margin-bottom: 12px; }
dl, dd { margin: 0; }
button {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  min-height: 44px; min-width: 44px; color: var(--blue); border-radius: var(--control);
}
svg { width: 17px; height: 17px; fill: currentColor; flex: none; }
.back { justify-self: start; margin-left: -4px; font-size: 14px; letter-spacing: -.224px; }
.edit { justify-self: end; font-size: 14px; white-space: nowrap; }
.back:hover, .edit:hover, .person .reveal:hover, .history-link:hover { text-decoration: underline; text-underline-offset: 4px; }
.section-heading { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.section-heading h3 { margin: 0 auto 0 0; }
.history-link { font-size: 14px; margin-block: -9px; white-space: nowrap; }
.saved { margin-top: 16px; color: var(--text-mint); font-weight: 600; }
.review-panel { margin-top: 18px; padding: 16px; background: var(--tint-gold); border-radius: var(--card); }
.review-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.review-top h3 { color: var(--review-text); margin: 0 0 4px; font-size: 17px; }
.review-panel p, .review-panel details { font-size: 14px; }
.review-panel summary { color: var(--blue); line-height: 1.45; padding: 12px 0; cursor: pointer; }
.review-panel article { background: var(--paper); border-radius: 10px; padding: 10px 14px; line-height: 1.65; }
.review-panel article + article { margin-top: 8px; }
.review-hint { margin-top: 10px; color: var(--body-subtle); }
.review-panel details:not([open]) + .review-hint { margin-top: 0; }
.example { font-size: 14px; color: var(--muted); }
.notice { margin: 80px var(--pad); text-align: center; color: var(--muted); }
.notice button { margin-top: 12px; }
section { padding: 20px 0; }
section + section { border-top: 1px solid var(--line); }
.removal { border-top: 1px solid var(--line); padding: 12px 0 20px; }
.removal button { color: var(--danger); font-size: 15px; }
.removal button:hover { text-decoration: underline; text-underline-offset: 4px; }
.empty, .name span, dt {
  font-size: 14px; line-height: 1.47; color: var(--muted); letter-spacing: -.224px;
}
.guardian + .guardian { padding-top: 10px; margin-top: 12px; border-top: 1px solid var(--divider); }
.person, .name, .contact, .switcher, .student-name, h4 {
  display: flex; align-items: center; gap: 12px;
}
.name, .switcher, .student-name { flex-wrap: wrap; row-gap: 6px; }
.person .reveal {
  margin-left: auto; flex: none; color: var(--blue); font-size: 14px; font-weight: 400;
  height: 44px; min-height: 44px; padding: 0; background: none; border: none; box-shadow: none;
}
.reveal :deep(span) { display: inline-flex; gap: 6px; align-items: center; }
.contact { align-items: flex-start; margin: 4px 0 0 52px; font-variant-numeric: tabular-nums; }
.contact div { flex: 1; min-width: 0; display: flex; gap: 12px; align-items: baseline; }
.contact dt { flex: none; }
dd { line-height: 1.47; }
.switcher { margin-bottom: 12px; gap: 8px; }
.switcher button {
  min-width: 92px; padding: 8px 16px; font-size: 14px; color: var(--ink);
  border: 1px solid var(--line); border-radius: var(--pill); background: var(--paper);
}
.switcher button[aria-pressed=true] { color: var(--text-blue); background: var(--sky); outline: 2px solid var(--focus); outline-offset: -2px; font-weight: 600; }
#app .switcher button:focus-visible { outline-offset: 2px; border-color: var(--focus); }
.student { background: var(--canvas); border-radius: var(--card); padding: 16px 20px; }
.student-name { margin-bottom: 12px; }
.archive-link { margin: -8px 0 -8px auto; font-size: 14px; white-space: nowrap; gap: 3px; }
.archive-link:hover { text-decoration: underline; text-underline-offset: 3px; }
.archive-link svg { width: 14px; }
.facts { display: grid; gap: 12px; }
.facts dt { margin-bottom: 4px; }
.child-facts { grid-template-columns: 1fr .8fr .8fr 1.2fr; }
.household { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.notes { margin-top: 16px; }
h4 { font-size: 14px; color: var(--body-subtle); font-weight: 600; gap: 5px; }
.notes p { white-space: pre-wrap; margin-top: 6px; line-height: 1.47; }
[role="alert"] { color: var(--danger); font-weight: 600; margin-top: 12px; }
@container (min-width: 661px) {
  section { padding-block: clamp(12px, 1.8dvh, 24px); }
  h3 { margin-bottom: 8px; }
  .guardian + .guardian { margin-top: 8px; padding-top: 6px; }
  .student { padding-block: 12px; }
  .student-name, .switcher { margin-bottom: 8px; }
  .household { row-gap: 10px; }
  .notes { margin-top: 12px; }
}
@container (max-width: 660px) {
  .detail { --pad: 20px; width: min(100vw, 480px); margin: auto; }
  .back { gap: 3px; }
  .example { font-size: 12px; }
  .name { gap: 3px 8px; }
  .contact { margin: 6px 0 0; font-size: 17px; }
  .contact div { display: block; }
  .contact dd { margin-top: 3px; }
  .student { padding: 16px; }
  .child-facts { grid-template-columns: 1fr 1fr; }
  .household { column-gap: 8px; }
}
@container (max-width: 385px) {
  .detail { --pad: 16px; }
  .person .avatar { display: none; }
  .household { gap: 12px 6px; }
  .household dd { font-size: 14px; }
  .student { padding: 14px; }
  .contact { font-size: 14px; }
  .back { gap: 1px; }
}
</style>
