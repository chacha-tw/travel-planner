<script setup lang="ts">
import { driveThumbUrl } from '../domain/photos'
import type { Photo } from '../domain/types'

defineProps<{ photos: Photo[] }>()
const emit = defineEmits<{ open: [index: number] }>()
</script>

<template>
  <div v-if="photos.length" class="strip">
    <button v-for="(p, i) in photos" :key="p.id" class="thumb" aria-label="檢視照片" @click="emit('open', i)">
      <img :src="driveThumbUrl(p.driveFileId, 400)" loading="lazy" alt="" />
    </button>
  </div>
</template>

<style scoped>
.strip { display: flex; gap: 0.4rem; overflow-x: auto; padding: 0.25rem 0; }
.thumb { flex: none; width: 5rem; height: 5rem; padding: 0; border: none; border-radius: 6px; overflow: hidden; background: #eee; }
.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
</style>
