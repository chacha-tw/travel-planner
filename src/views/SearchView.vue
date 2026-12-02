<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { db } from '../firebase/app'
import { useAuth } from '../auth/useAuth'
import { watchMyTrips } from '../data/trips'
import { readTripDays } from '../data/tripData'
import { tripDates } from '../domain/time'
import { dayLabel } from '../domain/week'
import { buildSearchEntries, searchStops, type SearchEntry } from '../domain/search'

const { email } = useAuth()
const entries = ref<SearchEntry[]>([])
const loading = ref(true)
const query = ref('')
const results = computed(() => searchStops(entries.value, query.value))

let unsub: (() => void) | undefined
let seq = 0
if (email.value) {
  unsub = watchMyTrips(db, email.value, async (list) => {
    const my = ++seq
    loading.value = true
    const built = await Promise.all(list.map(async (t) => {
      let dates: string[]
      try { dates = tripDates(t.startDate, t.endDate) } catch { return [] }
      return buildSearchEntries(t, await readTripDays(db, t.id, dates))
    }))
    if (my !== seq) return
    entries.value = built.flat()
    loading.value = false
  })
} else {
  loading.value = false
}
onUnmounted(() => { unsub?.() })
</script>

<template>
  <main>
    <header class="bar"><router-link to="/">← 返回</router-link></header>
    <h1>搜尋</h1>
    <input v-model="query" type="search" placeholder="搜尋站名或備註" />
    <p v-if="loading">載入中…</p>
    <p v-else-if="query.trim() && results.length === 0">找不到符合的站點。</p>
    <ul class="results">
      <li v-for="(e, i) in results" :key="`${e.tripId}-${e.date}-${i}`">
        <router-link :to="{ path: `/trip/${e.tripId}/journal`, query: { date: e.date } }">
          <strong>{{ e.stopName }}</strong>
          <span>{{ e.tripName }} · {{ dayLabel(e.date) }} · {{ e.checked ? '✔' : '未打卡' }}</span>
        </router-link>
      </li>
    </ul>
  </main>
</template>

<style scoped>
main { padding: 1rem; max-width: 32rem; margin: 0 auto; }
input { width: 100%; box-sizing: border-box; padding: 0.5rem; font-size: 16px; margin-bottom: 0.8rem; }
.results { list-style: none; padding: 0; }
.results a { display: flex; flex-direction: column; padding: 0.8rem 1rem; margin-bottom: 0.5rem; border: 1px solid #ccc; border-radius: 8px; text-decoration: none; color: inherit; }
.results span { font-size: 0.85rem; color: #666; }
</style>
