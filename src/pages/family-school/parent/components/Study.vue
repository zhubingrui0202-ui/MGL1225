<script setup>
import { computed, onUnmounted, ref, watch } from 'vue'
import { usePreview, titleOf } from '../../../../modules/family-school/parent-preview.js'

const p = usePreview()
const { page } = p.route
const event = p.item
const key = p.child + ':' + event?.id
const current = computed(() => event && p.workFor(event))
const feedback = computed(() => event && p.feedbackFor(event))
const filter = ref(p.filters.tasks || '全部')
watch(filter, kind => { p.filters.tasks = kind })
const text = ref('')
const stars = ref(0)
const clips = ref([])
const busy = ref(false)
const sent = ref(false)
let timer
const status = e => p.workFor(e)?.reply ? '已批改' : p.workFor(e) ? '已提交' : '待提交'
const tasks = computed(() => p.history.filter(e => e.task && (filter.value === '全部' || status(e) === filter.value)))
const cannotSend = computed(() => busy.value || (!text.value.trim() && !clips.value.length))
function chooseFiles(input) {
  for (const file of input.files) {
    if (!/^(image|video)\//.test(file.type)) {
      p.inform('请重新选择图片或视频，已添加的内容已保留。')
      continue
    }
    clips.value.push({ url: URL.createObjectURL(file), video: file.type.startsWith('video/'), name: file.name })
  }
  input.value = ''
}
function removeFile(i) {
  URL.revokeObjectURL(clips.value[i].url)
  clips.value.splice(i, 1)
}
function submit() {
  if (cannotSend.value || current.value) return
  busy.value = true
  timer = setTimeout(() => {
    p.homework[key] = { text: text.value.trim(), clips: clips.value }
    busy.value = false
    sent.value = true
    p.inform('已演示提交，仅在这次预览中保留。')
  }, 750)
}
function rate() {
  if (!stars.value || feedback.value) return
  p.feedback[key] = { stars: stars.value, text: text.value.trim() }
  p.inform('谢谢你的反馈！已在本次预览中记录。')
}
onUnmounted(() => {
  clearTimeout(timer)
  if (!sent.value) clips.value.forEach(clip => URL.revokeObjectURL(clip.url))
})
</script>

<template>
  <main v-if="page === 'tasks'" class="pad">
    <button class="link" @click="p.switchChild">{{ p.student.name }}<van-icon name="arrow-down" /></button>
    <div class="filter">
      <button v-for="kind in ['全部','待提交','已提交','已批改']" :key="kind" :aria-pressed="filter === kind" @click="filter=kind">{{ kind }}</button>
    </div>
    <button v-for="e in tasks" :key="e.id" class="row" @click="p.go('homework',e.id)">
      <span class="grow"><strong>{{ e.task }}</strong><small>{{ titleOf(e) }}</small></span>
      <span class="tag">{{ status(e) }}</span><van-icon name="arrow" />
    </button>
    <p v-if="!tasks.length" class="empty">暂无相应作业。</p>
  </main>
  <main v-else class="pad">
    <h2>{{ titleOf(event) }}</h2>
    <p class="sub">{{ p.student.name }}　·　{{ event.date }}</p>

    <template v-if="page === 'feedback'">
      <section class="review">
        <h2>{{ feedback ? '已提交活动反馈' : '这次活动怎么样？' }}</h2>
        <van-rate :model-value="feedback?.stars || stars" :readonly="!!feedback" :size="36" :gutter="14"
          color="#df8a14" void-color="#91a3bc" aria-label="活动星级" @update:model-value="stars=$event" />
        <p>{{ feedback ? feedback.stars + ' 星' : stars ? stars + ' 星' : '点星星给本次活动打分' }}</p>
      </section>
      <p v-if="feedback" class="text">{{ feedback.text || '本次只提交了星级。' }}</p>
      <template v-else>
        <label class="field">意见或建议（选填）<textarea v-model="text" rows="5" placeholder="哪些地方做得好？还有什么可以改进？"></textarea></label>
        <van-button type="primary" round block :disabled="!stars" @click="rate">提交反馈</van-button>
      </template>
      <p class="sub">每个孩子每期只记录一份反馈。设计预览不会把内容发送给老师。</p>
    </template>

    <template v-else>
      <div class="line section"><h3>{{ event.task }}</h3><span class="tag">{{ status(event) }}</span></div>
      <p class="text">{{ event.instruction }}</p>
      <template v-if="current">
        <h3 class="section">我的作业</h3>
        <p class="text">{{ current.text }}</p>
        <img v-if="current.photo" :src="current.photo" alt="作业照片">
        <p v-if="!current.reply" class="note">已提交，等待老师批改。</p>
      </template>
      <template v-else>
        <label class="field">作业内容<textarea v-model="text" :disabled="busy" rows="4" placeholder="可以写下回答，也可以只添加图片或视频。"></textarea></label>
        <label class="file"><van-icon name="photograph" />添加图片或视频
          <input type="file" multiple accept="image/*,video/*" :disabled="busy" @change="chooseFiles($event.target)">
        </label>
        <p class="sub">请用示例文件试用。内容只在本机临时预览，不会上传。</p>
      </template>
      <div v-for="(file,i) in (current?.clips || clips)" :key="file.url" class="attachment">
        <video v-if="file.video" :src="file.url" controls playsinline />
        <img v-else :src="file.url" :alt="file.name">
        <div class="line"><span class="muted grow">{{ file.name }}</span><button v-if="!current" class="link" :disabled="busy" @click="removeFile(i)">移除</button></div>
      </div>
      <van-button v-if="!current" round block type="primary" :loading="busy" loading-text="模拟提交中…" :disabled="cannotSend" @click="submit">提交作业</van-button>
      <section v-if="current?.reply" class="note">
        <h3>老师的作业评语</h3><p class="text">{{ current.reply }}</p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.review { text-align:center; padding:32px 0; }
.review .van-rate { margin:22px 0 12px; }
.review p { color:var(--muted); font-size:15px; }
.file { display:flex; gap:8px; justify-content:center; align-items:center; min-height:76px; border:1px dashed #91b6db; border-radius:12px; position:relative; color:var(--blue); }
.file input { position:absolute; inset:0; width:100%; opacity:0; cursor:pointer; }
.file:focus-within { outline:2px solid var(--blue); }
img, video { width:100%; max-height:270px; border-radius:14px; object-fit:contain; }
.attachment { margin-top:16px; }
</style>
