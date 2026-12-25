<script setup>
import { ElButton, ElInput, ElOption, ElSelect } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import 'element-plus/es/components/input/style/css.mjs'
import 'element-plus/es/components/button/style/css.mjs'
import 'element-plus/es/components/select/style/css.mjs'

defineProps({ values: Object, groups: Array })
defineEmits(['change', 'search', 'reset'])
</script>

<template>
  <form class="filters" role="search" @submit.prevent="$emit('search')">
    <ElInput :model-value="values.keyword" :prefix-icon="Search" clearable maxlength="80"
      placeholder="家长姓名、手机号或孩子姓名" aria-label="搜索家长、手机号或孩子" autocomplete="off"
      @update:model-value="keyword => $emit('change', { keyword })" />
    <ElSelect v-for="group in groups" :key="group.key" :model-value="values[group.key] || undefined"
      :aria-label="group.label" :placeholder="'全部' + group.label" clearable popper-class="customer-options"
      :empty-values="[null, undefined]" no-data-text="暂无选项"
      @change="value => $emit('change', { [group.key]: value || '' })">
      <ElOption :label="'全部' + group.label" value="" />
      <ElOption v-for="value in group.options" :key="value" :value="value" :label="value" />
    </ElSelect>
    <div class="actions">
      <ElButton class="primary-action" type="primary" native-type="submit">查询</ElButton>
      <ElButton @click="$emit('reset')">重置</ElButton>
    </div>
  </form>
</template>

<style scoped>
.filters {
  display: grid;
  grid-template-columns: minmax(312px, 2.2fr) repeat(3, minmax(114px, 1fr)) auto;
  align-items: center; gap: 12px;
}
.filters :deep(.el-input__wrapper), .filters :deep(.el-select__wrapper) {
  min-height: 44px; padding: 0 14px; background: var(--paper);
  color: var(--ink); border: 1px solid var(--line); border-radius: var(--control);
  box-shadow: none; font-family: var(--text-font); font-size: 14px;
}
.filters :deep(.el-input__wrapper) { border-radius: var(--pill); padding-inline: 20px; font-size: 17px; }
.filters :deep(.el-input__inner) { font-size: 17px; font-family: var(--text-font); letter-spacing: -.374px; }
.filters :deep(.el-input__wrapper:focus-within),
.filters :deep(.el-select__wrapper.is-focused) { outline: 2px solid var(--focus); outline-offset: -2px; }
.filters :deep(.el-input__prefix) { font-size: 17px; }
.filters :deep(.el-select__placeholder) { color: var(--body-subtle); }
.filters :deep(.el-select__caret) { color: var(--muted); }
.actions { display: flex; align-items: center; gap: 8px; }
.actions .el-button + .el-button {
  color: var(--blue); padding: 0 8px; height: 44px; margin: 0;
  background: none; border: 0; font: inherit;
}
:global(.customer-options.el-popper) {
  --el-color-primary: var(--blue);
  --el-text-color-regular: var(--ink);
  --el-fill-color-light: var(--canvas);
  --el-border-color-light: var(--line);
  --el-select-option-height: 44px;
  --el-font-size-base: 17px;
  font-family: var(--text-font);
  border-radius: var(--control); border-color: var(--line); box-shadow: none;
}
:global(.customer-options .el-select-dropdown__item) { line-height: 44px; height: 44px; }
@container (max-width: 960px) {
  .filters { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .filters > :deep(.el-input) { grid-column: 1 / 3; }
  .actions { grid-area: 1 / 3; justify-content: end; }
}
@container (max-width: 735px) {
  .filters { gap: 10px; }
  .filters > :deep(.el-input), .actions { grid-column: 1 / -1; }
  .actions { grid-row: auto; }
  .filters :deep(.el-input__wrapper) { padding-inline: 16px; }
  .filters :deep(.el-input__inner::placeholder) { font-size: 14px; }
}
@container (max-width: 455px) {
  .filters { grid-template-columns: 1fr; }
}
</style>
