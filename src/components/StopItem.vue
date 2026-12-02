<script lang="ts">
import { ref as sharedRef } from 'vue'
/** 所有站點共用：同一時間只開一個 ⋯ 選單。 */
const openMenuStopId = sharedRef<string | null>(null)
</script>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { formatInTimeZone } from 'date-fns-tz'
import { googleMapsUrl } from '../domain/maps'
import type { StopRow } from '../domain/dayView'
import { plannedInstant, taipeiSuffix } from '../domain/zones'
import type { Photo } from '../domain/types'
import PhotoStrip from './PhotoStrip.vue'
import { photosEnabled } from '../photos/config'

const props = defineProps<{
  row: StopRow; date: string; timeZone: string; editable: boolean; canMoveUp: boolean; canMoveDown: boolean; forkPoint: boolean; photos: Photo[]
}>()
const emit = defineEmits<{ toggleCheck: []; edit: []; moveUp: []; moveDown: []; remove: []; fork: []; addPhoto: []; openPhoto: [index: number] }>()

const menuOpen = computed(() => openMenuStopId.value === props.row.stop.id)
const wrap = ref<HTMLElement | null>(null)

function toggleMenu() {
  openMenuStopId.value = menuOpen.value ? null : props.row.stop.id
}
function closeMenu() {
  openMenuStopId.value = null
}

/** 點選單以外的地方就關閉。 */
function onOutside(e: Event) {
  if (wrap.value && e.target instanceof Node && wrap.value.contains(e.target)) return
  if (menuOpen.value) closeMenu()
}
watch(menuOpen, (open) => {
  if (open) document.addEventListener('pointerdown', onOutside, true)
  else document.removeEventListener('pointerdown', onOutside, true)
})
onUnmounted(() => {
  document.removeEventListener('pointerdown', onOutside, true)
  if (menuOpen.value) closeMenu()
})

const time = computed(() =>
  props.row.checkin
    ? formatInTimeZone(props.row.checkin.time, props.timeZone, 'HH:mm')
    : (props.row.stop.plannedTime ?? '--:--'),
)

const taipei = computed(() => {
  const { checkin, stop } = props.row
  if (checkin) return taipeiSuffix(checkin.time, props.timeZone)
  return stop.plannedTime ? taipeiSuffix(plannedInstant(props.date, stop.plannedTime, props.timeZone), props.timeZone) : ''
})
</script>

<template>
  <li class="stop" :class="{ inherited: row.inherited }">
    <button class="check" :class="{ done: row.checkin }" :aria-label="row.checkin ? '取消打卡' : '打卡'"
      @click="emit('toggleCheck')">{{ row.checkin ? '✔' : '○' }}</button>
    <span class="time">{{ time }}<small v-if="taipei" class="tw">{{ taipei }}</small></span>
    <span class="body">
      <span class="name">{{ row.stop.name }}</span>
      <span v-if="row.stop.note" class="note">{{ row.stop.note }}</span>
    </span>
    <a class="icon" :href="googleMapsUrl(row.stop)" target="_blank" rel="noopener" aria-label="在 Google Maps 開啟">📍</a>
    <span ref="wrap" class="menu-wrap">
      <button class="icon" aria-label="更多" :aria-expanded="menuOpen" @click="toggleMenu">⋯</button>
      <span v-if="menuOpen" class="menu">
        <button v-if="editable" @click="closeMenu(); emit('edit')">編輯</button>
        <template v-if="editable && !forkPoint">
          <button :disabled="!canMoveUp" @click="closeMenu(); emit('moveUp')">上移</button>
          <button :disabled="!canMoveDown" @click="closeMenu(); emit('moveDown')">下移</button>
          <button @click="closeMenu(); emit('remove')">刪除</button>
        </template>
        <small v-else-if="editable" class="hint">此站是分支的岔出點，無法刪除或移動</small>
        <button v-if="photosEnabled()" @click="closeMenu(); emit('addPhoto')">📷 加照片</button>
        <button @click="closeMenu(); emit('fork')">從這裡開新分支</button>
      </span>
    </span>
    <PhotoStrip class="photos" :photos="photos" @open="(i) => emit('openPhoto', i)" />
  </li>
</template>

<style scoped>
.stop { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; padding: 0.6rem 0; border-bottom: 1px solid #eee; }
.stop.inherited .name { color: #666; }
.photos { flex: 0 0 100%; min-width: 0; }
.check { width: 2.75rem; height: 2.75rem; border-radius: 50%; border: 2px solid #888; background: #fff; font-size: 1.1rem; flex: none; }
.check.done { border-color: #2e7d32; color: #2e7d32; }
.time { font-variant-numeric: tabular-nums; min-width: 3.2rem; flex: 0 0 auto; display: flex; flex-direction: column; }
.tw { font-size: 0.7rem; color: #888; line-height: 1.2; white-space: nowrap; }
.body { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.note { font-size: 0.85rem; color: #666; white-space: pre-wrap; }
.icon { background: none; border: none; font-size: 1.3rem; padding: 0.4rem; text-decoration: none; flex: none; }
.menu-wrap { position: relative; }
/* 高於 DayView 固定的 ＋ 按鈕（z-index 50），低於編輯器（100）。 */
.menu { position: absolute; right: 0; top: 100%; z-index: 60; background: #fff; border: 1px solid #ccc; border-radius: 8px; display: flex; flex-direction: column; min-width: 10rem; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15); }
.menu button { background: none; border: none; text-align: left; padding: 0.7rem 1rem; font-size: 1rem; }
.hint { padding: 0.5rem 1rem; color: #666; font-size: 0.85rem; max-width: 12rem; }
</style>
