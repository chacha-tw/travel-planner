/// <reference types="node" />
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, setDoc, waitForPendingWrites, type Firestore } from 'firebase/firestore'
import { dbAs, seedAdmin, setupEnv } from '../helpers/emulator'
import { createTrip, setMembers, watchMyTrips, watchTrip } from '../../src/data/trips'
import { onWriteError, reportWrite } from '../../src/data/writes'
import { dayLockAt } from '../../src/domain/time'
import type { Trip } from '../../src/domain/types'

const OWNER = 'owner@x.com'
const input = (memberEmails: string[] = []) => ({
  name: 'Tokyo', startDate: '2026-05-12', endDate: '2026-05-14', timeZone: 'Asia/Tokyo', memberEmails,
})

let env: RulesTestEnvironment
let db: Firestore

beforeAll(async () => { env = await setupEnv() })
afterAll(async () => { await env.cleanup() })
beforeEach(async () => {
  await env.clearFirestore()
  await seedAdmin(env, OWNER)
  db = dbAs(env, OWNER)
})

describe('trips data layer', () => {
  it('createTrip creates days and main routes', async () => {
    const tripId = createTrip(db, input(), OWNER)
    await waitForPendingWrites(db)

    const days = await getDocs(collection(db, 'trips', tripId, 'days'))
    expect(days.docs.map((d) => d.id)).toEqual(['2026-05-12', '2026-05-13', '2026-05-14'])
    for (const d of days.docs) {
      expect(d.data().adoptedRouteId).toBe('main')
      expect(d.data().lockAt.toDate()).toEqual(dayLockAt(d.id, 'Asia/Tokyo'))
      const main = await getDoc(doc(db, 'trips', tripId, 'days', d.id, 'routes', 'main'))
      expect(main.exists()).toBe(true)
      expect(main.data()?.type).toBe('main')
    }
  })

  it('member emails are lowercased', async () => {
    const tripId = createTrip(db, input([' Friend@Gmail.com ']), OWNER)
    await waitForPendingWrites(db)

    const trip = await getDoc(doc(db, 'trips', tripId))
    expect(trip.data()?.memberEmails).toEqual(['owner@x.com', 'friend@gmail.com'])

    const seen = await new Promise<Trip[]>((resolve) => {
      const unsub = watchMyTrips(dbAs(env, 'friend@gmail.com'), 'friend@gmail.com', (trips) => {
        if (trips.length > 0) { unsub(); resolve(trips) }
      })
    })
    expect(seen.map((t) => t.id)).toEqual([tripId])
  })

  it('watchTrip yields null for a non-member instead of hanging', async () => {
    const tripId = createTrip(db, input(), OWNER)
    await waitForPendingWrites(db)
    const result = await new Promise<Trip | null>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), 5000)
      const unsub = watchTrip(dbAs(env, 'stranger@x.com'), tripId, (trip) => { clearTimeout(t); unsub(); resolve(trip) })
    })
    expect(result).toBeNull()
  })

  it('watchTrip delivers a trip that is created after the listener starts', async () => {
    const tripId = 'late-trip'
    const seen: (Trip | null)[] = []
    const result = new Promise<Trip>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timeout; saw ${JSON.stringify(seen)}`)), 5000)
      const unsub = watchTrip(dbAs(env, 'friend@gmail.com'), tripId, (trip) => {
        seen.push(trip)
        if (trip) { clearTimeout(t); unsub(); resolve(trip) }
      })
    })
    await new Promise((r) => setTimeout(r, 500))
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, 'trips', tripId), {
        name: 'Late', startDate: '2026-05-12', endDate: '2026-05-12', timeZone: 'Asia/Tokyo',
        ownerEmail: OWNER, memberEmails: [OWNER, 'friend@gmail.com'], calendarId: null, driveFolderId: null,
      })
    })
    expect((await result).id).toBe(tripId)
  })

  it('watchMyTrips yields [] on permission error', async () => {
    const result = await new Promise<Trip[]>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), 5000)
      const unsub = watchMyTrips(dbAs(env, 'stranger@x.com'), OWNER, (trips) => { clearTimeout(t); unsub(); resolve(trips) })
    })
    expect(result).toEqual([])
  })

  it('setMembers keeps owner', async () => {
    const tripId = createTrip(db, input(['friend@gmail.com']), OWNER)
    await waitForPendingWrites(db)

    setMembers(db, tripId, OWNER, [])
    await waitForPendingWrites(db)

    const trip = await getDoc(doc(db, 'trips', tripId))
    expect(trip.data()?.memberEmails).toEqual([OWNER])
  })

  it('setMembers drops blank emails', async () => {
    const tripId = createTrip(db, input(['', '  ']), OWNER)
    await waitForPendingWrites(db)
    expect((await getDoc(doc(db, 'trips', tripId))).data()?.memberEmails).toEqual([OWNER])

    setMembers(db, tripId, OWNER, ['   ', ' A@x.com ', ''])
    await waitForPendingWrites(db)
    expect((await getDoc(doc(db, 'trips', tripId))).data()?.memberEmails).toEqual([OWNER, 'a@x.com'])
  })

  // 規則存取上限：批次最多 20 次 get/exists/getAfter，長旅程不能塞在同一批。
  it.each([
    ['14 days', '2026-05-12', '2026-05-25', 14],
    ['60 days (max)', '2026-05-01', '2026-06-29', 60],
  ])('createTrip handles a long trip: %s', async (_label, startDate, endDate, count) => {
    const errors: string[] = []
    const off = onWriteError((label) => { errors.push(label) })
    try {
      const tripId = createTrip(db, { ...input(), startDate, endDate }, OWNER)
      await waitForPendingWrites(db)
      expect(errors).toEqual([])

      const days = await getDocs(collection(db, 'trips', tripId, 'days'))
      expect(days.size).toBe(count)
      const mains = await Promise.all(days.docs.map((d) =>
        getDoc(doc(db, 'trips', tripId, 'days', d.id, 'routes', 'main'))))
      expect(mains.every((m) => m.exists())).toBe(true)
    } finally {
      off()
    }
  })

  it('reportWrite never throws', async () => {
    const unhandled: unknown[] = []
    const onUnhandled = (r: unknown) => { unhandled.push(r) }
    process.on('unhandledRejection', onUnhandled)
    const labels: string[] = []
    const off = onWriteError((label) => { labels.push(label) })
    try {
      expect(() => reportWrite(Promise.reject(new Error('boom')), 'save stop')).not.toThrow()
      await new Promise((r) => setTimeout(r, 20))
      expect(labels).toEqual(['save stop'])
      expect(unhandled).toEqual([])
    } finally {
      off()
      process.off('unhandledRejection', onUnhandled)
    }
  })
})
