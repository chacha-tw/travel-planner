<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { driveThumbUrl } from '../domain/photos'
import type { Photo } from '../domain/types'

const props = defineProps<{ photos: Photo[]; startIndex: number; canDelete: (p: Photo) => boolean; coverId: string | null }>()
const emit = defineEmits<{ close: []; delete: [photo: Photo]; setCover: [photo: Photo] }>()

const index = ref(props.startIndex)
// 刪除後清單變短時，索引要留在範圍內；沒有照片就關閉。
watch(() => props.photos.length, (n) => {
  if (n === 0) emit('close')
  else if (index.value > n - 1) index.value = n - 1
})

const photo = computed<Photo | undefined>(() => props.photos[index.value])
const uploader = computed(() => photo.value?.uploadedBy.split('@')[0] ?? '')
const isCover = computed(() => !!photo.value && photo.value.id === props.coverId)

function step(d: -1 | 1) {
  const n = index.value + d
  if (n >= 0 && n < props.photos.length) index.value = n
}

let startX = 0
function onTouchStart(e: TouchEvent) { startX = e.changedTouches[0].clientX }
function onTouchEnd(e: TouchEvent) {
  const dx = e.changedTouches[0].clientX - startX
  if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1)
}
</script>

<template>
  <div v-if="photo" class="viewer" role="dialog" aria-label="照片檢視">
    <div class="bar">
      <span class="who">{{ uploader }} · {{ index + 1 }}/{{ photos.length }}</span>
      <button class="x" aria-label="關閉" @click="emit('close')">✕</button>
    </div>
    <div class="stage" @touchstart.passive="onTouchStart" @touchend.passive="onTouchEnd">
      <button class="nav prev" aria-label="上一張" :disabled="index === 0" @click="step(-1)">‹</button>
      <img :key="photo.id" :src="driveThumbUrl(photo.driveFileId, 1600)" alt="" />
      <button class="nav next" aria-label="下一張" :disabled="index === photos.length - 1" @click="step(1)">›</button>
    </div>
    <div class="actions">
      <button :disabled="isCover" @click="emit('setCover', photo)">{{ isCover ? '目前封面' : '設為封面' }}</button>
      <button v-if="canDelete(photo)" class="danger" @click="emit('delete', photo)">刪除</button>
    </div>
  </div>
</template>

<style scoped>
.viewer { position: fixed; inset: 0; z-index: 200; background: #000; color: #fff; display: flex; flex-direction: column; }
.bar { display: flex; align-items: center; justify-content: space-between; padding: 0.5rem 1rem; }
.x { background: none; border: none; color: #fff; font-size: 1.5rem; padding: 0.4rem 0.6rem; }
.stage { flex: 1; min-height: 0; position: relative; display: flex; align-items: center; justify-content: center; }
.stage img { max-width: 100%; max-height: 100%; object-fit: contain; }
.nav { position: absolute; top: 50%; transform: translateY(-50%); background: rgba(0, 0, 0, 0.45); color: #fff; border: none; font-size: 2rem; width: 2.75rem; height: 3.5rem; }
.nav:disabled { opacity: 0.25; }
.prev { left: 0; }
.next { right: 0; }
.actions { display: flex; gap: 0.75rem; justify-content: center; padding: 0.75rem 1rem 1.25rem; }
.actions button { font-size: 1rem; padding: 0.7rem 1.2rem; border-radius: 8px; border: none; }
.danger { background: #c62828; color: #fff; }
</style>
