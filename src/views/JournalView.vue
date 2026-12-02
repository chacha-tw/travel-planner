<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { formatInTimeZone } from 'date-fns-tz'
import { db } from '../firebase/app'
import { watchTrip } from '../data/trips'
import { readTripDays, type TripDayData } from '../data/tripData'
import { tripDates } from '../domain/time'
import { coverPhoto, driveThumbUrl } from '../domain/photos'
import { dayLabel } from '../domain/week'
import { journalDay, type JournalDay } from '../domain/journal'
import { plannedInstant, taipeiSuffix } from '../domain/zones'
import type { Photo, Trip } from '../domain/types'
import DualClock from '../components/DualClock.vue'
import PhotoStrip from '../components/PhotoStrip.vue'
import PhotoViewer from '../components/PhotoViewer.vue'

const route = useRoute()
const tripId = route.params.tripId as string
const trip = ref<Trip | null>(null)
const loaded = ref(false)
const days = ref<Map<string, TripDayData>>(new Map())
const reading = ref(true)
const viewer = ref<{ photos: Photo[]; index: number } | null>(null)

const unsub = watchTrip(db, tripId, (t) => {
  trip.value = t
  loaded.value = true
})
onUnmounted(unsub)

const dates = computed(() => {
  if (!trip.value) return []
  try { return tripDates(trip.value.startDate, trip.value.endDate) } catch { return [] }
})

function scrollTarget(ds: string[], tz: string): string | null {
  const q = route.query.date
  if (typeof q === 'string' && ds.includes(q)) return q
  const today = formatInTimeZone(new Date(), tz, 'yyyy-MM-dd')
  return ds.includes(today) ? today : null
}

let started = false
watch([loaded, dates], async ([isLoaded, ds]) => {
  if (!isLoaded || started) return
  started = true
  try {
    if (ds.length && trip.value) {
      const list = await readTripDays(db, tripId, ds)
      days.value = new Map(list.map((d) => [d.date, d]))
    }
  } catch (err) {
    console.error('journal load', err)
  } finally {
    reading.value = false
  }
  if (ds.length && trip.value) {
    await nextTick()
    const target = scrollTarget(ds, trip.value.timeZone)
    if (target) document.getElementById(`day-${target}`)?.scrollIntoView()
  }
}, { immediate: true })

const journals = computed(() => {
  const m = new Map<string, JournalDay>()
  const today = trip.value ? formatInTimeZone(new Date(), trip.value.timeZone, 'yyyy-MM-dd') : ''
  for (const [date, d] of days.value) {
    try { m.set(date, journalDay(d, today)) } catch (err) { console.error(`journalDay ${date}`, err) }
  }
  return m
})

function plannedText(date: string, plannedTime: string | null): string {
  if (!plannedTime || !trip.value) return ''
  try {
    const tz = trip.value.timeZone
    return `${plannedTime}${taipeiSuffix(plannedInstant(date, plannedTime, tz), tz)} `
  } catch {
    return `${plannedTime} `
  }
}
function checkinText(at: Date): string {
  if (!trip.value) return ''
  const tz = trip.value.timeZone
  try { return `${formatInTimeZone(at, tz, 'HH:mm')}${taipeiSuffix(at, tz)}` } catch { return '' }
}
const who = (email: string) => email.split('@')[0]
function coverOf(date: string): Photo | null {
  const d = days.value.get(date)
  return d ? coverPhoto(d.photos, d.day?.coverPhotoId ?? null) : null
}
</script>

<template>
  <main>
    <p><router-link :to="`/trip/${tripId}`">← 返回旅程</router-link></p>
    <p v-if="!loaded">載入中…</p>
    <p v-else-if="!trip">找不到此旅程或沒有權限。</p>
    <template v-else>
      <h1>{{ trip.name }}　旅行日誌</h1>
      <DualClock :trip-zone="trip.timeZone" />
      <p v-if="reading">讀取日誌中…</p>
      <section v-for="date in dates" :id="`day-${date}`" :key="date" class="day">
        <h2><router-link :to="`/trip/${tripId}/day/${date}`">{{ dayLabel(date) }}</router-link></h2>
        <template v-if="journals.get(date)">
          <img v-if="coverOf(date)" class="cover" loading="lazy" alt="" :src="driveThumbUrl(coverOf(date)!.driveFileId, 400)" />
          <p class="count">計畫 {{ journals.get(date)!.plannedCount }} 站／實際 {{ journals.get(date)!.actualCount }} 站</p>
          <div class="cols">
            <div class="col">
              <h3>計畫</h3>
              <ul v-if="journals.get(date)!.planned.length">
                <li v-for="p in journals.get(date)!.planned" :key="p.stop.id" :class="{ skipped: p.skipped }">
                  {{ plannedText(date, p.stop.plannedTime) }}{{ p.stop.name }}<span v-if="p.skipped" class="tag">略過</span>
                </li>
              </ul>
              <p v-else class="empty">沒有計畫</p>
            </div>
            <div class="col">
              <h3>實際</h3>
              <ul v-if="journals.get(date)!.actual.length">
                <li v-for="a in journals.get(date)!.actual" :key="a.checkin.id">
                  <strong>{{ checkinText(a.checkin.time) }}</strong> {{ a.stop.name }}
                  <span v-if="a.routeName" class="tag">{{ a.routeName }}</span>
                  <span class="who">@{{ who(a.checkin.userEmail) }}</span>
                  <p v-if="a.stop.note" class="note">{{ a.stop.note }}</p>
                  <PhotoStrip :photos="a.photos" @open="(i) => (viewer = { photos: a.photos, index: i })" />
                </li>
              </ul>
              <p v-else class="empty">沒有打卡紀錄</p>
            </div>
          </div>
          <div v-if="journals.get(date)!.otherPhotos.length">
            <h3>其他照片</h3>
            <div v-for="o in journals.get(date)!.otherPhotos" :key="o.photo.id" class="other">
              <span v-if="o.stopName" class="tag">{{ o.stopName }}</span>
              <PhotoStrip :photos="[o.photo]" @open="() => (viewer = { photos: journals.get(date)!.otherPhotos.map((x) => x.photo), index: journals.get(date)!.otherPhotos.findIndex((x) => x.photo.id === o.photo.id) })" />
            </div>
          </div>
        </template>
      </section>
      <PhotoViewer
        v-if="viewer" :photos="viewer.photos" :start-index="viewer.index" :can-delete="() => false"
        :cover-id="null" readonly @close="viewer = null"
      />
    </template>
  </main>
</template>

<style scoped>
main { padding: 1rem; max-width: 32rem; margin: 0 auto; }
.day { padding: 0.8rem 0; border-top: 1px solid #ccc; }
h2 { font-size: 1.1rem; margin: 0 0 0.5rem; }
h3 { font-size: 0.95rem; margin: 0.6rem 0 0.3rem; color: #555; }
.cover { width: 100%; max-height: 10rem; object-fit: cover; border-radius: 8px; }
.count { margin: 0.4rem 0; font-size: 0.9rem; color: #555; }
.cols { display: flex; flex-direction: column; gap: 0.5rem; }
ul { margin: 0; padding-left: 1.1rem; font-size: 0.95rem; }
li { margin-bottom: 0.4rem; }
.skipped { opacity: 0.45; }
.tag { margin-left: 0.4rem; font-size: 0.8rem; color: #555; border: 1px solid #bbb; border-radius: 4px; padding: 0 0.3rem; }
.who { margin-left: 0.4rem; font-size: 0.8rem; color: #777; }
.note { margin: 0.2rem 0; font-size: 0.85rem; color: #444; }
.empty { margin: 0; color: #888; font-size: 0.9rem; }
.other { display: flex; align-items: center; gap: 0.4rem; }
</style>
