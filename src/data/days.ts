import {
  Timestamp, collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, serverTimestamp, setDoc, updateDoc,
  waitForPendingWrites, writeBatch, type DocumentData, type DocumentSnapshot, type Firestore, type QueryDocumentSnapshot,
  type SnapshotOptions, type Unsubscribe,
} from 'firebase/firestore'
import { checkinId } from '../domain/routes'
import type { Checkin, Day, Route, Stop, StopDraft } from '../domain/types'
import { normalizeEmail } from './trips'
import { reportWrite } from './writes'

export interface DayBundle { day: Day | null; routes: Route[]; stops: Stop[]; checkins: Checkin[]; fromCache: boolean }

/** 離線寫入的 serverTimestamp（如 route.createdAt）先用本機估計值，不會是 null。 */
const READ: SnapshotOptions = { serverTimestamps: 'estimate' }

function dayRef(db: Firestore, tripId: string, date: string) {
  return doc(db, 'trips', tripId, 'days', date)
}

export function toDay(snap: DocumentSnapshot): Day | null {
  const d = snap.data(READ)
  if (!d) return null
  return { date: snap.id, adoptedRouteId: d.adoptedRouteId, lockAt: d.lockAt.toDate(),
    coverPhotoId: d.coverPhotoId ?? null }
}

export function toRoute(snap: QueryDocumentSnapshot): Route {
  const d = snap.data(READ)
  return {
    id: snap.id, type: d.type, name: d.name, parentRouteId: d.parentRouteId ?? null,
    forkAfterStopId: d.forkAfterStopId ?? null, createdBy: d.createdBy, createdAt: d.createdAt.toDate(),
  }
}

export function toStop(snap: QueryDocumentSnapshot): Stop {
  const d = snap.data(READ)
  return {
    id: snap.id, routeId: d.routeId, order: d.order, name: d.name, plannedTime: d.plannedTime ?? null,
    note: d.note ?? '', lat: d.lat ?? null, lng: d.lng ?? null, candidateId: d.candidateId ?? null,
    originStopId: d.originStopId ?? null,
  }
}

export function toCheckin(snap: QueryDocumentSnapshot): Checkin {
  const d = snap.data(READ)
  return { id: snap.id, routeId: d.routeId, stopId: d.stopId, userEmail: d.userEmail, time: d.time.toDate() }
}

const SUBCOLLECTIONS = ['routes', 'stops', 'checkins', 'photos'] as const

/**
 * 監聽 day 與 routes、stops、checkins；四者都收到第一次快照後才開始回呼。
 * 任一監聽出錯（例如沒有權限）就回呼一次 day: null（視同找不到），之後不再回呼。
 */
export function watchDay(db: Firestore, tripId: string, date: string, cb: (b: DayBundle) => void): Unsubscribe {
  const ref = dayRef(db, tripId, date)
  let day: Day | null | undefined
  let routes: Route[] | undefined
  let stops: Stop[] | undefined
  let checkins: Checkin[] | undefined
  let fromCache = false
  let failed = false
  const emit = () => {
    if (failed || day === undefined || !routes || !stops || !checkins) return
    cb({ day, routes, stops, checkins, fromCache })
  }
  const fail = (what: string) => (err: unknown) => {
    console.error(`watchDay ${what}`, err)
    if (failed) return
    failed = true
    cb({ day: null, routes: routes ?? [], stops: stops ?? [], checkins: checkins ?? [], fromCache: false })
  }
  // stops 帶 includeMetadataChanges，fromCache 在連線狀態切換時才會更新。
  const list = <T>(name: string, map: (s: QueryDocumentSnapshot<DocumentData>) => T, set: (v: T[]) => void,
    onMeta?: (cache: boolean) => void) =>
    onSnapshot(collection(ref, name), { includeMetadataChanges: onMeta !== undefined }, (snap) => {
      set(snap.docs.map(map))
      onMeta?.(snap.metadata.fromCache)
      emit()
    }, fail(name))
  const unsubs = [
    onSnapshot(ref, (snap) => { day = toDay(snap); emit() }, fail('day')),
    list('routes', toRoute, (v) => { routes = v }),
    list('stops', toStop, (v) => { stops = v }, (c) => { fromCache = c }),
    list('checkins', toCheckin, (v) => { checkins = v }),
  ]
  return () => { for (const u of unsubs) u() }
}

export function addStop(db: Firestore, tripId: string, date: string, routeId: string, draft: StopDraft): string {
  const ref = doc(collection(dayRef(db, tripId, date), 'stops'))
  reportWrite(setDoc(ref, { ...draft, routeId }), 'addStop')
  return ref.id
}

export function updateStop(
  db: Firestore, tripId: string, date: string, stopId: string,
  patch: Partial<Pick<Stop, 'name' | 'plannedTime' | 'note' | 'order'>>,
): void {
  reportWrite(updateDoc(doc(dayRef(db, tripId, date), 'stops', stopId), patch), 'updateStop')
}

/**
 * 刪除站點與它的打卡；routeId 是站點本身的 routeId（繼承的站點沿用原路線的打卡 id）。
 * 不讀取，離線也能立即寫入；刪除不存在的打卡文件無妨。
 */
export function deleteStop(db: Firestore, tripId: string, date: string, routeId: string, stopId: string): void {
  const ref = dayRef(db, tripId, date)
  const batch = writeBatch(db)
  batch.delete(doc(ref, 'stops', stopId))
  batch.delete(doc(ref, 'checkins', checkinId(routeId, stopId)))
  reportWrite(batch.commit(), 'deleteStop')
}

export function forkRoute(
  db: Firestore, tripId: string, date: string,
  a: { sourceRouteId: string; afterStopId: string | null; name: string; createdBy: string; drafts: StopDraft[] },
): string {
  const ref = dayRef(db, tripId, date)
  const routeRef = doc(collection(ref, 'routes'))
  const batch = writeBatch(db)
  batch.set(routeRef, {
    type: 'branch', name: a.name, parentRouteId: a.sourceRouteId, forkAfterStopId: a.afterStopId,
    createdBy: normalizeEmail(a.createdBy), createdAt: serverTimestamp(),
  })
  for (const draft of a.drafts) {
    batch.set(doc(collection(ref, 'stops')), { ...draft, routeId: routeRef.id })
  }
  reportWrite(batch.commit(), 'forkRoute')
  return routeRef.id
}

export function setAdoptedRoute(db: Firestore, tripId: string, date: string, routeId: string): void {
  reportWrite(updateDoc(dayRef(db, tripId, date), { adoptedRouteId: routeId }), 'setAdoptedRoute')
}

export function checkIn(
  db: Firestore, tripId: string, date: string, routeId: string, stopId: string, userEmail: string,
): void {
  const ref = doc(dayRef(db, tripId, date), 'checkins', checkinId(routeId, stopId))
  reportWrite(
    // 用戶端時間：離線打卡同步後仍保留實際打卡的時刻。
    setDoc(ref, { routeId, stopId, userEmail: normalizeEmail(userEmail), time: Timestamp.fromDate(new Date()) }),
    'checkIn',
  )
}

export function undoCheckIn(db: Firestore, tripId: string, date: string, routeId: string, stopId: string): void {
  reportWrite(deleteDoc(doc(dayRef(db, tripId, date), 'checkins', checkinId(routeId, stopId))), 'undoCheckIn')
}

/**
 * 連線時把整趟旅程每一天（day 與 routes、stops、checkins）讀進持久化快取，
 * 之後離線打開沒看過的日子也有資料。不阻擋畫面；失敗只記錄，回傳的 Promise 不會 reject。
 */
export async function prefetchTrip(db: Firestore, tripId: string, dates: string[]): Promise<void> {
  // 剛建立的旅程還沒寫到伺服器前，讀取會被規則拒絕（伺服器上還不是成員）。
  try {
    await waitForPendingWrites(db)
  } catch (err) {
    console.error('prefetchTrip', err)
    return
  }
  await Promise.all(dates.map(async (date) => {
    const ref = dayRef(db, tripId, date)
    try {
      await Promise.all([getDoc(ref), ...SUBCOLLECTIONS.map((name) => getDocs(collection(ref, name)))])
    } catch (err) {
      console.error(`prefetchTrip ${date}`, err)
    }
  }))
}
