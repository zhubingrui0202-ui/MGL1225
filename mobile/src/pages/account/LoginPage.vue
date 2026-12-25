<script setup>
import { ref } from 'vue'
import { Button as VanButton, Field as VanField } from 'vant'
import { User, Lock, View, Hide } from '@element-plus/icons-vue'
import 'vant/es/field/style/index.mjs'
import 'vant/es/button/style/index.mjs'
import LoginLayout from '../../../../src/components/LoginLayout.vue'

const isPasswordVisible = ref(false)
</script>

<template>
  <LoginLayout v-slot="{ fields, busy }">
    <VanField id="username" v-model="fields.username" name="username" label="账号" required
      placeholder="请输入账号" autocomplete="username" autocapitalize="off" enterkeyhint="next" :border="false">
      <template #left-icon><User aria-hidden="true" /></template>
    </VanField>
    <VanField id="password" v-model="fields.password" name="password" label="密码" required
      placeholder="请输入密码" autocomplete="current-password" enterkeyhint="go" :border="false"
      :type="isPasswordVisible ? 'text' : 'password'">
      <template #left-icon><Lock aria-hidden="true" /></template>
      <template #right-icon>
        <button type="button" class="eye-button" :aria-label="isPasswordVisible ? '隐藏密码' : '显示密码'"
          @mousedown.prevent @click="isPasswordVisible = !isPasswordVisible">
          <Hide v-if="isPasswordVisible" aria-hidden="true" />
          <View v-else aria-hidden="true" />
        </button>
      </template>
    </VanField>
    <VanButton class="login-button primary-action" native-type="submit" type="primary" :loading="busy" loading-text="登录中">
      登录
    </VanButton>
  </LoginLayout>
</template>
