<script setup>
import { ref } from 'vue'
import { SwitchButton, User } from '@element-plus/icons-vue'
import BrandName from './BrandName.vue'
import { submitAccount } from '../shared/session.js'

defineProps({ active: String, username: String })
const error = ref('')

async function logout() {
  try {
    await submitAccount('logout')
  } catch {
    error.value = '退出未成功，请检查连接后重试。'
  }
}
</script>

<template>
  <header class="staff-header">
    <div class="bar">
      <BrandName />
      <nav aria-label="工作模块">
        <a href="./customers" :aria-current="active === 'customers' ? 'page' : undefined">客户中心</a>
        <a href="./growth" :aria-current="active === 'growth' ? 'page' : undefined">成长中心</a>
        <a v-if="username === 'admin'" href="./notices" :aria-current="active === 'notices' ? 'page' : undefined">家校服务</a>
      </nav>
      <div class="account">
        <span v-if="username"><User aria-hidden="true" />{{ username }}</span>
        <button type="button" @click="logout"><SwitchButton aria-hidden="true" />退出登录</button>
      </div>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
  </header>
</template>

<style scoped>
.staff-header {
  position: sticky; top: 0; z-index: 5; background: var(--paper); color: var(--heading);
  padding-top: env(safe-area-inset-top); box-shadow: 0 1px var(--line);
}
.bar, nav, a, .account, .account span, button { display: flex; align-items: center; }
.bar { width: min(calc(100% - 2 * var(--gutter)), 1440px); margin: 0 auto; gap: clamp(24px, 5cqw, 80px); }
.bar :deep(.brand img) { width: 129px; padding: 2px 7px; }
nav { gap: 26px; }
a, button { min-height: 44px; justify-content: center; color: var(--blue); white-space: nowrap; }
a { position: relative; font-size: 15px; color: var(--body-subtle); text-decoration: none; padding: 0 4px; }
a:hover, a[aria-current] { color: var(--blue); }
a[aria-current] { font-weight: 600; }
a[aria-current]::after {
  content: ''; position: absolute; inset: auto 0 0; height: 3px; border-radius: var(--pill); background: currentColor;
}
.account { gap: 20px; margin-left: auto; font-size: 14px; color: var(--muted); }
.account span, button { gap: 6px; }
button:hover { text-decoration: underline; text-underline-offset: 3px; }
svg { width: 15px; height: 15px; fill: currentColor; }
[role="alert"] { color: var(--danger); text-align: center; }
@container (max-width: 840px) {
  .bar :deep(.brand span) { display: none; }
  .bar { gap: 20px; }
  .account, nav { gap: 12px; }
}
@container (max-width: 600px) {
  .bar { flex-wrap: wrap; gap: 0; }
  .bar :deep(.brand img) { width: 118px; }
  nav { order: 3; width: 100%; justify-content: space-around; gap: 0; }
  a { flex: 1; }
  a[aria-current]::after { width: 64px; margin: auto; }
  .account span svg { display: none; }
}
@container (max-width: 385px) {
  .account button svg { display: none; }
}
</style>
