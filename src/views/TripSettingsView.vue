<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { db } from '../firebase/app'
import { useAuth } from '../auth/useAuth'
import { normalizeEmail, setMembers, watchTrip } from '../data/trips'
import type { Trip } from '../domain/types'
import DualClock from '../components/DualClock.vue'

const route = useRoute()
const router = useRouter()
const { email } = useAuth()
const tripId = route.params.tripId as string
const trip = ref<Trip | null>(null)
const loaded = ref(false)
const members = ref<string[]>([])
const newEmail = ref('')
const error = ref('')
let initialized = false

const unsub = watchTrip(db, tripId, (t) => {
  trip.value = t
  loaded.value = true
  if (t && !initialized) {
    members.value = [...t.memberEmails]
    initialized = true
  }
})
onUnmounted(unsub)

function add() {
  const e = normalizeEmail(newEmail.value)
  error.value = ''
  if (!e) return
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { error.value = 'email 格式不正確'; return }
  if (!members.value.includes(e)) members.value.push(e)
  newEmail.value = ''
}

function remove(e: string) {
  if (trip.value && e === trip.value.ownerEmail) return
  members.value = members.value.filter((m) => m !== e)
}

function save() {
  if (!trip.value) return
  setMembers(db, tripId, trip.value.ownerEmail, members.value)
  router.push(`/trip/${tripId}`)
}
</script>

<template>
  <main>
    <p><router-link :to="`/trip/${tripId}`">← 返回旅程</router-link></p>
    <p v-if="!loaded">載入中…</p>
    <p v-else-if="!trip">找不到此旅程或沒有權限。</p>
    <p v-else-if="trip.ownerEmail !== email">只有旅程建立者可以修改成員。</p>
    <template v-else>
      <h1>成員設定</h1>
      <DualClock :trip-zone="trip.timeZone" />
      <ul class="members">
        <li v-for="m in members" :key="m">
          <span>{{ m }}<small v-if="m === trip.ownerEmail">（建立者）</small></span>
          <button v-if="m !== trip.ownerEmail" type="button" @click="remove(m)">移除</button>
        </li>
      </ul>
      <form class="add" @submit.prevent="add">
        <input v-model="newEmail" type="email" placeholder="新增旅伴 email" />
        <button type="submit">新增</button>
      </form>
      <p v-if="error" class="err">{{ error }}</p>
      <button type="button" class="save" @click="save">儲存</button>
    </template>
  </main>
</template>

<style scoped>
main { padding: 1rem; max-width: 32rem; margin: 0 auto; }
.members { list-style: none; padding: 0; }
.members li { display: flex; justify-content: space-between; align-items: center; padding: 0.5rem 0; border-bottom: 1px solid #eee; }
.add { display: flex; gap: 0.5rem; margin: 1rem 0; }
.add input { flex: 1; padding: 0.5rem; font-size: 16px; }
.err { color: #b3261e; }
.save { width: 100%; padding: 0.7rem; }
</style>
