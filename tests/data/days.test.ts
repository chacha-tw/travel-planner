/// <reference types="node" />
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'
import {
  collection, disableNetwork, doc, enableNetwork, getDoc, getDocs, waitForPendingWrites, type Firestore,
} from 'firebase/firestore'
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import { connectFirestoreEmulator, initializeFirestore, memoryLocalCache, memoryLruGarbageCollector } from 'firebase/firestore'
import { dbAs, seedAdmin, setupEnv } from '../helpers/emulator'
import { createTrip } from '../../src/data/trips'
import {
  addStop, checkIn, deleteStop, forkRoute, prefetchTrip, setAdoptedRoute, undoCheckIn, watchDay, type DayBundle,
} from '../../src/data/days'
import { onWriteError } from '../../src/data/writes'
import type { StopDraft } from '../../src/domain/types'

const OWNER = 'owner@x.com'
const MEMBER = 'friend@x.com'
// 未來日期，主線尚未鎖定。
const DATE = '2027-05-12'
const input = {
  name: 'Tokyo', startDate: DATE, endDate: '2027-05-13', timeZone: 'Asia/Tokyo', memberEmails: [MEMBER],
}
const draft = (name: string, order: number): StopDraft => ({
  order, name, plannedTime: null, note: '', lat: null, lng: null, candidateId: null, originStopId: null,
})

let env: RulesTestEnvironment
let db: Firestore
let tripId: string

/** 等到 watchDay 回呼的 bundle 符合條件。 */
function waitBundle(d: Firestore, pred: (b: DayBundle) => boolean): Promise<DayBundle> {
  return new Promise((resolve) => {
    let done = false
    let unsub: (() => void) | null = null
    unsub = watchDay(d, tripId, DATE, (b) => {
      if (done || !pred(b)) return
      done = true
      if (unsub) unsub(); else queueMicrotask(() => unsub?.())
      resolve(b)
    })
  })
}

/** 與正式版的持久化快取一樣：沒有監聽的文件也留在快取裡（預設的記憶體快取會立即回收）。以 OWNER 登入。 */
function lruDb(app: FirebaseApp): Firestore {
  const d = initializeFirestore(app, { localCache: memoryLocalCache({ garbageCollector: memoryLruGarbageCollector() }) })
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':')
  connectFirestoreEmulator(d, host, Number(port), { mockUserToken: { sub: OWNER, email: OWNER, email_verified: true } })
  return d
}

/** 呼叫須在 50ms 內返回（寫入不等待伺服器）。 */
function timed<T>(f: () => T): T {
  const t0 = performance.now()
  const r = f()
  expect(performance.now() - t0).toBeLessThan(50)
  return r
}

/**
 * 模擬器在 disableNetwork 斷掉 listen stream 之後，同一 project 下一次 clearFirestore 會回 500，
 * 所以離線測試在獨立的 project 中執行。
 */
async function withOfflineEnv(fn: () => Promise<void>): Promise<void> {
  const offlineEnv = await setupEnv()
  try {
    await seedAdmin(offlineEnv, OWNER)
    db = dbAs(offlineEnv, OWNER)
    tripId = createTrip(db, input, OWNER)
    await waitForPendingWrites(db)
    await fn()
  } finally {
    await offlineEnv.cleanup()
  }
}

beforeAll(async () => { env = await setupEnv() })
afterAll(async () => { await env.cleanup() })
beforeEach(async () => {
  await env.clearFirestore()
  await seedAdmin(env, OWNER)
  db = dbAs(env, OWNER)
  tripId = createTrip(db, input, OWNER)
  await waitForPendingWrites(db)
})

describe('day data layer', () => {
  it('addStop then watchDay sees it', async () => {
    const stopId = addStop(db, tripId, DATE, 'main', draft('Senso-ji', 1))
    const b = await waitBundle(db, (x) => x.stops.length === 1)
    expect(b.day?.adoptedRouteId).toBe('main')
    expect(b.routes.map((r) => r.id)).toEqual(['main'])
    expect(b.stops[0]).toMatchObject({ id: stopId, routeId: 'main', name: 'Senso-ji', order: 1 })
  })

  it('forkRoute writes route and copied stops', async () => {
    addStop(db, tripId, DATE, 'main', draft('A', 1))
    const b = addStop(db, tripId, DATE, 'main', draft('B', 2))
    addStop(db, tripId, DATE, 'main', draft('C', 3))
    await waitForPendingWrites(db)

    const routeId = forkRoute(db, tripId, DATE, {
      sourceRouteId: 'main', afterStopId: b, name: '雨天備案', createdBy: OWNER, drafts: [{ ...draft('C', 1), originStopId: 'C-origin' }],
    })
    await waitForPendingWrites(db)

    const bundle = await waitBundle(db, (x) => x.routes.length === 2)
    const route = bundle.routes.find((r) => r.id === routeId)!
    expect(route).toMatchObject({
      type: 'branch', name: '雨天備案', parentRouteId: 'main', forkAfterStopId: b, createdBy: OWNER,
    })
    expect(route.createdAt).toBeInstanceOf(Date)
    const own = bundle.stops.filter((s) => s.routeId === routeId)
    expect(own).toHaveLength(1)
    expect(own[0]).toMatchObject({ name: 'C', order: 1, originStopId: 'C-origin' })
  })

  it('setAdoptedRoute updates day', async () => {
    const routeId = forkRoute(db, tripId, DATE, {
      sourceRouteId: 'main', afterStopId: null, name: 'B', createdBy: OWNER, drafts: [],
    })
    setAdoptedRoute(db, tripId, DATE, routeId)
    await waitForPendingWrites(db)

    const day = await getDoc(doc(db, 'trips', tripId, 'days', DATE))
    expect(day.data()?.adoptedRouteId).toBe(routeId)
  })

  it('checkIn and undoCheckIn', async () => {
    const stopId = addStop(db, tripId, DATE, 'main', draft('A', 1))
    checkIn(db, tripId, DATE, 'main', stopId, OWNER)
    await waitForPendingWrites(db)

    const b = await waitBundle(db, (x) => x.checkins.length === 1)
    expect(b.checkins[0]).toMatchObject({ id: `main_${stopId}`, routeId: 'main', stopId, userEmail: OWNER })
    expect(b.checkins[0].time).toBeInstanceOf(Date)

    undoCheckIn(db, tripId, DATE, 'main', stopId)
    await waitForPendingWrites(db)
    const after = await getDocs(collection(db, 'trips', tripId, 'days', DATE, 'checkins'))
    expect(after.size).toBe(0)
  })

  it('offline writes resolve immediately', () => withOfflineEnv(async () => {
    const errors: string[] = []
    const off = onWriteError((label) => { errors.push(label) })
    const stopId = addStop(db, tripId, DATE, 'main', draft('A', 1))
    await waitBundle(db, (x) => x.stops.length === 1 && !x.fromCache)

    const seen: DayBundle[] = []
    const unsub = watchDay(db, tripId, DATE, (b) => { seen.push(b) })
    let calledAt = 0
    try {
      await disableNetwork(db)
      calledAt = Date.now()
      timed(() => checkIn(db, tripId, DATE, 'main', stopId, OWNER))
      const newStop = timed(() => addStop(db, tripId, DATE, 'main', draft('B', 2)))
      const routeId = timed(() => forkRoute(db, tripId, DATE, {
        sourceRouteId: 'main', afterStopId: stopId, name: 'X', createdBy: OWNER, drafts: [draft('B', 1)],
      }))

      const hasAll = (b: DayBundle) => b.fromCache
        && b.checkins.some((c) => c.stopId === stopId && c.time instanceof Date)
        && b.stops.some((s) => s.id === newStop)
        && b.routes.some((r) => r.id === routeId)
        && b.stops.some((s) => s.routeId === routeId)
      await expect.poll(() => seen.some(hasAll)).toBe(true)
      // 離線一段時間後才同步：打卡時間必須是呼叫當下的用戶端時間，而不是同步時間。
      await new Promise((r) => setTimeout(r, 1500))
    } finally {
      unsub()
      await enableNetwork(db)
    }
    await waitForPendingWrites(db)
    off()
    expect(errors).toEqual([])
    const stored = await getDoc(doc(db, 'trips', tripId, 'days', DATE, 'checkins', `main_${stopId}`))
    const t = stored.data()?.time.toDate().getTime()
    expect(t).toBeGreaterThanOrEqual(calledAt)
    expect(t).toBeLessThan(calledAt + 500)
  }))

  it('deleteStop works offline', () => withOfflineEnv(async () => {
    const stopId = addStop(db, tripId, DATE, 'main', draft('A', 1))
    const keep = addStop(db, tripId, DATE, 'main', draft('B', 2))
    checkIn(db, tripId, DATE, 'main', stopId, OWNER)
    checkIn(db, tripId, DATE, 'main', keep, OWNER)
    await waitForPendingWrites(db)

    const seen: DayBundle[] = []
    const unsub = watchDay(db, tripId, DATE, (b) => { seen.push(b) })
    try {
      await expect.poll(() => seen.some((b) => b.checkins.length === 2)).toBe(true)
      await disableNetwork(db)
      timed(() => deleteStop(db, tripId, DATE, 'main', stopId))
      await expect.poll(() => seen.some((b) => b.fromCache
        && b.stops.map((s) => s.id).join() === keep
        && b.checkins.map((c) => c.stopId).join() === keep)).toBe(true)
    } finally {
      unsub()
      await enableNetwork(db)
    }
    await waitForPendingWrites(db)
    const day = doc(db, 'trips', tripId, 'days', DATE)
    const [stops, checkins] = await Promise.all([
      getDocs(collection(day, 'stops')), getDocs(collection(day, 'checkins')),
    ])
    expect([stops.docs.map((d) => d.id), checkins.docs.map((d) => d.data().stopId)]).toEqual([[keep], [keep]])
  }))

  it('second checkin is rejected without throwing', async () => {
    const stopId = addStop(db, tripId, DATE, 'main', draft('A', 1))
    await waitForPendingWrites(db)
    const db2 = dbAs(env, MEMBER)

    const unhandled: unknown[] = []
    const onUnhandled = (r: unknown) => { unhandled.push(r) }
    process.on('unhandledRejection', onUnhandled)
    const labels: string[] = []
    const off = onWriteError((label) => { labels.push(label) })
    try {
      expect(() => checkIn(db, tripId, DATE, 'main', stopId, OWNER)).not.toThrow()
      await waitForPendingWrites(db)
      expect(() => checkIn(db2, tripId, DATE, 'main', stopId, MEMBER)).not.toThrow()
      await waitForPendingWrites(db2)
      await new Promise((r) => setTimeout(r, 20))

      const all = await getDocs(collection(db, 'trips', tripId, 'days', DATE, 'checkins'))
      expect(all.docs.map((d) => d.data().userEmail)).toEqual([OWNER])
      expect(labels).toEqual(['checkIn'])
      expect(unhandled).toEqual([])
    } finally {
      off()
      process.off('unhandledRejection', onUnhandled)
    }
  })

  it('deleteStop removes its checkin', async () => {
    const stopId = addStop(db, tripId, DATE, 'main', draft('A', 1))
    const keep = addStop(db, tripId, DATE, 'main', draft('B', 2))
    checkIn(db, tripId, DATE, 'main', stopId, OWNER)
    checkIn(db, tripId, DATE, 'main', keep, OWNER)
    await waitForPendingWrites(db)

    deleteStop(db, tripId, DATE, 'main', stopId)
    await expect.poll(async () => {
      await waitForPendingWrites(db)
      const day = doc(db, 'trips', tripId, 'days', DATE)
      const [stops, checkins] = await Promise.all([
        getDocs(collection(day, 'stops')), getDocs(collection(day, 'checkins')),
      ])
      return [stops.docs.map((d) => d.id), checkins.docs.map((d) => d.data().stopId)]
    }).toEqual([[keep], [keep]])
  })

  it('watchDay delivers a not-found bundle when a listener is denied', async () => {
    const errors: unknown[] = []
    const origError = console.error
    console.error = (...a: unknown[]) => { errors.push(a) }
    try {
      const b = await new Promise<DayBundle>((resolve) => {
        const unsub = watchDay(dbAs(env, 'stranger@x.com'), tripId, DATE, (x) => { queueMicrotask(unsub); resolve(x) })
      })
      expect(b).toMatchObject({ day: null, fromCache: false })
      expect(errors.length).toBeGreaterThan(0)
    } finally {
      console.error = origError
    }
  })

  it('prefetchTrip right after createTrip waits for the trip to reach the server', async () => {
    const app = initializeApp({ projectId: env.projectId }, `prefetch-new-${env.projectId}`)
    const errors: unknown[] = []
    const origError = console.error
    console.error = (...a: unknown[]) => { errors.push(a) }
    try {
      const fresh = lruDb(app)
      const id = createTrip(fresh, input, OWNER)
      await prefetchTrip(fresh, id, [DATE, input.endDate])
      expect(errors).toEqual([])
    } finally {
      console.error = origError
      await deleteApp(app)
    }
  })

  it('prefetchTrip caches every day so watchDay works offline', async () => {
    const offlineEnv = await setupEnv()
    const app = initializeApp({ projectId: offlineEnv.projectId }, `prefetch-${offlineEnv.projectId}`)
    try {
      await seedAdmin(offlineEnv, OWNER)
      const owner = dbAs(offlineEnv, OWNER)
      const id = createTrip(owner, input, OWNER)
      const stopId = addStop(owner, id, DATE, 'main', draft('A', 1))
      checkIn(owner, id, DATE, 'main', stopId, OWNER)
      await waitForPendingWrites(owner)

      const fresh = lruDb(app)
      const dates = [DATE, input.endDate]
      await prefetchTrip(fresh, id, dates)
      await disableNetwork(fresh)

      for (const date of dates) {
        const b = await new Promise<DayBundle>((resolve) => {
          const unsub = watchDay(fresh, id, date, (x) => { queueMicrotask(unsub); resolve(x) })
        })
        expect(b.fromCache).toBe(true)
        expect(b.day?.adoptedRouteId).toBe('main')
        expect(b.routes.map((r) => r.id)).toEqual(['main'])
        if (date === DATE) {
          expect(b.stops.map((s) => s.id)).toEqual([stopId])
          expect(b.checkins.map((c) => c.stopId)).toEqual([stopId])
        }
      }
    } finally {
      await deleteApp(app)
      await offlineEnv.cleanup()
    }
  })
})
