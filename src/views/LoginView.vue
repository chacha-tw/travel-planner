<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '../auth/useAuth'

const { signIn } = useAuth()
const router = useRouter()
const error = ref('')

async function onSignIn() {
  error.value = ''
  try {
    await signIn()
    await router.replace('/')
  } catch (e) {
    // 使用者自己關掉或重複開啟登入視窗，不算錯誤。
    const code = (e as { code?: unknown } | null)?.code
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return
    error.value = `登入失敗：${e instanceof Error ? e.message : String(e)}`
  }
}
</script>

<template>
  <main>
    <h1>旅遊行程</h1>
    <button type="button" @click="onSignIn">用 Google 登入</button>
    <p v-if="error">{{ error }}</p>
  </main>
</template>
