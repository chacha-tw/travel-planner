<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { clockText, TAIPEI_TZ, zoneLabel } from '../domain/zones'

const props = defineProps<{ tripZone: string | null }>()

const now = ref(new Date())
const timer = setInterval(() => { now.value = new Date() }, 30_000)
onUnmounted(() => clearInterval(timer))

const taipei = computed(() => clockText(now.value, TAIPEI_TZ))
const local = computed(() =>
  props.tripZone && props.tripZone !== TAIPEI_TZ ? `${zoneLabel(props.tripZone)} ${clockText(now.value, props.tripZone)}` : null)
</script>

<template>
  <p class="dual-clock">
    <template v-if="local">{{ local }}　</template>台灣 {{ taipei }}
  </p>
</template>

<style scoped>
.dual-clock { margin: 0.25rem 0; font-size: 0.9rem; color: #555; font-variant-numeric: tabular-nums; }
</style>
