import {
  collection, deleteDoc, doc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where,
  writeBatch, type DocumentData, type DocumentSnapshot, type Firestore, type QueryDocumentSnapshot,
  type SnapshotOptions, type Unsubscribe,
} from 'firebase/firestore'
import { checkinId } from '../domain/routes'
import type { Checkin, Day, Route, Stop, StopDraft } from '../domain/types'
import { normalizeEmail } from './trips'
import { reportWrite } from './writes'

export interface DayBundle { day: Day | null; routes: Route[]; stops: Stop[]; checkins: Checkin[]; fromCache: boolean }

/** 離線寫入的 serverTimestamp 先用本機估計值，打卡才有時間可顯示。 */
const READ: SnapshotOptions = { serverTimestamps: 'estimate' }

function dayRef(db: Firestore, tripId: string, date: string) {
  return doc(db, 'trips', tripId, 'days', date)
}

function toDay(snap: DocumentSnapshot): Day | null {
  const d = snap.data(READ)
  if (!d) return null
  return { date: snap.id, adoptedRouteId: d.adoptedRouteId, lockAt: d.lockAt.toDate() }
}

function toRoute(snap: QueryDocumentSnapshot): Route {
  const d = snap.data(READ)
  return {
    id: snap.id, type: d.type, name: d.name, parentRouteId: d.parentRouteId ?? null,
    forkAfterStopId: d.forkAfterStopId ?? null, createdBy: d.createdBy, createdAt: d.createdAt.toDate(),
  }
}

function toStop(snap: QueryDocumentSnapshot): Stop {
  const d = snap.data(READ)
  return {
    id: snap.id, routeId: d.routeId, order: d.order, name: d.name, plannedTime: d.plannedTime ?? null,
    note: d.note ?? '', lat: d.lat ?? null, lng: d.lng ?? null, candidateId: d.candidateId ?? null,
  }
}

function toCheckin(snap: QueryDocumentSnapshot): Checkin {
  const d = snap.data(READ)
  return { id: snap.id, routeId: d.routeId, stopId: d.stopId, userEmail: d.userEmail, time: d.time.toDate() }
}

/** 監聽 day 與 routes、stops、checkins；四者都收到第一次快照後才開始回呼。 */
export function watchDay(db: Firestore, tripId: string, date: string, cb: (b: DayBundle) => void): Unsubscribe {
  const ref = dayRef(db, tripId, date)
  let day: Day | null | undefined
  let routes: Route[] | undefined
  let stops: Stop[] | undefined
  let checkins: Checkin[] | undefined
  let fromCache = false
  const emit = () => {
    if (day === undefined || !routes || !stops || !checkins) return
    cb({ day, routes, stops, checkins, fromCache })
  }
  // stops 帶 includeMetadataChanges，fromCache 在連線狀態切換時才會更新。
  const list = <T>(name: string, map: (s: QueryDocumentSnapshot<DocumentData>) => T, set: (v: T[]) => void,
    onMeta?: (cache: boolean) => void) =>
    onSnapshot(collection(ref, name), { includeMetadataChanges: onMeta !== undefined }, (snap) => {
      set(snap.docs.map(map))
      onMeta?.(snap.metadata.fromCache)
      emit()
    })
  const unsubs = [
    onSnapshot(ref, (snap) => { day = toDay(snap); emit() }),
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

/** 刪除站點與所有指向它的打卡（分支上的繼承站點也可能被打卡，故依 stopId 查詢）。 */
export function deleteStop(db: Firestore, tripId: string, date: string, stopId: string): void {
  const ref = dayRef(db, tripId, date)
  const run = async () => {
    const checkins = await getDocs(query(collection(ref, 'checkins'), where('stopId', '==', stopId)))
    const batch = writeBatch(db)
    batch.delete(doc(ref, 'stops', stopId))
    for (const c of checkins.docs) batch.delete(c.ref)
    await batch.commit()
  }
  reportWrite(run(), 'deleteStop')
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
    setDoc(ref, { routeId, stopId, userEmail: normalizeEmail(userEmail), time: serverTimestamp() }),
    'checkIn',
  )
}

export function undoCheckIn(db: Firestore, tripId: string, date: string, routeId: string, stopId: string): void {
  reportWrite(deleteDoc(doc(dayRef(db, tripId, date), 'checkins', checkinId(routeId, stopId))), 'undoCheckIn')
}
