/// <reference types="node" />
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, waitForPendingWrites, type Firestore } from 'firebase/firestore'
import { dbAs, seedAdmin, setupEnv } from '../helpers/emulator'
import { createTrip, setMembers, watchMyTrips } from '../../src/data/trips'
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

  it('setMembers keeps owner', async () => {
    const tripId = createTrip(db, input(['friend@gmail.com']), OWNER)
    await waitForPendingWrites(db)

    setMembers(db, tripId, OWNER, [])
    await waitForPendingWrites(db)

    const trip = await getDoc(doc(db, 'trips', tripId))
    expect(trip.data()?.memberEmails).toEqual([OWNER])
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
