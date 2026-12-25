<script setup>
import { Calendar, Location, Suitcase } from '@element-plus/icons-vue'
import { activityTime } from '../../../modules/family-school/project-notices.js'

defineProps({ notice: Object, compact: Boolean })
</script>

<template>
  <article class="notice-content">
    <div v-if="!compact" class="project">{{ notice.project }} · 第 {{ notice.period }} 期</div>
    <h3 v-if="!compact" :class="notice.kind">{{ notice.title }}</h3>
    <dl v-if="notice.start">
      <div>
        <dt><Calendar aria-hidden="true" />{{ notice.kind === 'change' ? '调整后时间' : '活动时间' }}</dt>
        <dd>{{ activityTime(notice) }}</dd>
      </div>
      <div><dt><Location aria-hidden="true" />集合地点</dt><dd>{{ notice.place }}</dd></div>
      <div v-if="notice.items"><dt><Suitcase aria-hidden="true" />携带物品</dt><dd>{{ notice.items }}</dd></div>
    </dl>
    <p v-if="notice.body">{{ notice.body }}</p>
  </article>
</template>

<style scoped>
.notice-content { overflow-wrap: anywhere; color: var(--ink); }
.project { color: var(--text-blue); font-size: 15px; font-weight: 500; }
h3 { margin-top: 8px; font-size: 23px; line-height: 1.35; }
.change { color: var(--text-gold); }
.cancel { color: var(--danger); }
dl { margin: 16px 0 0; padding: 16px; background: var(--canvas); border-radius: 14px; }
dl div + div { margin-top: 14px; }
dt { display: flex; gap: 6px; align-items: center; color: var(--muted); font-size: 14px; }
svg { width: 16px; height: 16px; fill: currentColor; }
dd { margin: 4px 0 0; font-weight: 500; white-space: pre-wrap; }
p { margin-top: 16px; line-height: 1.75; white-space: pre-wrap; }
@container (min-width: 860px) {
  dl { display: flex; gap: 20px; padding: 20px; }
  dl div { flex: 1; min-width: 0; }
  dl div + div { margin-top: 0; padding-left: 20px; border-left: 1px solid var(--chip); }
}
</style>
