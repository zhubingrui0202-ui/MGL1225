<script setup>
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { Close, Plus } from '@element-plus/icons-vue'

const props = defineProps({
  isDemo: Boolean, options: Object, original: Object, target: Object,
  isChecking: Boolean, checkError: String,
})
const emit = defineEmits(['close', 'saved', 'reload', 'retry'])
const isEditing = Boolean(props.original)
const title = isEditing ? '编辑家庭' : '新增家庭'
const isMobile = document.documentElement.dataset.area === 'mobile'
const SaveButton = defineAsyncComponent(() => isMobile
  ? import('vant/es/button/index.mjs')
  : import('element-plus/es/components/button/index.mjs'))

const guardian = () => ({ name: '', phone: '', relationship: '', wechat: '' })
const child = () => ({ name: '', nickname: '', age: '', gender: '', membership: '散客' })
// 与详情分开保存输入。原联系方式只用遮挡文字提示，不能把星号写回原档案。
const family = reactive(isEditing ? {
  guardians: props.original.guardians.map(({ id, name, relationship }) =>
    ({ id, name, relationship, phone: '', wechat: '' })),
  children: props.original.children.map(({ id, name, nickname, age, gender, membership }) =>
    ({ id, name, nickname, age: age == null ? '' : String(age), gender, membership })),
  campus: props.original.campus, source: props.original.source, owner: props.original.owner,
  notes: props.original.notes,
} : {
  guardians: [guardian()], children: [child()],
  campus: '', source: '', owner: '', notes: '',
})
const initial = JSON.stringify(family)
const hasChanges = computed(() => JSON.stringify(family) !== initial)
const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
const dialog = ref(null)
const isSaving = ref(false)
const message = ref('')
const invalidField = ref('')
const action = ref('')
const pendingRemoval = ref(null)
const isUnconfirmed = ref(false)
let submittedBody

function clearMessage() {
  action.value = ''
  message.value = ''
  invalidField.value = ''
  pendingRemoval.value = null
}

function askClose() {
  if (isSaving.value) return
  if (!hasChanges.value) return emit('close')
  action.value = 'discard'
  if (isEditing) {
    message.value = isUnconfirmed.value
      ? '还没收到保存结果，关闭后请核对最新的家庭资料。'
      : '修改还没保存。放弃后，原档案保持不变。'
    return
  }
  message.value = isUnconfirmed.value
    ? '保存结果还不确定。关闭后请先在列表里搜索这户，避免重复登记。'
    : '这户还没保存，放弃后会清空已填的资料。'
}

function warnBeforeLeaving(event) {
  if (!hasChanges.value) return
  event.preventDefault()
  event.returnValue = true
}

async function focusField(id) {
  await nextTick()
  const field = document.getElementById(id)
  field?.focus({ preventScroll: true })
  field?.scrollIntoView({ block: 'center' })
}

function addPerson(group) {
  clearMessage()
  const isGuardian = group === 'guardians'
  const index = family[group].push(isGuardian ? guardian() : child()) - 1
  focusField((isGuardian ? 'guardian-' : 'child-') + index + '-name')
}

function askRemove(group, index) {
  clearMessage()
  const isGuardian = group === 'guardians'
  const people = family[group]
  if (people[index].id) return
  if (JSON.stringify(people[index]) === JSON.stringify(isGuardian ? guardian() : child())) {
    people.splice(index, 1)
    return
  }
  pendingRemoval.value = { group, index }
  action.value = 'remove'
  message.value = '移除第 ' + (index + 1) + (isGuardian ? ' 位家长' : ' 个孩子') + '的资料吗？'
}

function removePerson() {
  const { group, index } = pendingRemoval.value
  family[group].splice(index, 1)
  clearMessage()
}

function payload(confirmReview) {
  const data = { ...family, requestId, confirmReview }
  if (!isEditing) return data
  return {
    ...data, ...props.target, revision: props.original.revision,
    guardians: family.guardians.map(person => ({
      ...person, phone: person.phone.trim() || undefined, wechat: person.wechat.trim() || undefined,
    })),
  }
}

async function save(confirmReview = false) {
  if (isSaving.value || props.isChecking || (isEditing && !hasChanges.value) || (action.value && !confirmReview)) return
  isSaving.value = true
  clearMessage()
  // 丢失响应时重发同一份表单，避免把改动误当作已保存的内容。
  if (!isUnconfirmed.value) submittedBody = JSON.stringify(payload(confirmReview))
  try {
    const response = await fetch(isEditing ? '/api/customers/update' : '/api/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: submittedBody,
      signal: AbortSignal.timeout(20000),
    })
    if (response.status === 401) {
      message.value = '登录已过期，请在新标签页重新登录后，回到这里再保存。'
      return
    }
    if (isEditing && [403, 404].includes(response.status)) return emit('reload')
    if (response.status === 413) {
      message.value = '这户的资料太多，请精简后再保存。'
      return
    }
    const data = await response.json()
    if (response.ok) return emit('saved', data)
    isUnconfirmed.value = false
    if (response.status === 409) action.value = data.code === 'stale' ? 'stale' : 'review'
    message.value = data.message || '暂时无法保存，请稍后重试。'
    invalidField.value = data.field || ''
  } catch {
    isUnconfirmed.value = true
    message.value = isEditing
      ? '还没收到保存结果。请检查网络后重试，不会重复添加成员。'
      : '还没收到保存结果。请检查网络后重试，重复提交只会保存一户。'
  } finally {
    isSaving.value = false
    if (invalidField.value) focusField(invalidField.value)
  }
}

onMounted(() => {
  dialog.value.showModal()
  window.addEventListener('beforeunload', warnBeforeLeaving)
})
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', warnBeforeLeaving)
  dialog.value.close()
})
</script>

<template>
  <dialog ref="dialog" aria-labelledby="family-form-title" @cancel.prevent="askClose" @click.self="askClose">
    <form novalidate autocomplete="off" @submit.prevent="save()" @input="clearMessage">
      <header>
        <h2 id="family-form-title">{{ title }}</h2>
        <span class="hint"><b aria-hidden="true">*</b> 为必填项</span>
        <button :aria-label="'关闭' + title" type="button" :disabled="isSaving" @click="askClose"><Close /></button>
      </header>
      <div class="body">
        <p v-if="isChecking" class="tip" role="status">
          {{ checkError || '正在确认查看权限…' }}
          <button v-if="checkError" type="button" @click="emit('retry')">重新加载</button>
        </p>
        <p v-else-if="isDemo" class="tip">{{ isEditing ? '正在编辑示例家庭，重启服务后会恢复原样。' : '保存第一户后，客户列表将只显示你登记的家庭，示例会自动隐藏。' }}</p>
        <fieldset v-show="!isChecking" :disabled="isSaving || isUnconfirmed || isChecking">
          <section>
            <div class="section-title">
              <h3>家长信息</h3>
              <button type="button" class="add" @click="addPerson('guardians')"><Plus />添加家长</button>
            </div>
            <p v-if="isEditing" class="privacy hint">手机号和微信号留空保留原值，填写新内容才会替换。</p>
            <div v-for="(person, i) in family.guardians" :key="i" class="person">
              <div v-if="i" class="extra">
                <span>{{ isEditing && !person.id ? '补登记' : '' }}家长 {{ i + 1 }}</span>
                <button v-if="!person.id" type="button" :aria-label="'移除家长 ' + (i + 1)" @click="askRemove('guardians', i)">移除</button>
              </div>
              <div class="fields parents">
                <label>家长姓名<b aria-hidden="true">*</b>
                  <input v-model="person.name" :id="'guardian-' + i + '-name'" :autofocus="!isMobile && !i"
                    required maxlength="40" placeholder="请输入姓名" :aria-invalid="invalidField === 'guardian-' + i + '-name'">
                </label>
                <label>手机号<b v-if="!i && !original?.guardians[i]?.phone" aria-hidden="true">*</b>
                  <input v-model="person.phone" :id="'guardian-' + i + '-phone'" type="tel" inputmode="tel"
                    :required="!i && !original?.guardians[i]?.phone" maxlength="24" :placeholder="original?.guardians[i]?.phone || '11 位手机号'"
                    :aria-invalid="invalidField === 'guardian-' + i + '-phone'">
                </label>
                <label>与孩子关系
                  <input v-model="person.relationship" :id="'guardian-' + i + '-relationship'" maxlength="20"
                    list="relationships" placeholder="如妈妈">
                </label>
                <label>微信号
                  <input v-model="person.wechat" :id="'guardian-' + i + '-wechat'" maxlength="60" :placeholder="original?.guardians[i]?.wechat || '选填'">
                </label>
              </div>
            </div>
            <datalist id="relationships">
              <option v-for="name in ['妈妈','爸爸','爷爷','奶奶','外公','外婆']" :key="name" :value="name" />
            </datalist>
          </section>
          <section>
            <div class="section-title">
              <h3>孩子信息</h3>
              <button type="button" class="add" @click="addPerson('children')"><Plus />添加孩子</button>
            </div>
            <div v-for="(person, i) in family.children" :key="i" class="person">
              <div v-if="i" class="extra">
                <span>{{ isEditing && !person.id ? '补登记' : '' }}孩子 {{ i + 1 }}</span>
                <button v-if="!person.id" type="button" :aria-label="'移除孩子 ' + (i + 1)" @click="askRemove('children', i)">移除</button>
              </div>
              <div class="fields children">
                <label>孩子姓名<b aria-hidden="true">*</b>
                  <input v-model="person.name" :id="'child-' + i + '-name'" required maxlength="40"
                    placeholder="请输入姓名" :aria-invalid="invalidField === 'child-' + i + '-name'">
                </label>
                <label>小名
                  <input v-model="person.nickname" :id="'child-' + i + '-nickname'" maxlength="40" placeholder="选填">
                </label>
                <label>年龄（岁）
                  <input v-model="person.age" :id="'child-' + i + '-age'" inputmode="numeric" maxlength="3"
                    placeholder="周岁" :aria-invalid="invalidField === 'child-' + i + '-age'">
                </label>
                <label>性别
                  <select v-model="person.gender" :id="'child-' + i + '-gender'">
                    <option value="">未填</option><option>男</option><option>女</option>
                  </select>
                </label>
                <label>会员身份
                  <input v-if="isEditing" :value="person.membership" :data-membership="person.membership" readonly>
                  <select v-else v-model="person.membership" :id="'child-' + i + '-membership'">
                    <option>散客</option><option>蓝会员</option><option>共创人</option><option>SVIP</option>
                  </select>
                </label>
              </div>
            </div>
            <p class="hint"><template v-if="isEditing">新孩子按散客登记，会员变更请到会员中心办理。</template>登记资料不会自动开通家长的查看权限。</p>
          </section>
          <section>
            <div class="section-title">
              <h3>家庭信息</h3><span class="hint">选填</span>
            </div>
            <div class="fields household">
              <label v-for="(title, key) in { campus: '归属校区', source: '客户来源', owner: '负责人' }" :key="key">
                {{ title }}
                <input :id="key" v-model="family[key]" maxlength="60" :list="key + '-choices'" :placeholder="'填写' + title">
                <datalist :id="key + '-choices'"><option v-for="item in options[key]" :key="item" :value="item" /></datalist>
              </label>
              <label class="notes">内部备注
                <textarea v-model="family.notes" id="notes" rows="2" maxlength="500" placeholder="仅供工作人员查看" />
              </label>
            </div>
          </section>
        </fieldset>
      </div>
      <footer>
        <p v-if="message" role="alert" :class="{ warning: action }">{{ message }}</p>
        <div class="buttons" :class="{ review: action === 'review' || action === 'stale' }">
          <template v-if="action === 'stale'">
            <button type="button" class="secondary-action" @click="clearMessage">返回核对</button>
            <button type="button" class="primary-action" @click="emit('reload')">放弃修改，查看最新资料</button>
          </template>
          <template v-else-if="action === 'review'">
            <button type="button" class="secondary-action" :disabled="isChecking" @click="save(true)">{{ isEditing ? '保存并标为待核对' : '另建并标为待核对' }}</button>
            <button type="button" class="primary-action" @click="clearMessage">返回修改</button>
          </template>
          <template v-else-if="action">
            <button type="button" class="secondary-action" @click="clearMessage">{{ isUnconfirmed ? '返回' : '继续填写' }}</button>
            <button v-if="action === 'remove'" type="button" class="danger" @click="removePerson">确认移除</button>
            <button v-else type="button" class="danger" @click="isUnconfirmed && isEditing ? emit('reload') : emit('close')">{{ isUnconfirmed ? '关闭表单' : isEditing ? '放弃修改' : '放弃填写' }}</button>
          </template>
          <template v-else>
            <button type="button" class="secondary-action" :disabled="isSaving" @click="askClose">取消</button>
            <SaveButton class="primary-action" native-type="submit" type="primary" :disabled="isSaving || isChecking || (isEditing && !hasChanges)" :loading="isSaving">
              {{ isSaving ? '正在保存…' : isUnconfirmed ? '重试保存' : isEditing ? '保存修改' : '保存家庭' }}
            </SaveButton>
          </template>
        </div>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
dialog { --gutter: 32px; width: min(840px, 94vw); margin: auto; border-radius: var(--card); }
form { display: flex; flex-direction: column; max-height: min(94dvh, 980px); }
header, footer { padding: 12px var(--gutter); flex: none; }
header, .section-title, .extra, .buttons, button { display: flex; align-items: center; gap: 12px; }
header { border-bottom: 1px solid var(--line); }
fieldset { margin: 0; padding: 0; min-width: 0; border: 0; }
.hint { font-size: 14px; line-height: 1.47; color: var(--muted); letter-spacing: -.224px; }
b { margin-left: 3px; font-weight: 600; color: var(--danger); }
button {
  color: var(--blue); justify-content: center; gap: 5px;
  min-height: 44px; min-width: 44px; border-radius: var(--control);
}
svg { width: 17px; height: 17px; fill: currentColor; }
header button { margin-left: auto; background: var(--tint-blue); color: var(--text-blue); border-radius: 50%; }
header svg { width: 20px; height: 20px; }
.body { padding: 0 var(--gutter); overflow: auto; overscroll-behavior: contain; }
.tip { font-size: 14px; line-height: 1.47; letter-spacing: -.224px; margin-top: 20px; color: var(--muted); }
section { padding: 16px 0 24px; }
section + section { border-top: 1px solid var(--line); }
.section-title { margin-bottom: 12px; }
.add { margin-left: auto; font-size: 17px; }
.add:hover { text-decoration: underline; text-underline-offset: 3px; }
.extra { justify-content: space-between; font-size: 14px; margin: 17px 0 6px; border-top: 1px solid var(--divider); padding-top: 8px; }
.extra span { font-weight: 600; }
.fields { display: grid; gap: 16px; }
.parents { grid-template-columns: 1fr 1.25fr .88fr 1fr; }
.children { grid-template-columns: 1.4fr 1.15fr .8fr .85fr 1fr; }
.household { grid-template-columns: repeat(3, 1fr); }
.notes { grid-column: 1 / -1; }
section p.hint { margin-top: 12px; }
section p.privacy { margin: 0 0 12px; }
input[readonly] { border-color: transparent; }
label { min-width: 0; line-height: 1.47; color: var(--body-subtle); font-size: 14px; letter-spacing: -.224px; }
input, select, textarea {
  display: block; width: 100%; min-width: 0; height: 46px; padding: 0 12px; margin: 6px 0 0;
  border: 1px solid var(--chip); border-radius: var(--control); background: var(--paper);
  font: 400 17px/1.47 var(--text-font); letter-spacing: -.374px; color: var(--ink);
}
::placeholder { color: var(--muted); opacity: 1; }
select { padding-inline: 8px; }
textarea { padding-block: 10px; height: auto; min-height: 72px; resize: vertical; }
input:focus, select:focus, textarea:focus { outline: 2px solid var(--focus); outline-offset: -2px; }
input[aria-invalid="true"] { border: 2px solid var(--danger); outline-offset: 1px; }
footer { border-top: 1px solid var(--line); }
footer p { margin-bottom: 12px; font-weight: 600; color: var(--danger); }
footer p.warning { color: var(--review-text); }
.buttons { justify-content: flex-end; }
.buttons button { min-width: 100px; }
.buttons .danger { padding: 10px 22px; background: var(--danger); color: var(--paper); border-radius: var(--pill); }
.buttons.review { justify-content: space-between; }
@container (min-width: 781px) {
  @media (max-height: 925px) {
    header, footer { padding-block: 8px; }
    section { padding-block: 8px 16px; }
    .section-title { margin-bottom: 8px; }
    .fields { row-gap: 12px; }
  }
  @media (max-height: 834px) {
    section { padding-block: 4px 12px; }
    .section-title { margin-bottom: 4px; }
    input, select, textarea { margin-top: 4px; }
    input, select { height: 44px; }
    section p.hint { margin-top: 8px; }
  }
}
@container (max-width: 780px) {
  dialog { --gutter: 20px; width: min(100vw, 540px); }
  form { height: 100dvh; max-height: 100dvh; }
  header { padding-block: max(8px, env(safe-area-inset-top)) 8px; gap: 8px; }
  h2 { font-size: 21px; }
  .body { flex: 1; }
  section { padding: 12px 0 20px; }
  .tip { margin-top: 16px; }
  .fields { gap: 12px; }
  .parents { grid-template-columns: 42fr 58fr; }
  .children { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .children label { grid-column: span 2; }
  .children label:nth-child(-n+2) { grid-column: span 3; }
  .household { grid-template-columns: 1fr 1fr; }
  .household label:nth-child(3) { grid-column: 1 / -1; }
  input, select, textarea { padding-inline: 9px; }
  textarea { min-height: 84px; }
  footer { padding-block: 10px max(10px, env(safe-area-inset-bottom)); }
  #app .buttons button:first-child { min-width: 32%; }
  .buttons button:last-child { flex: 1; }
  .buttons.review { flex-direction: column; align-items: stretch; gap: 8px; }
  .buttons.review button { flex: none; }
}
@media (max-width: 540px) {
  dialog { border-radius: 0; }
}
@container (max-width: 370px) {
  dialog { --gutter: 14px; }
  input, select { padding-inline: 6px; }
  .fields { column-gap: 8px; }
  .parents { grid-template-columns: 40fr 60fr; }
  .children select { font-size: 16px; }
  .buttons .danger { padding: 10px 12px; }
}
</style>
