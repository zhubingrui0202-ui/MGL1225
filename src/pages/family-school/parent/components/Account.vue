<script setup>
import { ref, computed } from 'vue'
import { usePreview, students, ledger, pictures } from '../../../../modules/family-school/parent-preview.js'
import logo from '../../../../assets/logo.png'

const p = usePreview()
const { page, mode } = p.route
const status = ref(mode || '全部')
const field = ref('孩子资料')
const message = ref('')
const confirm = ref('')
const records = computed(() => p.isMan ? ledger.filter(row => status.value === '全部' || row.type === status.value) : [])
const options = [
  ['member','credit-pay','我的会员'],['notices','bell','项目通知'],['galleries','photo-o','我的相册'],
  ['tasks','records-o','学生作业'],['family','friends-o','家庭资料'],['rights','shield-o','授权管理'],
]
function apply() {
  if (!message.value.trim()) return
  p.corrections[p.child] = { field: field.value, text: message.value.trim() }
  p.back()
}
function toggle() {
  p.published[p.child] = !p.photosAllowed
  confirm.value = ''
  p.inform(p.photosAllowed ? '已恢复本次预览的查看权限。' : '已隐藏这个孩子的照片和视频。')
}
</script>

<template>
  <main v-if="page === 'mine'" class="pad">
    <div class="line title-row"><h1>我的</h1><button class="link" @click="p.switchChild">切换孩子<van-icon name="arrow-down" /></button></div>
    <button class="identity" @click="p.go('family')">
      <img v-if="p.student.avatar && p.photosAllowed" class="avatar" :src="p.student.avatar" alt=""><van-icon v-else name="user-circle-o" size="52" />
      <span class="grow"><strong>{{ p.student.name }}</strong><small>顾女士 · 已核实家长</small></span>
      <van-icon name="arrow" />
    </button>
    <button v-for="[key,icon,label] in options" :key="key" class="row" @click="p.go(key)">
      <van-icon :name="icon" /><span class="grow">{{ label }}</span>
      <span v-if="key === 'member'" class="muted">{{ p.student.member }} · 剩余 {{ p.remaining }} 次</span>
      <span v-if="key === 'tasks' && p.waitingWork.length" class="tag">{{ p.waitingWork.length }} 项待交</span>
      <van-icon name="arrow" />
    </button>
    <button class="row" @click="p.go('covers')"><van-icon name="exchange" /><span>切换到工作端<small>此虚构账号兼任管理员</small></span><van-icon name="arrow" /></button>
    <van-button round block @click="confirm='exit'">退出登录</van-button>
    <p class="sub">当前为界面预览。仅使用虚构家庭，不会影响正式账号。</p>
  </main>
  <main v-else-if="page === 'member'" class="pad">
    <button class="link" @click="p.switchChild">{{ p.student.name }}<van-icon name="arrow-down" /></button>
    <section class="member">
      <div class="line"><h2>{{ p.student.member }}</h2><span>{{ p.student.expires }} 到期</span></div>
      <p>社会实践年卡 · 剩余 <b>{{ p.remaining }}</b> 次</p>
      <div class="line"><span>付费剩 {{ p.isMan ? 4 : 2 }} 次</span><span>赠送剩 {{ p.isMan ? 2 : 0 }} 次</span></div>
    </section>
    <p v-if="!p.isMan" class="note warm">距离会员到期还有 6 天。如需续费，请联系工作人员。</p>
    <dl class="info-list">
      <div><dt>套餐总次数</dt><dd>{{ p.isMan ? '10 次，已用 4 次' : '2 次，已用 0 次' }}</dd></div>
      <div><dt>给其他会员使用</dt><dd>已用 {{ p.isMan ? 1 : 0 }} 次，还可用 {{ p.isMan ? 2 : 0 }} 次</dd></div>
    </dl>
    <p class="sub">代用由原小程序办理。给其他会员使用次数后，不会获得对方的活动照片和视频。</p>
    <h2 class="section">次数明细</h2>
    <div class="filter"><button v-for="type in ['全部','消费','退回','代用']" :key="type" :aria-pressed="type === status" @click="status=type">{{ type }}</button></div>
    <div v-for="row in records" :key="row.date" class="row">
      <span class="grow">{{ row.name }}<small>{{ row.date }} · {{ row.note }}</small></span>
      <span class="count"><b>{{ row.change > 0 ? '+' : '' }}{{ row.change }} 次</b><small>余 {{ row.left }} 次</small></span>
    </div>
    <p v-if="!records.length" class="empty">暂无相应的次数记录。</p>
  </main>
  <main v-else-if="page === 'family'" class="pad">
    <h2>顾女士</h2>
    <p class="sub">家长账号 · 已核实</p>
    <h3 class="section">可以查看的孩子</h3>
    <button v-for="student in students" :key="student.id" class="row" @click="p.switchChild">
      <van-icon name="user-circle-o" />
      <span class="grow">{{ student.name }}<small>{{ student.gender }} · {{ student.age }} 岁</small></span>
      <span class="tag">{{ p.child === student.id ? '当前孩子' : '切换' }}</span>
    </button>
    <p class="note">当前查看{{ p.student.name }}的活动、会员资料、作业和已发布的成长记录。</p>
    <p v-if="p.corrections[p.child]" class="note warm">{{ p.corrections[p.child].field }}的更正申请已在预览中登记，原资料未变化。</p>
    <button class="row" @click="p.go('edit')">申请更正<van-icon name="arrow" /></button>
    <button class="row" @click="p.go('rights')">管理授权<van-icon name="arrow" /></button>
  </main>
  <main v-else-if="page === 'edit'" class="pad">
    <h2>{{ p.student.name }}的家庭资料</h2>
    <p class="sub">工作人员核对后才能更改。请用虚构资料试填。</p>
    <label class="field">需要核对的资料<select v-model="field"><option>孩子资料</option><option>家长资料</option><option>监护关系</option></select></label>
    <label class="field">更正说明<textarea v-model="message" rows="5" placeholder="请写清楚哪一项需要更正"></textarea></label>
    <van-button round block type="primary" :disabled="!message.trim()" @click="apply">提交更正申请</van-button>
  </main>
  <main v-else-if="page === 'rights'" class="pad">
    <button class="link" @click="p.switchChild">{{ p.student.name }}<van-icon name="arrow-down" /></button>
    <h3 class="section">监护关系</h3>
    <p class="text">已核实为{{ p.student.name }}的家长。更正关系需由工作人员重新核实。</p>
    <button class="link" @click="p.go('edit')">申请更正<van-icon name="arrow" /></button>
    <h3 class="section">照片和视频授权</h3>
    <p class="text">用于展示孩子的实践照片、活动视频和成长记录。撤回后将停止相应展示和下载，已保存的文件无法收回。</p>
    <div class="line"><strong>{{ p.photosAllowed ? '已授权' : '已撤回' }}</strong>
      <button class="link" @click="confirm='rights'">{{ p.photosAllowed ? '撤回授权' : '恢复授权' }}</button>
    </div>
    <p class="note">仅在本次预览中体验授权变化，不影响其他孩子。</p>
  </main>
  <main v-else-if="page === 'login'" class="login" :style="{ backgroundImage: 'url(' + pictures.illustration + ')' }">
    <div>
      <img :src="logo" alt="迷宫蓝共创书店">
      <h1>欢迎回来</h1>
      <p class="sub">虚构家长 · 设计预览</p>
      <van-button block round type="primary" @click="p.go('home')">重新体验</van-button>
    </div>
  </main>
  <div v-if="confirm" class="shade" @click.self="confirm=''">
    <div class="sheet" role="dialog" aria-modal="true">
      <h2>{{ confirm === 'exit' ? '退出家长端预览？' : (p.photosAllowed ? '撤回' : '恢复') + p.student.name + '的影像授权？' }}</h2>
      <p class="sub">该操作只影响当前设计预览。</p>
      <van-button type="primary" round block @click="confirm === 'exit' ? p.go('login') : toggle()">确认</van-button>
      <van-button round block @click="confirm=''">取消</van-button>
    </div>
  </div>
</template>

<style scoped>
.identity, .member { width:100%; text-align:left; padding:20px; background:#eef5ff; border-radius:20px; color:#143f7a; }
.identity { display:flex; gap:14px; margin-bottom:12px; }
.identity .avatar { width:58px; height:58px; }
.identity strong { display:block; font-size:22px; }
.identity small { color:var(--muted); }
.member p { margin:12px 0; }
.member b { font-size:32px; }
.member span { font-size:14px; }
.count { color:var(--blue); text-align:right; }
.login { height:100cqh; background-size:cover; display:grid; place-items:center; }
.login div { width:85%; padding:30px; border-radius:24px; text-align:center; backdrop-filter:blur(16px); background:#fffcf3d9; }
.login img { width:170px; margin:auto auto 24px; }
.login h1 { font-family:'Songti SC',SimSun,serif; }
</style>
