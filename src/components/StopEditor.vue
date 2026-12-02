<script setup lang="ts">
import { ref } from 'vue'
import type { Stop } from '../domain/types'

export type StopFields = Pick<Stop, 'name' | 'plannedTime' | 'note'>

const props = defineProps<{ initial?: StopFields }>()
const emit = defineEmits<{ save: [fields: StopFields]; cancel: [] }>()

const name = ref(props.initial?.name ?? '')
const time = ref(props.initial?.plannedTime ?? '')
const note = ref(props.initial?.note ?? '')

function save() {
  const n = name.value.trim()
  if (!n) return
  emit('save', { name: n, plannedTime: time.value || null, note: note.value.trim() })
}
</script>

<template>
  <div class="backdrop" @click.self="emit('cancel')">
    <form class="sheet" @submit.prevent="save">
      <h2>{{ initial ? '編輯站點' : '新增站點' }}</h2>
      <label>名稱<input v-model="name" required autofocus /></label>
      <label>預計時間<input v-model="time" type="time" /></label>
      <label>備註<textarea v-model="note" rows="3" /></label>
      <div class="actions">
        <button type="button" @click="emit('cancel')">取消</button>
        <button type="submit" :disabled="!name.trim()">儲存</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.backdrop { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.4); display: flex; align-items: flex-end; justify-content: center; z-index: 100; }
.sheet { background: #fff; width: 100%; max-width: 32rem; padding: 1rem; border-radius: 12px 12px 0 0; box-sizing: border-box; }
.sheet h2 { margin-top: 0; font-size: 1.1rem; }
label { display: block; margin-bottom: 0.8rem; }
input, textarea { display: block; width: 100%; box-sizing: border-box; font-size: 1rem; padding: 0.5rem; margin-top: 0.25rem; }
.actions { display: flex; justify-content: flex-end; gap: 0.5rem; }
.actions button { font-size: 1rem; padding: 0.5rem 1rem; }
</style>
