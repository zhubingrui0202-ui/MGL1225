<script setup>
import { computed, ref } from 'vue'
import { Button as VanButton, Search as VanSearch } from 'vant'
import { Filter } from '@element-plus/icons-vue'
import 'vant/es/button/style/index.mjs'
import 'vant/es/search/style/index.mjs'

const props = defineProps({ values: Object, groups: Array })
const emit = defineEmits(['change', 'search', 'reset'])
const expanded = ref(false)
const draft = ref({})
const selected = computed(() => props.groups.filter(group => props.values[group.key]))
const hasUnappliedFilters = computed(() => expanded.value &&
  props.groups.some(({ key }) => draft.value[key] !== props.values[key]))
defineExpose({ hasUnappliedFilters })

function toggleFilters() {
  expanded.value = !expanded.value
  if (expanded.value) {
    draft.value = Object.fromEntries(props.groups.map(({ key }) => [key, props.values[key]]))
  }
}

function apply() {
  emit('change', draft.value)
  expanded.value = false
}
</script>

<template>
  <div class="search-tools" role="search" @keydown.esc="expanded = false">
    <div class="search-row">
      <VanSearch :model-value="values.keyword" maxlength="80" placeholder="家长、手机号或孩子"
        aria-label="搜索家长、手机号或孩子" autocomplete="off" clear-trigger="always"
        @update:model-value="keyword => emit('change', { keyword })" @search="emit('search')" />
      <VanButton class="secondary-action" type="primary" :aria-expanded="expanded" aria-controls="filter-options" @click="toggleFilters">
        <Filter aria-hidden="true" />{{ expanded ? '收起' : '筛选' }}
      </VanButton>
    </div>
    <div v-show="expanded" id="filter-options">
      <fieldset v-for="group in groups" :key="group.key">
        <legend>{{ group.label }}</legend>
        <button v-for="value in ['', ...group.options]" :key="value" type="button"
          :aria-pressed="draft[group.key] === value" @click="draft[group.key] = value">
          {{ value || '全部' }}
        </button>
      </fieldset>
      <div class="actions">
        <VanButton class="secondary-action" @click="expanded = false; emit('reset')">重置全部</VanButton>
        <VanButton class="primary-action" type="primary" @click="apply">应用筛选</VanButton>
      </div>
    </div>
    <div v-if="!expanded && selected.length" class="active">
      <button v-for="group in selected" :key="group.key" type="button" :aria-label="'移除' + values[group.key]"
        @click="emit('change', { [group.key]: '' })">{{ values[group.key] }} ×</button>
      <button class="reset" type="button" @click="emit('reset')">重置</button>
    </div>
  </div>
</template>

<style scoped>
.search-tools {
  --van-search-padding: 0;
  --van-search-input-height: 44px;
  --van-search-background: transparent;
  --van-search-content-background: var(--paper);
  --van-field-placeholder-text-color: var(--muted);
  --van-field-input-text-color: var(--ink);
}
.search-row, .actions { display: flex; align-items: center; gap: 12px; }
.van-search { min-width: 0; flex: 1; border-radius: var(--pill); }
.search-tools :deep(.van-search__content) {
  border: 1px solid var(--line); border-radius: var(--pill); padding-inline: 16px 6px;
}
.search-tools :deep(.van-search__content:focus-within) { outline: 2px solid var(--focus); outline-offset: -2px; }
.search-tools :deep(.van-field__control) { font: 400 17px/1.47 var(--text-font); }
.search-tools :deep(.van-field__control::placeholder) { font-size: 14px; }
.search-tools :deep(.van-field__left-icon) { color: var(--muted); }
.search-tools :deep(.van-button__text) { display: flex; align-items: center; gap: 6px; }
.search-row svg { width: 16px; fill: currentColor; }
#filter-options { margin-top: 16px; padding: 20px; background: var(--paper); border-radius: var(--card); border: 1px solid var(--line); }
fieldset, .active { display: flex; gap: 8px; flex-wrap: wrap; padding: 0; border: 0; margin: 0; min-width: 0; }
fieldset + fieldset, .active { margin-top: 16px; }
legend { font-size: 14px; padding: 0; margin-bottom: 8px; font-weight: 600; }
fieldset button, .active button {
  padding: 8px 16px; min-height: 44px; border: 1px solid var(--line); border-radius: var(--pill);
  font-size: 14px; letter-spacing: -.224px; color: var(--ink); background: var(--paper); overflow-wrap: anywhere;
}
fieldset button[aria-pressed="true"] { color: var(--text-blue); background: var(--sky); outline: 2px solid var(--focus); outline-offset: -2px; font-weight: 600; }
.active button, .active .reset { color: var(--blue); }
.active .reset { min-width: 44px; padding-inline: 4px; background: none; border: 0; }
.actions { margin-top: 24px; }
.actions button { flex: 1; }
@container (max-width: 360px) {
  .search-row { gap: 8px; }
  .search-row svg { display: none; }
  #filter-options { padding: 14px; }
  fieldset button { padding: 8px 12px; }
}
</style>
