<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { db } from '../firebase/app'
import { watchTrip } from '../data/trips'
import { readTripDays, type TripDayData } from '../data/tripData'
import { tripDates } from '../domain/time'
import { driveThumbUrl } from '../domain/photos'
import { dayLabel, daySummary, weekGroups } from '../domain/week'
import { plannedInstant, taipeiSuffix } from '../domain/zones'
import type { Trip } from '../domain/types'
import DualClock from '../components/DualClock.vue'

const route = useRoute()
const tripId = route.params.tripId as string
const trip = ref<Trip | null>(null)
const loaded = ref(false)
const days = ref<Map<string, TripDayData>>(new Map())
const reading = ref(true)

const unsub = watchTrip(db, tripId, (t) => {
  trip.value = t
  loaded.value = true
})
onUnmounted(unsub)

const dates = computed(() => {
  if (!trip.value) return []
  try { return tripDates(trip.value.startDate, trip.value.endDate) } catch { return [] }
})
const weeks = computed(() => weekGroups(dates.value))

// 收到旅程、日期範圍確定後讀一次整趟資料。
let started = false
watch([loaded, dates], async ([isLoaded, ds]) => {
  if (!isLoaded || started) return
  started = true
  if (ds.length) {
    const list = await readTripDays(db, tripId, ds)
    days.value = new Map(list.map((d) => [d.date, d]))
  }
  reading.value = false
}, { immediate: true })

const summaries = computed(() => {
  const m = new Map<string, ReturnType<typeof daySummary>>()
  for (const [date, d] of days.value) {
    try { m.set(date, daySummary(d)) } catch (err) { console.error(`daySummary ${date}`, err) }
  }
  return m
})
function timeText(date: string, plannedTime: string | null): string {
  if (!plannedTime || !trip.value) return ''
  try {
    const tz = trip.value.timeZone
    return `${plannedTime}${taipeiSuffix(plannedInstant(date, plannedTime, tz), tz)} `
  } catch {
    return `${plannedTime} `
  }
}
</script>

<template>
  <main>
    <p><router-link :to="`/trip/${tripId}`">← 返回旅程</router-link></p>
    <p v-if="!loaded">載入中…</p>
    <p v-else-if="!trip">找不到此旅程或沒有權限。</p>
    <template v-else>
      <h1>{{ trip.name }}　每週行程表</h1>
      <DualClock :trip-zone="trip.timeZone" />
      <p v-if="reading">讀取行程中…</p>
      <section v-for="(week, i) in weeks" :key="week[0]">
        <h2>第 {{ i + 1 }} 週</h2>
        <router-link v-for="date in week" :key="date" class="day" :to="`/trip/${tripId}/day/${date}`">
          <img v-if="summaries.get(date)?.cover" class="cover" loading="lazy" alt=""
            :src="driveThumbUrl(summaries.get(date)!.cover!.driveFileId, 400)" />
          <div class="body">
            <strong>{{ dayLabel(date) }}</strong>
            <span v-if="summaries.get(date)?.adoptedRouteName" class="tag">採用：{{ summaries.get(date)!.adoptedRouteName }}</span>
            <span v-if="(summaries.get(date)?.branchCount ?? 0) > 0" class="tag">分支 {{ summaries.get(date)!.branchCount }} 條</span>
            <ul v-if="summaries.get(date)?.stops.length">
              <li v-for="(st, j) in summaries.get(date)!.stops" :key="j">{{ timeText(date, st.plannedTime) }}{{ st.name }}</li>
            </ul>
            <p v-else-if="summaries.get(date)" class="empty">尚無行程</p>
          </div>
        </router-link>
      </section>
    </template>
  </main>
</template>

<style scoped>
main { padding: 1rem; max-width: 32rem; margin: 0 auto; }
h2 { font-size: 1rem; margin: 1.2rem 0 0.5rem; }
.day { display: flex; gap: 0.75rem; padding: 0.8rem; margin-bottom: 0.5rem; border: 1px solid #ccc; border-radius: 8px; text-decoration: none; color: inherit; }
.cover { width: 72px; height: 72px; object-fit: cover; border-radius: 6px; flex: none; }
.body { min-width: 0; flex: 1; }
.tag { margin-left: 0.5rem; font-size: 0.8rem; color: #555; }
ul { margin: 0.3rem 0 0; padding-left: 1.1rem; font-size: 0.9rem; }
.empty { margin: 0.3rem 0 0; color: #888; font-size: 0.9rem; }
</style>
