<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { db } from '../firebase/app'
import { useAuth } from '../auth/useAuth'
import { watchTrip } from '../data/trips'
import { prefetchTrip } from '../data/days'
import { tripDates } from '../domain/time'
import type { Trip } from '../domain/types'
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

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
/** 由日期字串本身計算星期（以 UTC 解析，與裝置時區無關）。 */
function label(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return `${m}/${d} (${WEEKDAYS[wd]})`
}

const dates = computed(() => {
  if (!trip.value) return []
  try { return tripDates(trip.value.startDate, trip.value.endDate) } catch { return [] }
})
// 連線時把每一天預先讀進離線快取；日期範圍變動時（或第一次載入）才重新讀取。
watch(() => dates.value.join(), () => {
  if (dates.value.length && navigator.onLine) void prefetchTrip(db, tripId, dates.value)
})

const isOwner = computed(() => !!trip.value && trip.value.ownerEmail === email.value)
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
      <ul class="days">
        <li v-for="d in dates" :key="d">
          <router-link :to="`/trip/${tripId}/day/${d}`">{{ label(d) }}</router-link>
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
