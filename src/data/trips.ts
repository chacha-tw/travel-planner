import {
  Timestamp, collection, doc, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch,
  type DocumentSnapshot, type Firestore, type Unsubscribe,
} from 'firebase/firestore'
import { dayLockAt, tripDates } from '../domain/time'
import { MAIN_ROUTE_ID, type Trip } from '../domain/types'
import { reportWrite } from './writes'

export function normalizeEmail(e: string): string {
  return e.trim().toLowerCase()
}

/** 正規化、去掉空字串、去重，owner 一定在第一位。 */
function normalizeMembers(ownerEmail: string, emails: string[]): string[] {
  return [...new Set([ownerEmail, ...emails].map(normalizeEmail).filter((e) => e !== ''))]
}

/**
 * 每批最多幾天。規則對 day 與 routes/main 的建立各做一次 getAfter(trip)，
 * 批次寫入最多允許 20 次文件存取（快取不保證），所以每批 10 天 = 20 筆寫入、最多 20 次存取。
 */
const DAYS_PER_BATCH = 10

function toTrip(snap: DocumentSnapshot): Trip {
  const d = snap.data()!
  return {
    id: snap.id, name: d.name, startDate: d.startDate, endDate: d.endDate, timeZone: d.timeZone,
    ownerEmail: d.ownerEmail, memberEmails: d.memberEmails,
    calendarId: d.calendarId ?? null, driveFolderId: d.driveFolderId ?? null,
  }
}

export function createTrip(
  db: Firestore,
  input: { name: string; startDate: string; endDate: string; timeZone: string; memberEmails: string[] },
  ownerEmail: string,
): string {
  const owner = normalizeEmail(ownerEmail)
  const dates = tripDates(input.startDate, input.endDate)
  const tripRef = doc(collection(db, 'trips'))
  // trip 先單獨一批（規則只做 1 次 exists(admins)），days 再分批；SDK 依序送出寫入。
  const tripBatch = writeBatch(db)
  tripBatch.set(tripRef, {
    name: input.name, startDate: input.startDate, endDate: input.endDate, timeZone: input.timeZone,
    ownerEmail: owner, memberEmails: normalizeMembers(owner, input.memberEmails),
    calendarId: null, driveFolderId: null,
  })
  reportWrite(tripBatch.commit(), 'createTrip')
  for (let i = 0; i < dates.length; i += DAYS_PER_BATCH) {
    const batch = writeBatch(db)
    for (const date of dates.slice(i, i + DAYS_PER_BATCH)) {
      const dayRef = doc(tripRef, 'days', date)
      batch.set(dayRef, {
        adoptedRouteId: MAIN_ROUTE_ID,
        lockAt: Timestamp.fromDate(dayLockAt(date, input.timeZone)),
      })
      batch.set(doc(dayRef, 'routes', MAIN_ROUTE_ID), {
        type: 'main', name: '主線', parentRouteId: null, forkAfterStopId: null,
        createdBy: owner, createdAt: serverTimestamp(),
      })
    }
    reportWrite(batch.commit(), 'createTrip days')
  }
  return tripRef.id
}

export function watchMyTrips(db: Firestore, email: string, cb: (trips: Trip[]) => void): Unsubscribe {
  const q = query(collection(db, 'trips'), where('memberEmails', 'array-contains', normalizeEmail(email)))
  return onSnapshot(q, (snap) => cb(snap.docs.map(toTrip)), () => cb([]))
}

export function watchTrip(db: Firestore, tripId: string, cb: (trip: Trip | null) => void): Unsubscribe {
  return onSnapshot(
    doc(db, 'trips', tripId),
    (snap) => cb(snap.exists() ? toTrip(snap) : null),
    () => cb(null), // permission-denied 等錯誤：視同找不到，避免畫面卡在載入中
  )
}

export function setMembers(db: Firestore, tripId: string, ownerEmail: string, emails: string[]): void {
  reportWrite(
    updateDoc(doc(db, 'trips', tripId), { memberEmails: normalizeMembers(ownerEmail, emails) }),
    'setMembers',
  )
}
