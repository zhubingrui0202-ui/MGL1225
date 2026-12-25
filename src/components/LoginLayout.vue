<script setup>
import { reactive, ref } from 'vue'
import { submitAccount } from '../shared/session.js'
import BrandName from './BrandName.vue'

const fields = reactive({ username: '', password: '' })
const busy = ref(false)
const error = ref('')

function handleFieldEnter(event) {
  const input = event.target
  // 中文输入法选字时也可能按回车，密码旁的眼睛按钮也要保留自己的键盘操作。
  if (input.tagName !== 'INPUT' || event.isComposing || event.keyCode === 229) return

  event.preventDefault()
  if (input.name === 'username' && input.value.trim()) {
    input.form.elements.password.focus()
  } else {
    input.form.requestSubmit()
  }
}

async function login(event) {
  if (busy.value) return
  const form = event.currentTarget
  if (!fields.username.trim()) {
    error.value = '请输入账号'
    form.elements.username.focus()
    return
  }
  if (!fields.password) {
    error.value = '请输入密码'
    form.elements.password.focus()
    return
  }

  busy.value = true
  try {
    await submitAccount('login', fields)
  } catch (cause) {
    error.value = cause instanceof TypeError ? '无法连接服务，请检查项目是否已启动' : cause.message
    busy.value = false
  }
}
</script>

<template>
  <main class="login">
    <BrandName class="login-brand" />
    <section class="login-panel" aria-labelledby="welcome">
      <h1 id="welcome">欢迎回来</h1>
      <p class="intro">
        <span v-if="!error">请输入账号和密码</span>
        <span id="login-error" role="alert">{{ error }}</span>
      </p>
      <form @submit.prevent="login" @keydown.enter="handleFieldEnter" @input="error = ''" novalidate>
        <slot :fields="fields" :busy="busy" />
      </form>
    </section>
  </main>
</template>
