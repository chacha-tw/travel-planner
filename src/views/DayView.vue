<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { formatInTimeZone } from 'date-fns-tz'
import { db } from '../firebase/app'
import { useAuth } from '../auth/useAuth'
import { watchTrip } from '../data/trips'
import {
  addStop, checkIn, deleteStop, forkRoute, setAdoptedRoute, undoCheckIn, updateStop, watchDay, type DayBundle,
} from '../data/days'
import {
  canEditRoute, checkinId, isForkPoint, pendingAdd, planFork, plusAction, resolveRouteStops, type PendingAdd,
} from '../domain/routes'
import { checkedStopIds, nextBranchName, stopRows, type StopRow } from '../domain/dayView'
import { MAIN_ROUTE_ID, type Photo, type ResolvedStop, type StopDraft, type Trip } from '../domain/types'
import {
  canDeletePhoto, canDeleteStop, coverPhoto, driveThumbUrl, jpgFileName, photosOfStop, uploadFailureText, uploadProgressText,
} from '../domain/photos'
import { addPhotoDoc, deletePhotoDoc, setCoverPhoto, watchPhotos } from '../data/photos'
import { compressImage } from '../photos/compress'
import { photosEnabled } from '../photos/config'
import { deletePhotoFile, uploadPhotoFile } from '../photos/service'
import PhotoStrip from '../components/PhotoStrip.vue'
import PhotoViewer from '../components/PhotoViewer.vue'
import RouteSwitcher from '../components/RouteSwitcher.vue'
import DualClock from '../components/DualClock.vue'
import StopItem from '../components/StopItem.vue'
import StopEditor, { type StopFields } from '../components/StopEditor.vue'

const route = useRoute()
const { email } = useAuth()
const tripId = route.params.tripId as string
const date = route.params.date as string

const trip = ref<Trip | null>(null)
const tripLoaded = ref(false)
const bundle = ref<DayBundle | null>(null)
/** 目前瀏覽的路線，只存在本元件；第一次收到資料時預設為採用中的路線。 */
const viewingRouteId = ref<string | null>(null)
/** 已送出但還沒出現在快照裡的打卡，防止連點重複寫入。 */
const pendingChecks = new Set<string>()

const unsubTrip = watchTrip(db, tripId, (t) => {
  trip.value = t
  tripLoaded.value = true
})
const unsubDay = watchDay(db, tripId, date, (b) => {
  bundle.value = b
  if (viewingRouteId.value === null && b.day) viewingRouteId.value = b.day.adoptedRouteId
  for (const c of b.checkins) pendingChecks.delete(c.id)
})
const photos = ref<Photo[]>([])
const photosLoaded = ref(false)
const unsubPhotos = watchPhotos(db, tripId, date, (p) => {
  photos.value = p
  photosLoaded.value = true
})
// 鎖定狀態隨時間改變，定期更新「現在」。
const now = ref(new Date())
const timer = setInterval(() => { now.value = new Date() }, 30_000)
onUnmounted(() => {
  unsubTrip()
  unsubDay()
  unsubPhotos()
  window.removeEventListener('online', clearOfflineNotice)
  clearInterval(timer)
})

/** 離線且這天從沒下載過：快取裡沒有 day 文件。 */
const notDownloaded = computed(() => !!bundle.value && bundle.value.fromCache && !bundle.value.day)
const notFound = computed(() => tripLoaded.value && (!trip.value || (bundle.value !== null && !bundle.value.day)))
const ready = computed(() => !!trip.value && !!bundle.value?.day && viewingRouteId.value !== null)

function resolve(routeId: string): ResolvedStop[] {
  const b = bundle.value
  if (!b) return []
  // 剛開的分支可能還沒出現在快照中
  try { return resolveRouteStops(routeId, b.routes, b.stops) } catch { return [] }
}

const viewingResolved = computed(() => (viewingRouteId.value ? resolve(viewingRouteId.value) : []))
const rows = computed(() => stopRows(viewingResolved.value, bundle.value?.checkins ?? []))
const mainLocked = computed(() => !!bundle.value?.day && !canEditRoute(MAIN_ROUTE_ID, bundle.value.day, now.value))
const viewingEditable = computed(() =>
  !!bundle.value?.day && !!viewingRouteId.value && canEditRoute(viewingRouteId.value, bundle.value.day, now.value))
const adoptedRouteId = computed(() => bundle.value?.day?.adoptedRouteId ?? MAIN_ROUTE_ID)

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const dateLabel = computed(() => {
  const [y, m, d] = date.split('-').map(Number)
  return `${m}/${d} (${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`
})

function isOwnEditable(row: StopRow): boolean {
  return viewingEditable.value && !row.inherited
}
/** 分支從這站岔出；刪除或移動它會讓分支繼承的站點錯亂。 */
function forkPoint(row: StopRow): boolean {
  return isForkPoint(row.stop.id, bundle.value?.routes ?? [])
}
function canMove(i: number, delta: -1 | 1): boolean {
  const other = rows.value[i + delta]
  return !!other && !other.inherited && !forkPoint(rows.value[i]) && !forkPoint(other)
}

function toggleCheck(row: StopRow) {
  const { routeId, id } = row.stop
  const cid = checkinId(routeId, id)
  if (row.checkin) {
    if (!confirm('取消打卡？')) return
    pendingChecks.delete(cid)
    undoCheckIn(db, tripId, date, routeId, id)
    return
  }
  if (pendingChecks.has(cid) || !email.value) return
  pendingChecks.add(cid)
  checkIn(db, tripId, date, routeId, id, email.value)
}

function move(i: number, delta: -1 | 1) {
  const a = rows.value[i]
  const b = rows.value[i + delta]
  if (!b || b.inherited || a.inherited || forkPoint(a) || forkPoint(b)) return
  updateStop(db, tripId, date, a.stop.id, { order: b.stop.order })
  updateStop(db, tripId, date, b.stop.id, { order: a.stop.order })
}

function remove(row: StopRow) {
  if (forkPoint(row)) return
  if (!photosLoaded.value) {
    alert('照片資料載入中，請稍後再試')
    return
  }
  const guard = canDeleteStop(row.stop.id, photos.value)
  if (!guard.ok) {
    alert(guard.message)
    return
  }
  if (!confirm(`刪除「${row.stop.name}」？`)) return
  deleteStop(db, tripId, date, row.stop.routeId, row.stop.id)
}

function fork(sourceRouteId: string, afterStopId: string | null, drafts: StopDraft[], name: string): string {
  return forkRoute(db, tripId, date, { sourceRouteId, afterStopId, name, createdBy: email.value ?? '', drafts })
}

function forkHere(row: StopRow) {
  if (!viewingRouteId.value || !bundle.value) return
  const name = prompt('分支名稱', nextBranchName(bundle.value.routes))?.trim()
  if (!name) return
  const drafts = planFork(viewingResolved.value, row.stop.id)
  viewingRouteId.value = fork(viewingRouteId.value, row.stop.id, drafts, name)
}

/** 編輯器狀態：新增（可能要先開分支，按儲存才建立），或編輯某站。 */
type EditorState = PendingAdd | { kind: 'edit'; row: StopRow }
const editor = ref<EditorState | null>(null)

function plus() {
  const b = bundle.value
  if (!b || !viewingRouteId.value || !trip.value) return
  const action = plusAction({
    viewingRouteId: viewingRouteId.value,
    mainLocked: mainLocked.value,
    mainResolved: resolve(MAIN_ROUTE_ID),
    checkedStopIds: checkedStopIds(b.checkins),
  })
  const name = `臨時 ${formatInTimeZone(new Date(), trip.value.timeZone, 'HH:mm')}`
  editor.value = pendingAdd(action, resolve, name)
}

function saveEditor(fields: StopFields) {
  const e = editor.value
  if (!e) return
  const newStop = (order: number): StopDraft => ({ ...fields, order, lat: null, lng: null, candidateId: null, originStopId: null })
  if (e.kind === 'add') {
    addStop(db, tripId, date, e.routeId, newStop(e.order))
  } else if (e.kind === 'fork') {
    const newId = fork(e.sourceRouteId, e.afterStopId, e.drafts, e.name)
    addStop(db, tripId, date, newId, newStop(e.order))
    viewingRouteId.value = newId
  } else {
    updateStop(db, tripId, date, e.row.stop.id, fields)
  }
  editor.value = null
}

// ---- 照片 ----
const cover = computed(() => coverPhoto(photos.value, bundle.value?.day?.coverPhotoId ?? null))
const otherPhotos = computed(() => photosOfStop(photos.value, null))
/** 狀態訊息（上傳進度、錯誤）；空字串表示不顯示。 */
const photoMsg = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
let uploadStopId: string | null = null
const uploading = ref(false)

const OFFLINE_MSG = '需要連線才能上傳照片'
function clearOfflineNotice() {
  if (photoMsg.value === OFFLINE_MSG) photoMsg.value = ''
}
window.addEventListener('online', clearOfflineNotice)

function pickPhotos(stopId: string | null) {
  if (navigator.onLine === false) {
    photoMsg.value = OFFLINE_MSG
    return
  }
  if (uploading.value || !email.value) return
  uploadStopId = stopId
  photoMsg.value = ''
  fileInput.value?.click()
}

async function onFilesChosen(e: Event) {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (!files.length || !email.value) return
  const stopId = uploadStopId
  uploading.value = true
  let failed = 0
  for (let i = 0; i < files.length; i++) {
    photoMsg.value = uploadProgressText(i + 1, files.length)
    try {
      const blob = await compressImage(files[i])
      const driveFileId = await uploadPhotoFile({ tripId, date, blob, fileName: jpgFileName(files[i].name) })
      addPhotoDoc(db, tripId, date, { driveFileId, stopId, uploadedBy: email.value })
    } catch (err) {
      console.error('upload photo', err)
      failed++
    }
  }
  uploading.value = false
  photoMsg.value = uploadFailureText(failed)
}

/** 檢視器：哪一組照片（站點 id 或 null＝其他）與起始索引。 */
const viewer = ref<{ stopId: string | null; index: number } | null>(null)
const viewerPhotos = computed(() => (viewer.value ? photosOfStop(photos.value, viewer.value.stopId) : []))
// 最後一張被刪掉時檢視器會被 v-if 卸載，要一併清掉 viewer，以免之後加照片又自己打開。
watch(() => viewerPhotos.value.length, (n) => { if (n === 0) viewer.value = null })
function canDelete(p: Photo): boolean {
  return !!trip.value && !!email.value && canDeletePhoto(p, trip.value, email.value)
}
function setCover(p: Photo) {
  setCoverPhoto(db, tripId, date, p.id)
}
const deleting = ref(false)
async function removePhoto(p: Photo) {
  if (deleting.value) return
  if (!confirm('刪除這張照片？')) return
  deleting.value = true
  try {
    await deletePhotoFile({ tripId, date, photoId: p.id })
  } catch (err) {
    console.error('delete photo', err)
    alert('刪除失敗，請稍後再試')
    return
  } finally {
    deleting.value = false
  }
  if (bundle.value?.day?.coverPhotoId === p.id) setCoverPhoto(db, tripId, date, null)
  deletePhotoDoc(db, tripId, date, p.id)
}
</script>

<template>
  <main>
    <p><router-link :to="`/trip/${tripId}`">← 行程</router-link></p>
    <p v-if="notDownloaded">離線中，此日資料尚未下載</p>
    <p v-else-if="notFound">找不到此日期或沒有權限。</p>
    <p v-else-if="!ready">載入中…</p>
    <template v-else-if="bundle && bundle.day && trip && viewingRouteId">
      <p v-if="bundle.fromCache" class="banner offline">離線中，連線後會自動同步</p>
      <header class="head">
        <h1>{{ dateLabel }}</h1>
        <RouteSwitcher v-model="viewingRouteId" :routes="bundle.routes" :adopted-route-id="adoptedRouteId" />
      </header>
      <img v-if="cover" class="cover" loading="lazy" :src="driveThumbUrl(cover.driveFileId, 400)" alt="當天封面" />
      <DualClock :trip-zone="trip.timeZone" />
      <p v-if="viewingRouteId !== adoptedRouteId">
        <button class="adopt" @click="setAdoptedRoute(db, tripId, date, viewingRouteId)">改走這條</button>
      </p>
      <p v-if="mainLocked && viewingRouteId === MAIN_ROUTE_ID" class="banner locked">主線已鎖定，修改會建立分支</p>
      <ul class="stops">
        <StopItem
          v-for="(row, i) in rows" :key="row.stop.id"
          :row="row" :date="date" :time-zone="trip.timeZone" :editable="isOwnEditable(row)"
          :can-move-up="canMove(i, -1)" :can-move-down="canMove(i, 1)" :fork-point="forkPoint(row)"
          @toggle-check="toggleCheck(row)" @edit="editor = { kind: 'edit', row }"
          @move-up="move(i, -1)" @move-down="move(i, 1)" @remove="remove(row)" @fork="forkHere(row)"
          :photos="photosOfStop(photos, row.stop.id)" @add-photo="pickPhotos(row.stop.id)"
          @open-photo="(index) => (viewer = { stopId: row.stop.id, index })"
        />
      </ul>
      <p v-if="rows.length === 0" class="empty">還沒有站點，按 ＋ 新增。</p>
      <section class="others">
        <h2>當天其他照片</h2>
        <PhotoStrip :photos="otherPhotos" @open="(index) => (viewer = { stopId: null, index })" />
        <button v-if="photosEnabled()" class="addphoto" :disabled="uploading" @click="pickPhotos(null)">＋ 加照片</button>
      </section>
      <p v-if="photoMsg" class="banner photomsg" role="status">{{ photoMsg }}</p>
      <input ref="fileInput" type="file" accept="image/*" multiple hidden @change="onFilesChosen" />
      <PhotoViewer
        v-if="viewer && viewerPhotos.length" :photos="viewerPhotos" :start-index="viewer.index"
        :can-delete="(p) => photosEnabled() && canDelete(p)" :busy="deleting" :cover-id="cover?.id ?? null"
        @close="viewer = null" @delete="removePhoto" @set-cover="setCover"
      />
      <button class="plus" aria-label="新增站點" @click="plus">＋</button>
      <StopEditor
        v-if="editor" :key="editor.kind === 'edit' ? editor.row.stop.id : 'new'"
        :initial="editor.kind === 'edit' ? editor.row.stop : undefined"
        @save="saveEditor" @cancel="editor = null"
      />
    </template>
  </main>
</template>

<style scoped>
main { padding: 1rem 1rem 6rem; max-width: 32rem; margin: 0 auto; }
.head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
.head h1 { font-size: 1.3rem; margin: 0.5rem 0; }
.banner { padding: 0.5rem 0.75rem; border-radius: 8px; font-size: 0.9rem; }
.offline { background: #fff3cd; }
.locked { background: #e8eaf6; }
.adopt { font-size: 1rem; padding: 0.5rem 1rem; }
.stops { list-style: none; padding: 0; margin: 0; }
.cover { width: 100%; max-height: 10rem; object-fit: cover; border-radius: 8px; background: #eee; display: block; }
.others h2 { font-size: 1rem; margin: 1.25rem 0 0.25rem; }
.addphoto { font-size: 1rem; padding: 0.6rem 1rem; margin-top: 0.4rem; }
.photomsg { background: #e3f2fd; position: sticky; bottom: 5.5rem; margin-right: 4.5rem; }
.empty { color: #666; }
.plus {
  position: fixed; right: 1.25rem; bottom: 1.5rem; width: 3.5rem; height: 3.5rem; border-radius: 50%;
  border: none; background: #1a73e8; color: #fff; font-size: 1.8rem; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3); z-index: 50;
}
</style>
