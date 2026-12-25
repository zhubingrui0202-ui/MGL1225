<script setup>
import { ref } from 'vue'
import { ElButton, ElIcon, ElInput } from 'element-plus'
import { User, Lock, View, Hide } from '@element-plus/icons-vue'
import 'element-plus/es/components/input/style/css.mjs'
import 'element-plus/es/components/button/style/css.mjs'
import LoginLayout from '../../../../src/components/LoginLayout.vue'

const isPasswordVisible = ref(false)
</script>

<template>
  <LoginLayout v-slot="{ fields, busy }">
    <ElInput id="username" v-model="fields.username" name="username" aria-label="账号" :prefix-icon="User"
      placeholder="请输入账号" autocomplete="username" autocapitalize="off" enterkeyhint="next"
      aria-describedby="login-error" required />
    <ElInput id="password" v-model="fields.password" name="password" aria-label="密码" :prefix-icon="Lock"
      placeholder="请输入密码" :type="isPasswordVisible ? 'text' : 'password'"
      autocomplete="current-password" enterkeyhint="go" aria-describedby="login-error" required>
      <template #suffix>
        <button type="button" class="eye-button" :aria-label="isPasswordVisible ? '隐藏密码' : '显示密码'"
          @mousedown.prevent @click="isPasswordVisible = !isPasswordVisible">
          <ElIcon><Hide v-if="isPasswordVisible" /><View v-else /></ElIcon>
        </button>
      </template>
    </ElInput>
    <ElButton class="login-button primary-action" native-type="submit" type="primary" :loading="busy">
      {{ busy ? '登录中' : '登录' }}
    </ElButton>
  </LoginLayout>
</template>
