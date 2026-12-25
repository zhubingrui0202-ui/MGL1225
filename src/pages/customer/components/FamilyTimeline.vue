<script setup>
import { computed, ref } from 'vue'
import { ArrowDown, ArrowUp, Check, Delete, EditPen, FolderAdd, RefreshLeft } from '@element-plus/icons-vue'

const props = defineProps({ events: { type: Array, required: true } })
const kinds = {
  created: { title: '家庭建档', icon: FolderAdd },
  edited: { title: '更新资料', icon: EditPen },
  reviewed: { title: '完成核对', icon: Check },
  deleted: { title: '移入已删除家庭', icon: Delete },
  restored: { title: '恢复家庭', icon: RefreshLeft },
}
const pageSize = 5
const limit = ref(pageSize)
const heading = ref(null)
const days = computed(() => {
  const groups = []
  for (const event of props.events.slice(0, limit.value)) {
    const date = event.time?.slice(0, 10) || '时间未记录'
    if (groups.at(-1)?.date !== date) groups.push({ date, entries: [] })
    groups.at(-1).entries.push(event)
  }
  return groups
})

function jumpToStart() {
  heading.value.focus({ preventScroll: true })
  heading.value.scrollIntoView({ block: 'start' })
}

defineExpose({ jumpToStart })
</script>

<template>
  <section aria-labelledby="history-title">
    <div class="heading">
      <h3 id="history-title" ref="heading" tabindex="-1">客户时间轴</h3>
      <span v-if="events.length" class="count">共 {{ events.length }} 条</span>
    </div>
    <p v-if="!events.length" class="empty">暂无建档记录</p>
    <div v-for="day in days" :key="day.date" class="day">
      <h4>{{ day.date }}</h4>
      <ol>
        <li v-for="(event, i) in day.entries" :key="i" :class="event.kind">
          <span class="marker" aria-hidden="true"><component :is="kinds[event.kind].icon" /></span>
          <div class="entry">
            <div class="title">
              <strong>{{ kinds[event.kind].title }}</strong>
              <time v-if="event.time" :datetime="event.time.replace(' ', 'T')">{{ event.time.slice(11) }}</time>
            </div>
            <p v-if="event.summary" class="summary">{{ event.summary }}</p>
            <p v-if="event.note" class="note"><strong>核对备注</strong>{{ event.note }}</p>
            <p v-if="event.username" class="actor">{{ event.kind === 'created' ? '登记人' : '经办人' }} {{ event.username }}</p>
          </div>
        </li>
      </ol>
    </div>
    <div v-if="events.length > pageSize" class="actions">
      <button v-if="limit < events.length" type="button" @click="limit += pageSize">
        查看更早的记录（{{ events.length - limit }}）<ArrowDown aria-hidden="true" />
      </button>
      <button v-if="limit > pageSize" type="button" @click="limit = pageSize; jumpToStart()">
        收起<ArrowUp aria-hidden="true" />
      </button>
    </div>
  </section>
</template>

<style scoped>
.heading, .title, .actions, button, h4 { display: flex; align-items: center; gap: 10px; }
.heading, .title { justify-content: space-between; }
h3 { scroll-margin-top: 20px; border-radius: var(--label); }
h3:focus-visible { outline: 2px solid var(--focus); outline-offset: 4px; }
.empty, .count, .actor, time { color: var(--muted); font-size: 14px; letter-spacing: -.2px; }
.empty { margin-top: 12px; }
.day { margin-top: 18px; }
h4 { font-size: 14px; font-variant-numeric: tabular-nums; color: var(--body-subtle); }
h4::after { content: ''; flex: 1; height: 1px; background: var(--divider); }
ol { list-style: none; padding: 0; margin: 12px 0 0; }
li { position: relative; display: flex; gap: 12px; }
li:not(:last-child) { padding-bottom: 18px; }
li:not(:last-child)::before {
  content: ''; position: absolute; inset: 32px auto 0 15px; width: 2px; background: var(--divider);
}
.marker {
  flex: none; display: grid; place-items: center; width: 32px; height: 32px;
  border-radius: 50%; color: var(--text-blue); background: var(--sky);
}
.reviewed .marker, .restored .marker { color: var(--text-mint); background: #e4f6f2; }
.deleted .marker { color: var(--review-text); background: var(--tint-gold); }
svg { display: block; width: 17px; height: 17px; fill: currentColor; }
.entry { flex: 1; min-width: 0; padding-top: 4px; }
time { font-variant-numeric: tabular-nums; flex: none; }
.summary { font-size: 15px; color: var(--body-subtle); margin-top: 3px; }
.note {
  font-size: 15px; margin-top: 8px; padding: 10px 12px; background: var(--pearl);
  border-radius: var(--control); white-space: pre-wrap;
}
.note strong { margin-right: 10px; color: var(--heading); font-size: 14px; }
.actor { margin-top: 4px; }
.actions { margin: 10px 0 -8px 44px; flex-wrap: wrap; }
button { min-height: 44px; gap: 4px; font-size: 14px; color: var(--blue); }
button:hover { text-decoration: underline; text-underline-offset: 4px; }
button svg { width: 14px; height: 14px; }
@container (max-width: 385px) {
  .title { font-size: 16px; gap: 4px; }
  .actions { margin-left: 0; }
}
</style>
