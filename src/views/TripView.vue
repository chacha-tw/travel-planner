<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { db } from '../firebase/app'
import { useAuth } from '../auth/useAuth'
import { watchTrip } from '../data/trips'
import { prefetchTrip } from '../data/days'
import { tripDates } from '../domain/time'
import { dayLabel } from '../domain/week'
import type { Trip } from '../domain/types'
import { readTripDays } from '../data/tripData'
import { exportCsv, exportFileNames, exportJson } from '../domain/exportData'
import { downloadText, isLikelyMobile } from '../photos/download'
import DualClock from '../components/DualClock.vue'

const route = useRoute()
const { email } = useAuth()
const tripId = route.params.tripId as string
const trip = ref<Trip | null>(null)
const loaded = ref(false)

const unsub = watchTrip(db, tripId, (t) => {
  trip.value = t
  loaded.value = true
})
onUnmounted(unsub)

const dates = computed(() => {
  if (!trip.value) return []
  try { return tripDates(trip.value.startDate, trip.value.endDate) } catch { return [] }
})
// 連線時把每一天預先讀進離線快取；日期範圍變動時（或第一次載入）才重新讀取。
watch(() => dates.value.join(), () => {
  if (dates.value.length && navigator.onLine) void prefetchTrip(db, tripId, dates.value)
})

const isOwner = computed(() => !!trip.value && trip.value.ownerEmail === email.value)

const exporting = ref(false)
async function exportBackup() {
  if (!trip.value || exporting.value) return
  if (isLikelyMobile() && !confirm('建議在電腦上匯出，手機可能只下載到一個檔案。仍要匯出嗎？')) return
  exporting.value = true
  try {
    const t = trip.value
    const days = await readTripDays(db, tripId, dates.value)
    const failedCount = days.filter((d) => d.failed).length
    if (failedCount > 0) {
      alert(`有 ${failedCount} 天的資料讀取失敗（可能是離線），請連線後再匯出`)
      return
    }
    const names = exportFileNames(t, new Date())
    downloadText(names.json, exportJson(t, days), 'application/json')
    await new Promise((r) => setTimeout(r, 300))
    downloadText(names.csv, exportCsv(t, days), 'text/csv;charset=utf-8')
  } finally { exporting.value = false }
}
</script>

<template>
  <main>
    <p><router-link to="/">← 我的旅程</router-link></p>
    <p v-if="!loaded">載入中…</p>
    <p v-else-if="!trip">找不到此旅程或沒有權限。</p>
    <template v-else>
      <h1>{{ trip.name }}</h1>
      <DualClock :trip-zone="trip.timeZone" />
      <p v-if="isOwner"><router-link :to="`/trip/${tripId}/settings`">設定</router-link></p>
      <p><router-link :to="`/trip/${tripId}/week`">每週行程表</router-link></p>
      <p><router-link :to="`/trip/${tripId}/journal`">旅行日誌</router-link></p>
      <p><button type="button" :disabled="exporting" @click="exportBackup">匯出備份</button></p>
      <ul class="days">
        <li v-for="d in dates" :key="d">
          <router-link :to="`/trip/${tripId}/day/${d}`">{{ dayLabel(d) }}</router-link>
        </li>
      </ul>
    </template>
  </main>
</template>

<style scoped>
main { padding: 1rem; max-width: 32rem; margin: 0 auto; }
.days { list-style: none; padding: 0; }
.days a { display: block; padding: 0.9rem 1rem; margin-bottom: 0.5rem; border: 1px solid #ccc; border-radius: 8px; text-decoration: none; color: inherit; }
</style>
