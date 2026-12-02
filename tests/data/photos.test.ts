/// <reference types="node" />
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'
import {
  connectFirestoreEmulator, disableNetwork, initializeFirestore, memoryLocalCache, memoryLruGarbageCollector,
  waitForPendingWrites, type Firestore,
} from 'firebase/firestore'
import { deleteApp, initializeApp } from 'firebase/app'
import { dbAs, seedAdmin, setupEnv } from '../helpers/emulator'
import { createTrip } from '../../src/data/trips'
import { prefetchTrip, watchDay, type DayBundle } from '../../src/data/days'
import { addPhotoDoc, deletePhotoDoc, setCoverPhoto, watchPhotos } from '../../src/data/photos'
import type { Photo } from '../../src/domain/types'

const OWNER = 'owner@x.com'
const DATE = '2027-05-12'
const input = { name: 'Tokyo', startDate: DATE, endDate: '2027-05-13', timeZone: 'Asia/Tokyo', memberEmails: [] as string[] }

let env: RulesTestEnvironment
let db: Firestore
let tripId: string

function waitPhotos(d: Firestore, pred: (p: Photo[]) => boolean): Promise<Photo[]> {
  return new Promise((resolve) => {
    let done = false
    let unsub: (() => void) | null = null
    unsub = watchPhotos(d, tripId, DATE, (p) => {
      if (done || !pred(p)) return
      done = true
      if (unsub) unsub(); else queueMicrotask(() => unsub?.())
      resolve(p)
    })
  })
}
function waitDay(d: Firestore, pred: (b: DayBundle) => boolean): Promise<DayBundle> {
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

beforeAll(async () => { env = await setupEnv() })
afterAll(async () => { await env.cleanup() })
beforeEach(async () => {
  await env.clearFirestore()
  await seedAdmin(env, OWNER)
  db = dbAs(env, OWNER)
  tripId = createTrip(db, input, OWNER)
  await waitForPendingWrites(db)
})

describe('photos data layer', () => {
  it('addPhotoDoc then watchPhotos sees it', async () => {
    const id = addPhotoDoc(db, tripId, DATE, { driveFileId: 'f1', stopId: 's1', uploadedBy: 'Owner@X.com' })
    const ps = await waitPhotos(db, (p) => p.length === 1)
    expect(ps[0]).toMatchObject({ id, driveFileId: 'f1', stopId: 's1', uploadedBy: 'owner@x.com' })
    expect(ps[0].createdAt).toBeInstanceOf(Date)
  })

  it('setCoverPhoto updates day.coverPhotoId', async () => {
    const id = addPhotoDoc(db, tripId, DATE, { driveFileId: 'f1', stopId: null, uploadedBy: OWNER })
    setCoverPhoto(db, tripId, DATE, id)
    await waitForPendingWrites(db)
    const b = await waitDay(db, (x) => x.day?.coverPhotoId === id)
    expect(b.day?.coverPhotoId).toBe(id)
  })

  it('day without coverPhotoId reads as null', async () => {
    const b = await waitDay(db, (x) => x.day !== null)
    expect(b.day?.coverPhotoId).toBeNull()
  })

  it('deletePhotoDoc removes it', async () => {
    const id = addPhotoDoc(db, tripId, DATE, { driveFileId: 'f1', stopId: null, uploadedBy: OWNER })
    await waitPhotos(db, (p) => p.length === 1)
    deletePhotoDoc(db, tripId, DATE, id)
    await waitForPendingWrites(db)
    expect(await waitPhotos(db, (p) => p.length === 0)).toEqual([])
  })

  it('prefetchTrip caches photos for offline', async () => {
    const offlineEnv = await setupEnv()
    const app = initializeApp({ projectId: offlineEnv.projectId }, `prefetch-${offlineEnv.projectId}`)
    try {
      await seedAdmin(offlineEnv, OWNER)
      const owner = dbAs(offlineEnv, OWNER)
      const id = createTrip(owner, input, OWNER)
      addPhotoDoc(owner, id, DATE, { driveFileId: 'f1', stopId: null, uploadedBy: OWNER })
      await waitForPendingWrites(owner)

      const fresh = initializeFirestore(app, { localCache: memoryLocalCache({ garbageCollector: memoryLruGarbageCollector() }) })
      const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':')
      connectFirestoreEmulator(fresh, host, Number(port), { mockUserToken: { sub: OWNER, email: OWNER, email_verified: true } })
      await prefetchTrip(fresh, id, [DATE, input.endDate])
      await disableNetwork(fresh)
      const ps = await new Promise<Photo[]>((resolve) => {
        const unsub = watchPhotos(fresh, id, DATE, (x) => { queueMicrotask(unsub); resolve(x) })
      })
      expect(ps.map((p) => p.driveFileId)).toEqual(['f1'])
    } finally {
      await deleteApp(app)
      await offlineEnv.cleanup()
    }
  })
})
