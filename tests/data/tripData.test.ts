/// <reference types="node" />
import { vi, afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { waitForPendingWrites, type Firestore } from 'firebase/firestore'
import { dbAs, seedAdmin, setupEnv } from '../helpers/emulator'
import { createTrip } from '../../src/data/trips'
import { addStop } from '../../src/data/days'
import { addPhotoDoc } from '../../src/data/photos'
import { readTripDays } from '../../src/data/tripData'
import { MAIN_ROUTE_ID } from '../../src/domain/types'

const OWNER = 'owner@x.com'
const DATES = ['2027-05-11', '2027-05-12', '2027-05-13']
const input = { name: 'Tokyo', startDate: DATES[0], endDate: DATES[2], timeZone: 'Asia/Tokyo', memberEmails: [] as string[] }

let env: RulesTestEnvironment
let db: Firestore
let tripId: string

beforeAll(async () => { env = await setupEnv() })
afterAll(async () => { await env.cleanup() })
beforeEach(async () => {
  await env.clearFirestore()
  await seedAdmin(env, OWNER)
  db = dbAs(env, OWNER)
  tripId = createTrip(db, input, OWNER)
  await waitForPendingWrites(db)
})

describe('readTripDays', () => {
  it('reads every day in order with stops and photos', async () => {
    const stopId = addStop(db, tripId, DATES[1], MAIN_ROUTE_ID,
      { order: 1, name: '淺草寺', plannedTime: '09:00', note: '', lat: null, lng: null, candidateId: null, originStopId: null })
    addPhotoDoc(db, tripId, DATES[1], { driveFileId: 'f1', stopId, uploadedBy: OWNER })
    await waitForPendingWrites(db)
    const r = await readTripDays(db, tripId, DATES)
    expect(r.map((d) => d.date)).toEqual(DATES)
    expect(r[1].day?.adoptedRouteId).toBe(MAIN_ROUTE_ID)
    expect(r[1].routes.map((x) => x.id)).toEqual([MAIN_ROUTE_ID])
    expect(r[1].stops.map((s) => s.name)).toEqual(['淺草寺'])
    expect(r[1].photos.map((p) => p.driveFileId)).toEqual(['f1'])
    expect(r[0].stops).toEqual([])
    expect(r[2].photos).toEqual([])
  })

  it('missing date yields empty data without rejecting', async () => {
    const r = await readTripDays(db, tripId, [DATES[0], '2027-06-01'])
    expect(r[0].day).not.toBeNull()
    expect(r[1]).toEqual({ date: '2027-06-01', day: null, routes: [], stops: [], checkins: [], photos: [], failed: false })
  })

  it('a denied read yields empty days, resolves, and logs', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const stranger = dbAs(env, 'stranger@x.com')
      const r = await readTripDays(stranger, tripId, DATES)
      expect(r.map((d) => d.date)).toEqual(DATES)
      for (const d of r) expect(d).toEqual({ date: d.date, day: null, routes: [], stops: [], checkins: [], photos: [], failed: true })
      expect(spy).toHaveBeenCalledTimes(DATES.length)
    } finally {
      spy.mockRestore()
    }
  })
})
