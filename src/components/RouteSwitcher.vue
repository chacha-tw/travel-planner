<script setup lang="ts">
import { computed } from 'vue'
import type { Route } from '../domain/types'

const props = defineProps<{ routes: Route[]; adoptedRouteId: string }>()
const model = defineModel<string>({ required: true })

/** 主線在最前，分支依建立時間排列。 */
const options = computed(() =>
  [...props.routes].sort((a, b) =>
    a.type === b.type ? a.createdAt.getTime() - b.createdAt.getTime() : a.type === 'main' ? -1 : 1),
)
</script>

<template>
  <select v-model="model" class="switcher" aria-label="路線">
    <option v-for="r in options" :key="r.id" :value="r.id">
      {{ r.name }}{{ r.id === adoptedRouteId ? '（採用中）' : '' }}
    </option>
  </select>
</template>

<style scoped>
.switcher { font-size: 1rem; padding: 0.4rem; max-width: 60%; }
</style>
