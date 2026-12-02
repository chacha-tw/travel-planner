<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { onWriteError } from '../data/writes'

const message = ref('')
let timer: ReturnType<typeof setTimeout> | undefined

const off = onWriteError((label) => {
  message.value = `同步失敗：${label}`
  clearTimeout(timer)
  timer = setTimeout(() => { message.value = '' }, 3000)
})

onUnmounted(() => {
  off()
  clearTimeout(timer)
})
</script>

<template>
  <div v-if="message" class="toast" role="alert">{{ message }}</div>
</template>

<style scoped>
.toast {
  position: fixed; left: 50%; bottom: 1.5rem; transform: translateX(-50%);
  background: #b3261e; color: #fff; padding: 0.6rem 1rem; border-radius: 8px; z-index: 1000;
}
</style>
