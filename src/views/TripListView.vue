<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useAuth } from '../auth/useAuth'

const { email, signOut } = useAuth()
const router = useRouter()

async function onSignOut() {
  await signOut()
  await router.replace('/login')
}
</script>

<template>
  <main>
    <p>已登入：{{ email }}</p>
    <button type="button" @click="onSignOut">登出</button>
  </main>
</template>
