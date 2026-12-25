<script setup>
import { ref, computed, onUnmounted } from 'vue'
import { usePreview, pictures, students, experiences } from '../../../../modules/family-school/parent-preview.js'

const p = usePreview()
const target = ref(p.child)
const scope = ref('child')
const chosen = ref(p.personal[p.child])
const showConfirm = ref(false)
const trial = ref('')
const failed = ref('')
const student = computed(() => students.find(s => s.id === target.value))
const isShared = computed(() => scope.value === 'all')
const showPersonal = computed(() => p.published[target.value])
const old = computed(() => isShared.value ? p.shared : p.personal[target.value])
const library = computed(() => {
  if (isShared.value) return [pictures.store, pictures.illustration, pictures.ginkgo]
  if (showPersonal.value && target.value === 'man') return [...new Set(experiences.flatMap(item => [item.cover, ...item.photos]))]
  return []
})
const options = computed(() => {
  if (!isShared.value && !showPersonal.value) return []
  return [...new Set([...library.value, old.value, trial.value].filter(Boolean))]
})
const effective = computed(() => {
  if (isShared.value) return chosen.value || pictures.illustration
  return (showPersonal.value && chosen.value) || p.shared ||
    (showPersonal.value && target.value === 'man' && experiences[0].cover) || pictures.illustration
})
function changeScope(type) {
  clearTrial()
  scope.value = type
  chosen.value = old.value
}
function clearTrial() {
  if (trial.value && trial.value !== old.value) URL.revokeObjectURL(trial.value)
  failed.value = ''
  trial.value = ''
}
function pick(input) {
  const file = input.files[0]
  input.value = ''
  if (!file) return
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) {
    failed.value = '请选择 JPG、PNG 或 WebP 图片。'
    return
  }
  if (chosen.value === trial.value) chosen.value = old.value
  clearTrial()
  const url = URL.createObjectURL(file)
  trial.value = url
  const picture = new Image()
  picture.onload = () => { if (trial.value === url) chosen.value = url }
  picture.onerror = () => {
    if (trial.value !== url) return
    clearTrial()
    failed.value = '这张图片打不开，请重新选择。'
  }
  picture.src = url
}
onUnmounted(clearTrial)
function save() {
  if (old.value.startsWith('blob:') && old.value !== chosen.value) URL.revokeObjectURL(old.value)
  if (isShared.value) p.shared = chosen.value
  else p.personal[target.value] = chosen.value
  if (trial.value === chosen.value) trial.value = ''
  p.child = target.value
  showConfirm.value = false
  p.inform('已更新设计预览，可切回家长端查看。')
}
</script>

<template>
  <main class="editor pad">
    <header class="line">
      <span><small>管理员 · 设计预览</small><h1>家长首页选图</h1></span>
      <button class="link" @click="p.go('home')">回家长端<van-icon name="arrow" /></button>
    </header>
    <div class="layout">
      <section>
        <div class="filter">
          <button :aria-pressed="!isShared" @click="changeScope('child')">孩子专属</button>
          <button :aria-pressed="isShared" @click="changeScope('all')">全店统一</button>
        </div>
        <label v-if="!isShared" class="field">选择孩子
          <select v-model="target" @change="changeScope('child')"><option v-for="s in students" :value="s.id" :key="s.id">{{ s.name }}</option></select>
        </label>
        <p class="sub" v-if="isShared">请选可公开展示的宣传图，避免使用孩子的个人照片。有专属图的孩子优先看到自己的照片。</p>
        <p class="sub" v-else>可从{{ student.name }}已交付的照片中选择。未指定专属图时，优先显示全店统一图。</p>
        <div class="choices">
          <button v-for="(image,i) in options" :key="image" :aria-pressed="chosen===image" :aria-label="'选择图片 '+(i+1)" @click="chosen=image">
            <img :src="image" alt=""><van-icon v-if="chosen===image" name="checked" />
          </button>
        </div>
        <p v-if="!options.length" class="note">{{ showPersonal ? '还没有已交付的个人照片。' : '已撤回照片授权，无法选择个人照片。' }}</p>
        <label v-if="isShared || showPersonal" class="upload">
          <van-icon name="photograph" /> 试选本机图片
          <input type="file" accept="image/jpeg,image/png,image/webp" @change="pick($event.target)">
        </label>
        <p v-if="failed" role="alert" class="note warm">{{ failed }}</p>
        <p class="muted">本机图片仅在本页预览，不上传，刷新后清除。</p>
        <button class="link" :disabled="!chosen" @click="chosen=''">{{ chosen ? '取消指定，使用默认封面' : '已使用默认封面' }}</button>
        <p class="muted">没有设置专属图和全店图时，显示孩子最近已交付的照片。没有可用照片时显示书店插画。</p>
        <van-button type="primary" round block :disabled="old === chosen" @click="showConfirm=true">保存到预览</van-button>
      </section>
      <section class="example">
        <h3>{{ isShared ? '全店统一图预览' : student.name + '的首页封面' }}</h3>
        <img :src="effective" alt="家长端封面预览">
        <p class="sub">仅使用虚构资料。正式上传和发布尚未接入。</p>
      </section>
    </div>
    <div v-if="showConfirm" class="shade" @click.self="showConfirm=false">
      <div class="sheet" role="dialog" aria-modal="true">
        <h2>{{ isShared ? '更新全店统一图？' : '更新' + student.name + '的专属图？' }}</h2>
        <p class="text">{{ isShared ? '没有专属图的家庭会看到变化。' : '只影响这个孩子的首页，其他家庭的照片保持不变。' }}</p>
        <van-button round block type="primary" @click="save">确认保存</van-button>
        <van-button round block @click="showConfirm=false">返回修改</van-button>
      </div>
    </div>
  </main>
</template>

<style scoped>
header { padding-block:23px; border-bottom:1px solid var(--line); }
small { color:var(--muted); }
.layout { padding-top:14px; }
.choices { display:grid; grid-template-columns:repeat(3,1fr); gap:10px; }
.choices button { position:relative; display:block; border-radius:12px; }
.choices button[aria-pressed=true] { outline:3px solid var(--blue); outline-offset:1px; }
.choices img { object-fit:cover; aspect-ratio:4/5; width:100%; border-radius:12px; }
.choices i { position:absolute; right:6px; top:6px; font-size:22px; background:white; color:var(--blue); border-radius:50%; }
.upload { position:relative; display:flex; align-items:center; justify-content:center; gap:8px; border:1px dashed #88a9d4; border-radius:12px; color:var(--blue); margin:14px 0 6px; min-height:48px; }
.upload input { position:absolute; inset:0; width:100%; opacity:0; cursor:pointer; }
.upload:focus-within { outline:2px solid var(--blue); }
.example { padding-block:18px; }
.example img { margin-top:14px; width:100%; aspect-ratio:390/507; object-fit:cover; object-position:center 38%; border-radius:14px; }
.link:disabled { color:var(--muted); }
@container (min-width:620px) {
  .editor { padding:12px 38px; }
  .layout { display:grid; grid-template-columns:1fr 37%; gap:42px; }
  .choices img { aspect-ratio:1.4; }
  .sheet { align-self:center; border-radius:20px; max-width:420px; padding:26px; }
  .shade { justify-content:center; }
}
</style>
