<script setup>
import { computed, nextTick, ref } from 'vue'
import { ArrowLeft, ArrowRight, Close, Download, VideoPlay } from '@element-plus/icons-vue'
import { counts, fileUrl } from '../../../../modules/family-school/personal-albums.js'

const props = defineProps({ album: Object, name: String, canDownload: Boolean })
const viewer = ref(null)
const position = ref(-1)
const failed = ref(false)
const portrait = ref(false)
const isPhoto = file => file.mime.startsWith('image/')
const items = computed(() => props.album.media.toSorted((a, b) => Number(isPhoto(b)) - Number(isPhoto(a))))
const current = computed(() => items.value[position.value])

async function open(index) {
  if (index < 0 || index >= items.value.length) return
  failed.value = false
  position.value = index
  await nextTick()
  if (viewer.value && !viewer.value.open) viewer.value.showModal()
}
</script>

<template>
  <article class="content">
    <h2>{{ album.project }} · 第 {{ album.period }} 期</h2>
    <p class="details">{{ name }} · {{ album.role }}　{{ album.day.replaceAll('-', '.') }}</p>
    <div class="gallery" aria-label="本期个人照片和视频">
      <button v-for="(file, i) in items" :key="file.id" type="button"
        :class="{ lead: !i, portrait: !i && portrait }" :aria-label="(isPhoto(file) ? '查看照片 ' : '播放视频 ') + (i + 1)" @click="open(i)">
        <img v-if="isPhoto(file)" :src="fileUrl(album, file, '?thumb=1')" :loading="i ? 'lazy' : 'eager'" :alt="name + '的活动照片'"
          @load="!i && (portrait = $event.target.naturalHeight > $event.target.naturalWidth)">
        <template v-else>
          <video :src="fileUrl(album, file, '#t=0.1')" playsinline muted preload="metadata" aria-hidden="true" />
          <VideoPlay aria-hidden="true" />
        </template>
        <span v-if="!i">{{ counts(items) }}</span>
      </button>
    </div>
    <section>
      <h3>老师评语</h3>
      <p class="remark">{{ album.remark }}</p>
    </section>

    <dialog ref="viewer" class="viewer" aria-label="查看照片和视频" @close="position = -1"
      @keydown.left="open(position - 1)" @keydown.right="open(position + 1)">
      <div v-if="current" class="screen">
        <div class="line">
          <button type="button" @click="viewer.close()" aria-label="关闭大图" autofocus><Close /></button>
          <span>{{ position + 1 }} / {{ items.length }}</span>
          <a v-if="canDownload" :href="fileUrl(album, current, '?download=1')" download><Download />下载</a>
          <span v-else>预览</span>
        </div>
        <p v-if="failed" role="alert">暂时无法查看，请关闭后刷新相册。</p>
        <img v-else-if="isPhoto(current)" :key="current.id" :src="fileUrl(album, current)" :alt="name + '的活动照片'" @error="failed = true">
        <video v-else :key="current.id" :src="fileUrl(album, current)" playsinline controls autoplay @error="failed = true" />
        <div class="line">
          <button type="button" :disabled="!position" @click="open(position - 1)"><ArrowLeft />上一项</button>
          <span>{{ name }} · 第 {{ album.period }} 期</span>
          <button type="button" :disabled="position >= items.length - 1" @click="open(position + 1)">下一项<ArrowRight /></button>
        </div>
      </div>
    </dialog>
  </article>
</template>

<style scoped>
.content { color: #142338; font-size: 16px; overflow-wrap: anywhere; }
h2, h3 { color: inherit; font-weight: 700; line-height: 1.35; }
h2 { font-size: 23px; }
h3 { font-size: 18px; margin: 0 0 9px; }
.details { font-size: 14px; color: #475970; margin-top: 6px; }
.gallery { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin: 18px 0 23px; }
.gallery button { position: relative; aspect-ratio: 1; border-radius: 10px; overflow: hidden; display: block; background: #e8effa; }
.gallery .lead { grid-column: 1/-1; aspect-ratio: 1.58; border-radius: 16px; }
.gallery .portrait { aspect-ratio: 1.08; }
.gallery .portrait img { object-position: center 14%; }
.gallery img, .gallery video { width: 100%; height: 100%; display: block; object-fit: cover; position: absolute; inset: 0; }
.gallery svg { position: absolute; inset: 0; width: 33px; margin: auto; color: white; filter: drop-shadow(0 1px 5px #0d254899); }
.lead span { position: absolute; bottom: 12px; right: 12px; color: white; background: #0c1f37b8; border-radius: 20px; padding: 4px 10px; font-size: 12px; }
.remark { white-space: pre-wrap; line-height: 1.85; color: #2a405c; }
.content .viewer {
  border: 0; padding: 0; width: min(100%, 880px); max-width: 100%; height: 100dvh; max-height: 100dvh;
  background: #0b1726; color: white; text-align: center;
}
.viewer::backdrop { background: #0b1726; }
.screen { display: flex; flex-direction: column; justify-content: space-between; height: 100%; padding: max(8px, env(safe-area-inset-top)) 0 max(12px, env(safe-area-inset-bottom)); }
.line { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 4px 14px; font-size: 15px; }
.line button, a { display: inline-flex; gap: 4px; align-items: center; min-width: 44px; min-height: 44px; color: white; text-decoration: none; }
.line button, a, .line { flex-shrink: 0; }
svg { width: 19px; fill: currentColor; }
.screen video, .screen img { min-height: 0; width: 100%; object-fit: contain; }
</style>
