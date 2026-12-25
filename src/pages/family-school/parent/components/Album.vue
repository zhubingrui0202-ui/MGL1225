<script setup>
import { computed, ref } from 'vue'
import { usePreview, titleOf } from '../../../../modules/family-school/parent-preview.js'

const p = usePreview()
const item = p.item
const group = ref(p.route.mode === 'group' && !!item.group.length)
const picking = ref(false)
const checked = ref([])
const downloading = ref([])
const media = computed(() => {
  const list = (group.value ? item.group : item.photos).map(src => ({ src }))
  if (group.value && item.groupClip) list.push({ src: item.groupClip, poster: item.group[1] })
  if (!group.value && item.clip) list.push({ src: item.clip, poster: item.photos[2] })
  return list
})
const position = ref(/^\d+$/.test(p.route.mode) && Number(p.route.mode) < media.value.length ? Number(p.route.mode) : -1)
const current = computed(() => media.value[position.value])
function reset() {
  checked.value = []
  downloading.value = []
  picking.value = false
  position.value = -1
}
function open(index) {
  if (!picking.value) position.value = index
  else if (checked.value.includes(index)) checked.value = checked.value.filter(i => i !== index)
  else checked.value.push(index)
}
function requestDownload(indices) {
  if (group.value || !p.photosAllowed) return
  downloading.value = indices.map(index => media.value[index])
}
function confirmDemo() {
  p.inform('已演示下载 ' + downloading.value.length + ' 项，未写入手机。')
  reset()
}
</script>

<template>
  <main class="pad">
    <h2>{{ titleOf(item) }}</h2>
    <p class="sub">{{ p.student.name }}　·　{{ item.date }}</p>
    <div class="filter">
      <button :aria-pressed="!group" @click="reset(); group=false">个人相册</button>
      <button v-if="item.group.length" :aria-pressed="group" @click="reset(); group=true">公共相册</button>
    </div>
    <p v-if="group" class="sub">本期参加家庭可查看，公共内容仅供在线观看。</p>
    <div v-else class="line">
      <span class="muted">{{ picking ? '已选 ' + checked.length + ' 项' : '共 ' + media.length + ' 项' }}</span>
      <button class="link" @click="picking ? reset() : picking = true">{{ picking ? '取消多选' : '多选' }}</button>
    </div>
    <div class="gallery">
      <button v-for="(file,index) in media" :key="file.src" :aria-label="(file.poster ? '视频' : '照片') + (index+1)"
        :aria-pressed="picking ? checked.includes(index) : undefined" @click="open(index)">
        <img :src="file.poster || file.src" alt="">
        <van-icon v-if="file.poster" class="clip" name="play-circle" />
        <van-icon v-if="picking" class="pick" :name="checked.includes(index) ? 'checked' : 'circle'" />
      </button>
    </div>
    <template v-if="!group">
      <van-button v-if="picking" :disabled="!checked.length" type="primary" round block @click="requestDownload(checked)">下载所选（{{ checked.length }}）</van-button>
      <van-button v-else plain round block type="primary" @click="requestDownload(media.map((_,i)=>i))">一键下载整个相册</van-button>
    </template>
    <div v-if="current" class="viewer" role="dialog" aria-label="查看照片和视频" @keydown.esc="position=-1">
      <div class="line">
        <button class="icon" aria-label="关闭" @click="position=-1"><van-icon name="cross" /></button>
        <span>{{ position+1 }} / {{ media.length }}</span>
        <button v-if="!group" class="icon save" @click="requestDownload([position])">下载</button>
        <span v-else>公共</span>
      </div>
      <video v-if="current.poster" :src="current.src" :poster="current.poster" playsinline controls
        :controlslist="group ? 'nodownload noremoteplayback' : undefined" @contextmenu="group && $event.preventDefault()" />
      <img v-else :src="current.src" alt="本期活动照片" @contextmenu.prevent>
      <div class="line">
        <button :disabled="!position" @click="position--">上一项</button>
        <span>{{ group ? '公共相册' : p.student.name }}</span>
        <button :disabled="position === media.length-1" @click="position++">下一项</button>
      </div>
    </div>
    <div v-if="!group && downloading.length" class="shade" @click.self="downloading=[]">
      <div class="sheet" role="dialog" aria-modal="true">
        <h2>下载 {{ downloading.length }} 项内容</h2>
        <p class="text">{{ p.student.name }} · {{ titleOf(item) }}</p>
        <div class="gallery">
          <figure v-for="file in downloading" :key="file.src">
            <img :src="file.poster || file.src" alt="">
            <van-icon v-if="file.poster" class="clip" name="play-circle" aria-label="视频" />
          </figure>
        </div>
        <p class="sub">仅演示个人相册的下载范围，预览不会把文件存到手机。</p>
        <van-button type="primary" block round @click="confirmDemo">确认下载</van-button>
        <van-button block round @click="downloading=[]">取消</van-button>
      </div>
    </div>
  </main>
</template>

<style scoped>
.gallery { display:grid; grid-template-columns:repeat(3,1fr); gap:5px; margin:10px 0 20px; }
.gallery button { position:relative; display:block; border-radius:9px; overflow:hidden; }
.gallery figure { position:relative; }
.gallery img { width:100%; aspect-ratio:1; object-fit:cover; border-radius:9px; }
.gallery i { position:absolute; font-size:22px; color:white; text-shadow:0 2px 5px #112d5080; }
.gallery .clip { left:7px; bottom:7px; }
.gallery .pick { right:7px; top:7px; }
.gallery button[aria-pressed=true] .pick { color:var(--blue); background:white; border-radius:50%; }
.viewer { position:absolute; inset:0; z-index:8; background:#0b1726; color:white; display:flex; flex-direction:column; justify-content:space-between; padding-block:max(8px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-bottom)); }
.viewer .line { padding:0 16px; }
.viewer button:disabled { opacity:.4; }
.viewer video,.viewer img { min-height:0; object-fit:contain; }
</style>
