<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { doc, getDoc } from 'firebase/firestore'
import { useRouter } from 'vue-router'
import { db } from '../firebase/app'
import { useAuth } from '../auth/useAuth'
import { createTrip, watchMyTrips } from '../data/trips'
import { tripDates } from '../domain/time'
import type { Trip } from '../domain/types'
import { clockZone } from '../domain/zones'
import DualClock from '../components/DualClock.vue'

const { email, signOut } = useAuth()
const router = useRouter()

const trips = ref<Trip[]>([])
const isAdmin = ref(false)
const showForm = ref(false)
const error = ref('')

const TIME_ZONES = [
  'Asia/Tokyo', 'Asia/Seoul', 'Asia/Taipei', 'Asia/Hong_Kong', 'Asia/Singapore', 'Asia/Bangkok',
  'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Los_Angeles', 'Australia/Sydney',
]
const clockNow = ref(new Date())
const clockTimer = setInterval(() => { clockNow.value = new Date() }, 30_000)
const tripClockZone = computed(() => clockZone(trips.value, clockNow.value))
const form = ref({ name: '', startDate: '', endDate: '', timeZone: 'Asia/Tokyo', members: '' })

let unsub: (() => void) | undefined
if (email.value) {
  unsub = watchMyTrips(db, email.value, (list) => {
    trips.value = [...list].sort((a, b) => a.startDate.localeCompare(b.startDate))
  })
  getDoc(doc(db, 'admins', email.value))
    .then((s) => { isAdmin.value = s.exists() })
    .catch(() => { isAdmin.value = false })
}
onUnmounted(() => { unsub?.(); clearInterval(clockTimer) })

function submit() {
  error.value = ''
  if (!email.value) return
  const f = form.value
  const name = f.name.trim()
  if (!name) { error.value = '請輸入旅程名稱'; return }
  if (!f.startDate || !f.endDate) { error.value = '請選擇開始日與結束日'; return }
  if (f.endDate < f.startDate) { error.value = '結束日不可早於開始日'; return }
  try {
    tripDates(f.startDate, f.endDate)
  } catch {
    error.value = '日期範圍不正確（最多 60 天）'
    return
  }
  const memberEmails = f.members.split(',').map((s) => s.trim()).filter(Boolean)
  const id = createTrip(db, { name, startDate: f.startDate, endDate: f.endDate, timeZone: f.timeZone, memberEmails }, email.value)
  router.push(`/trip/${id}`)
}

async function onSignOut() {
  await signOut()
  await router.replace('/login')
}
</script>

<template>
  <main>
    <header class="bar">
      <span>{{ email }}</span>
      <button type="button" @click="onSignOut">登出</button>
    </header>
    <h1>我的旅程</h1>
    <DualClock :trip-zone="tripClockZone" />
    <router-link to="/search" class="search-link">🔍 搜尋</router-link>
    <button v-if="isAdmin && !showForm" type="button" class="new" @click="showForm = true">＋ 新旅程</button>

    <form v-if="showForm" class="form" @submit.prevent="submit">
      <label>名稱 <input v-model="form.name" required /></label>
      <label>開始日 <input v-model="form.startDate" type="date" required /></label>
      <label>結束日 <input v-model="form.endDate" type="date" required /></label>
      <label>時區
        <select v-model="form.timeZone">
          <option v-for="tz in TIME_ZONES" :key="tz" :value="tz">{{ tz }}</option>
        </select>
      </label>
      <label>旅伴 email（以逗號分隔） <input v-model="form.members" /></label>
      <p v-if="error" class="err">{{ error }}</p>
      <div class="actions">
        <button type="submit">建立</button>
        <button type="button" @click="showForm = false">取消</button>
      </div>
    </form>

    <p v-if="trips.length === 0">還沒有旅程。</p>
    <ul class="trips">
      <li v-for="t in trips" :key="t.id">
        <router-link :to="`/trip/${t.id}`">
          <strong>{{ t.name }}</strong>
          <span>{{ t.startDate }} ~ {{ t.endDate }}</span>
        </router-link>
      </li>
    </ul>
  </main>
</template>

<style scoped>
main { padding: 1rem; max-width: 32rem; margin: 0 auto; }
.bar { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; font-size: 0.9rem; }
.search-link { display: block; margin: 0.5rem 0; }
.new { width: 100%; padding: 0.7rem; margin-bottom: 1rem; }
.form { display: flex; flex-direction: column; gap: 0.6rem; margin-bottom: 1rem; }
.form label { display: flex; flex-direction: column; gap: 0.2rem; }
.form input, .form select { padding: 0.5rem; font-size: 16px; }
.actions { display: flex; gap: 0.5rem; }
.err { color: #b3261e; }
.trips { list-style: none; padding: 0; }
.trips a { display: flex; flex-direction: column; padding: 0.9rem 1rem; margin-bottom: 0.5rem; border: 1px solid #ccc; border-radius: 8px; text-decoration: none; color: inherit; }
.trips span { font-size: 0.85rem; color: #666; }
</style>
