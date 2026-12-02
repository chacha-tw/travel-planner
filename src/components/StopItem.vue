<script setup lang="ts">
import { computed, ref } from 'vue'
import { formatInTimeZone } from 'date-fns-tz'
import { googleMapsUrl } from '../domain/maps'
import type { StopRow } from '../domain/dayView'

const props = defineProps<{
  row: StopRow; timeZone: string; editable: boolean; canMoveUp: boolean; canMoveDown: boolean
}>()
const emit = defineEmits<{ toggleCheck: []; edit: []; moveUp: []; moveDown: []; remove: []; fork: [] }>()

const menuOpen = ref(false)
const time = computed(() =>
  props.row.checkin
    ? formatInTimeZone(props.row.checkin.time, props.timeZone, 'HH:mm')
    : (props.row.stop.plannedTime ?? '--:--'),
)
</script>

<template>
  <li class="stop" :class="{ inherited: row.inherited }">
    <button class="check" :class="{ done: row.checkin }" :aria-label="row.checkin ? '取消打卡' : '打卡'"
      @click="emit('toggleCheck')">{{ row.checkin ? '✔' : '○' }}</button>
    <span class="time">{{ time }}</span>
    <span class="body">
      <span class="name">{{ row.stop.name }}</span>
      <span v-if="row.stop.note" class="note">{{ row.stop.note }}</span>
    </span>
    <a class="icon" :href="googleMapsUrl(row.stop)" target="_blank" rel="noopener" aria-label="在 Google Maps 開啟">📍</a>
    <span class="menu-wrap">
      <button class="icon" aria-label="更多" @click="menuOpen = !menuOpen">⋯</button>
      <span v-if="menuOpen" class="menu">
        <button v-if="editable" @click="menuOpen = false; emit('edit')">編輯</button>
        <button v-if="editable" :disabled="!canMoveUp" @click="menuOpen = false; emit('moveUp')">上移</button>
        <button v-if="editable" :disabled="!canMoveDown" @click="menuOpen = false; emit('moveDown')">下移</button>
        <button v-if="editable" @click="menuOpen = false; emit('remove')">刪除</button>
        <button @click="menuOpen = false; emit('fork')">從這裡開新分支</button>
      </span>
    </span>
  </li>
</template>

<style scoped>
.stop { display: flex; align-items: center; gap: 0.5rem; padding: 0.6rem 0; border-bottom: 1px solid #eee; }
.stop.inherited .name { color: #666; }
.check { width: 2.75rem; height: 2.75rem; border-radius: 50%; border: 2px solid #888; background: #fff; font-size: 1.1rem; flex: none; }
.check.done { border-color: #2e7d32; color: #2e7d32; }
.time { font-variant-numeric: tabular-nums; width: 3.2rem; flex: none; }
.body { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.note { font-size: 0.85rem; color: #666; white-space: pre-wrap; }
.icon { background: none; border: none; font-size: 1.3rem; padding: 0.4rem; text-decoration: none; flex: none; }
.menu-wrap { position: relative; }
.menu { position: absolute; right: 0; top: 100%; z-index: 10; background: #fff; border: 1px solid #ccc; border-radius: 8px; display: flex; flex-direction: column; min-width: 10rem; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15); }
.menu button { background: none; border: none; text-align: left; padding: 0.7rem 1rem; font-size: 1rem; }
</style>
