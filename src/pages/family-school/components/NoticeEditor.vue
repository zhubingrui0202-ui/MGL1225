<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { Close } from '@element-plus/icons-vue'
import { hasSchedule, noticeTypes, readNotice, requestNotices } from '../../../modules/family-school/project-notices.js'
import NoticeContent from './NoticeContent.vue'

const props = defineProps({ students: Array, previous: Object })
const emit = defineEmits(['close', 'published'])
const dialog = ref(null)
const main = ref(null)
const previous = props.previous
const form = reactive({
  project: previous?.project || '', period: previous?.period ?? '', kind: previous?.kind || 'meeting',
  start: previous?.start || '', end: previous?.end || '', place: previous?.place || '', items: previous?.items || '',
  title: previous?.kind === 'custom' ? previous.title : '',
})
const messages = reactive({ meeting: '', change: '', cancel: '', custom: '' })
if (previous) messages[previous.kind] = previous.body
const studentIds = ref(previous?.studentIds.slice() || [])
const snapshot = () => JSON.stringify([form, messages, studentIds.value.toSorted()])
const initial = snapshot()
const selected = computed(() => props.students.filter(s => studentIds.value.includes(s.studentId)))
const removed = computed(() => props.students.filter(s => previous?.studentIds.includes(s.studentId) && !studentIds.value.includes(s.studentId)))
const parents = computed(() => new Set(selected.value.flatMap(s => s.parents)).size)
const preview = ref(null)
const discard = ref(false)
const busy = ref(false)
const error = ref('')
const controller = new AbortController()
let pending
watch(snapshot, () => { error.value = '' })

async function step(notice) {
  preview.value = notice
  error.value = ''
  await nextTick()
  main.value?.focus()
  if (main.value) main.value.scrollTop = 0
}

function close() {
  if (busy.value) return
  if (discard.value) discard.value = false
  else if (preview.value) step(null)
  else if (initial !== snapshot()) discard.value = true
  else emit('close')
}

function inspect() {
  const result = readNotice({ ...form, body: messages[form.kind] })
  if (result.error) error.value = result.error
  else if (!studentIds.value.length) {
    error.value = '请至少选一名本期参加的孩子。'
    main.value.querySelector('.recipient-list').scrollIntoView({ block: 'nearest' })
  } else if (previous && initial === snapshot()) error.value = '通知和名单没有变化，无需重复发布。'
  else step(result.notice)
}

async function publish() {
  if (busy.value || !preview.value) return
  busy.value = true
  error.value = ''
  const content = JSON.stringify([preview.value, studentIds.value])
  if (pending?.content !== content) pending = { content, requestId: crypto.randomUUID() }
  try {
    const { id } = await requestNotices('publish', {
      notice: preview.value, studentIds: studentIds.value, confirmed: true,
      requestId: pending.requestId, previousId: previous?.id ?? 0,
    }, controller.signal)
    if (!controller.signal.aborted) emit('published', id)
  } catch (reason) {
    if (!controller.signal.aborted) error.value = reason instanceof TypeError
      ? '未能确认发布结果。请检查网络，再点确认发布。' : reason.message
  } finally {
    busy.value = false
  }
}

onMounted(() => dialog.value.showModal())
onBeforeUnmount(() => {
  controller.abort()
  dialog.value.close()
})
</script>

<template>
  <dialog ref="dialog" class="editor" aria-labelledby="notice-title" @cancel.prevent="close">
    <header>
      <h2 id="notice-title">{{ preview ? '预览通知' : previous ? '更新通知' : '新建通知' }}</h2>
      <button type="button" :disabled="busy" aria-label="返回" @click="close"><Close /></button>
    </header>
    <div ref="main" class="body" tabindex="-1">
      <template v-if="preview">
        <NoticeContent :notice="preview" />
        <section class="audience">
          <h3>通知范围 · {{ selected.length }} 名孩子，{{ parents }} 位家长</h3>
          <p v-for="s in selected" :key="s.studentId">{{ s.name }}（{{ s.studentId }}） · {{ s.parents.join('、') }}</p>
          <p v-if="previous" class="warning">发布后，本期旧通知只留给管理员查看。</p>
          <p v-if="removed.length" class="warning">本次移除{{ removed.map(s => s.name + '（' + s.studentId + '）').join('、') }}，对应孩子名下不再显示本期通知。</p>
          <p>以上名单仅管理员可见。家长登录后查看通知，不会收到微信消息。</p>
        </section>
      </template>
      <form v-else id="notice-form" @submit.prevent="inspect">
        <fieldset :disabled="discard">
          <legend>通知内容</legend>
          <div class="pair">
            <label>项目名称<input v-model="form.project" required maxlength="100" :readonly="!!previous" placeholder="如 小小书店店长"></label>
            <label>第几期<input v-model.number="form.period" type="number" min="1" max="99999" inputmode="numeric"
              :readonly="!!previous" placeholder="如 3" required></label>
          </div>
          <div class="kinds" role="radiogroup" aria-label="通知类型">
            <label v-for="(label, kind) in noticeTypes" :key="kind">
              <input v-model="form.kind" type="radio" name="kind" :value="kind">
              <span>{{ label }}</span>
            </label>
          </div>
          <template v-if="hasSchedule(form.kind)">
            <label>{{ form.kind === 'change' ? '调整后开始时间' : '活动开始时间' }}
              <input v-model="form.start" type="datetime-local" required>
            </label>
            <label>{{ form.kind === 'change' ? '调整后结束时间' : '活动结束时间' }}
              <input v-model="form.end" type="datetime-local" required>
            </label>
            <label>集合地点<input v-model="form.place" required maxlength="200" placeholder="请写清门店或集合位置"></label>
            <label>携带物品（选填）<input v-model="form.items" maxlength="500" placeholder="如 水杯、遮阳帽"></label>
          </template>
          <label v-if="form.kind === 'custom'">通知标题<input v-model="form.title" required maxlength="80"></label>
          <label>{{ form.kind === 'cancel' ? '取消说明或后续安排' : form.kind === 'custom' ? '通知正文' : '补充说明（选填）' }}
            <textarea v-model="messages[form.kind]" :rows="hasSchedule(form.kind) ? 3 : 6" maxlength="2000"
              :required="!hasSchedule(form.kind)" placeholder="请填写要告诉家长的内容"></textarea>
          </label>
        </fieldset>
        <fieldset class="recipient-list" :disabled="discard">
          <legend>本期孩子 <small>已选 {{ selected.length }} 名</small></legend>
          <p>只列出虚构学员，请核对姓名和编号。只有对应的试用家长能看。</p>
          <label v-for="s in students" :key="s.studentId" :class="{ picked: studentIds.includes(s.studentId) }">
            <input v-model="studentIds" type="checkbox" :value="s.studentId">
            <span>{{ s.name }} <small>{{ s.studentId }}</small><small class="guardians">{{ s.parents.join('、') }}</small></span>
          </label>
          <p v-if="form.kind === 'change' || form.kind === 'cancel'" class="warning">这里只发布通知，不会修改小程序的活动或报名。</p>
        </fieldset>
      </form>
    </div>
    <footer>
      <template v-if="discard">
        <p role="alert">这份通知还没有发布，要放弃本次填写吗？</p>
        <div class="actions">
          <button type="button" class="secondary-action" @click="emit('close')">放弃填写</button>
          <button type="button" class="primary-action" @click="discard = false">继续填写</button>
        </div>
      </template>
      <template v-else>
        <p v-if="error" role="alert">{{ error }}</p>
        <p v-else>{{ preview ? '仅供虚构家庭试用' : '预览后再确认发布' }}</p>
        <div class="actions">
          <button type="button" class="secondary-action" :disabled="busy" @click="close">{{ preview ? '返回修改' : '取消' }}</button>
          <button v-if="preview" key="confirm" type="button" class="primary-action" :disabled="busy" @click="publish">
            {{ busy ? '发布中…' : '确认发布' }}
          </button>
          <button v-else key="preview" type="submit" class="primary-action" form="notice-form">预览通知</button>
        </div>
      </template>
    </footer>
  </dialog>
</template>

<style scoped>
.editor {
  --pad: 24px; margin: auto; width: min(830px, 95vw); max-height: 94dvh; border-radius: var(--card);
  flex-direction: column; overflow-wrap: anywhere;
}
.editor[open] { display: flex; }
header, footer, .actions, header button { display: flex; gap: 10px; align-items: center; }
header, footer { justify-content: space-between; flex: none; }
header { border-bottom: 1px solid var(--line); padding: 8px calc(var(--pad) - 10px) 8px var(--pad); }
h2 { font-size: 21px; }
header button { justify-content: center; width: 44px; height: 44px; }
header svg { width: 18px; fill: currentColor; }
.body { padding: var(--pad); overflow: auto; overscroll-behavior: contain; outline: none; }
form { display: grid; grid-template-columns: 1.35fr 1fr; gap: 26px; }
fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
legend, h3 { font-size: 17px; font-weight: 600; padding: 0; color: var(--heading); }
p, small { font-size: 14px; color: var(--muted); font-weight: 400; }
label { display: block; font-size: 15px; font-weight: 500; margin-top: 14px; min-width: 0; }
input:not([type=checkbox],[type=radio]), textarea {
  display: block; width: 100%; min-width: 0; margin-top: 5px; padding: 9px 12px; min-height: 44px;
  font-weight: 400; font-size: 16px; color: var(--ink); border: 1px solid var(--chip); border-radius: 12px; background: var(--paper);
}
input[readonly] { background: var(--pearl); color: var(--muted); }
input:focus-visible, textarea:focus-visible, .kinds input:focus-visible + span { outline: 2px solid var(--focus); outline-offset: 1px; }
textarea { resize: vertical; }
.pair { display: grid; grid-template-columns: minmax(0,1fr) 90px; gap: 12px; }
.kinds { display: grid; grid-template-columns: repeat(4, 1fr); background: var(--canvas); border-radius: 12px; padding: 4px; margin-top: 16px; }
.kinds label { position: relative; margin: 0; cursor: pointer; }
.kinds input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.kinds span { display: grid; place-items: center; min-height: 40px; border-radius: 9px; font-size: 14px; }
.kinds input:checked + span { background: var(--paper); color: var(--text-blue); box-shadow: 0 1px 5px #16488222; font-weight: 600; }
.recipient-list { border-left: 1px solid var(--line); padding-left: 24px; }
.recipient-list label { display: flex; align-items: center; gap: 12px; padding: 13px; border: 1px solid var(--line); border-radius: 14px; cursor: pointer; }
.recipient-list input { flex: none; width: 18px; height: 18px; margin: 0; accent-color: var(--blue); }
.recipient-list .picked { border-color: var(--blue); background: var(--canvas); }
.recipient-list p, .audience p { margin-top: 10px; }
.guardians { display: block; margin-top: 4px; }
.audience { margin-top: 24px; border-top: 1px solid var(--line); padding-top: 20px; }
.warning { color: var(--review-text); }
footer { padding: 12px var(--pad); border-top: 1px solid var(--line); }
.actions { flex: none; }
[role=alert] { color: var(--danger); }
@container (max-width: 710px) {
  .editor { --pad: 16px; width: min(100vw, 480px); height: 100dvh; max-height: 100dvh; border-radius: 0; }
  .body { flex: 1; }
  form { grid-template-columns: minmax(0,1fr); gap: 24px; }
  .recipient-list { border: 0; padding: 0; }
  .kinds span { font-size: 13px; }
  footer { flex-direction: column; gap: 6px; padding: 8px var(--pad) max(10px, env(safe-area-inset-bottom)); }
  .actions { width: 100%; }
  .actions button { flex: 1; }
}
@container (max-width: 340px) {
  .kinds { grid-template-columns: repeat(2, 1fr); }
}
</style>
