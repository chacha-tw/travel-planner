import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import {
  Timestamp, collection, serverTimestamp, deleteDoc, doc, getDoc, getDocs, query, setDoc, where, updateDoc, writeBatch, type Firestore,
} from 'firebase/firestore'
import { dbAs, seedAdmin, setupEnv } from '../helpers/emulator'

const OWNER = 'owner@x.com'
const FRIEND = 'friend@x.com'
const STRANGER = 'stranger@x.com'
const TRIP = 'trip1'
const FUTURE_DAY = '2099-05-12'
const PAST_DAY = '2000-05-12'

let env: RulesTestEnvironment

const tripData = (memberEmails = [OWNER, FRIEND]) => ({
  name: 'Tokyo', startDate: '2000-05-12', endDate: '2099-05-12', timeZone: 'Asia/Tokyo',
  ownerEmail: OWNER, memberEmails, calendarId: null, driveFolderId: null,
})

async function seed(fn: (db: Firestore) => Promise<void>) {
  await env.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore() as unknown as Firestore))
}

beforeAll(async () => { env = await setupEnv() })
afterAll(async () => { await env.cleanup() })
beforeEach(async () => {
  await env.clearFirestore()
  await seed(async (db) => {
    await setDoc(doc(db, 'trips', TRIP), tripData())
    await setDoc(doc(db, 'trips', TRIP, 'days', FUTURE_DAY),
      { adoptedRouteId: 'main', lockAt: Timestamp.fromDate(new Date('2099-05-11T15:00:00Z')) })
    await setDoc(doc(db, 'trips', TRIP, 'days', PAST_DAY),
      { adoptedRouteId: 'main', lockAt: Timestamp.fromDate(new Date('2000-05-11T15:00:00Z')) })
  })
})

const stop = (routeId: string) => ({
  routeId, order: 1, name: 'Shrine', plannedTime: null, note: '', lat: null, lng: null, candidateId: null,
})

describe('trips read', () => {
  it('signed-out user cannot read a trip', async () => {
    await assertFails(getDoc(doc(dbAs(env, null), 'trips', TRIP)))
  })
  it('non-member cannot read a trip', async () => {
    await assertFails(getDoc(doc(dbAs(env, STRANGER), 'trips', TRIP)))
  })
  it('member can read a trip', async () => {
    await assertSucceeds(getDoc(doc(dbAs(env, FRIEND), 'trips', TRIP)))
  })
  it('signed-in user can get a trip that does not exist yet', async () => {
    await assertSucceeds(getDoc(doc(dbAs(env, STRANGER), 'trips', 'no-such-trip')))
  })
  it('signed-out user cannot get a non-existent trip', async () => {
    await assertFails(getDoc(doc(dbAs(env, null), 'trips', 'no-such-trip')))
  })
  it('member list query succeeds, non-member list query for others fails', async () => {
    const q = (email: string) => query(collection(dbAs(env, email), 'trips'), where('memberEmails', 'array-contains', FRIEND))
    await assertSucceeds(getDocs(q(FRIEND)))
    await assertFails(getDocs(q(STRANGER)))
  })
})

describe('admins', () => {
  it('user can read only their own admins doc', async () => {
    await seedAdmin(env, OWNER)
    await assertSucceeds(getDoc(doc(dbAs(env, OWNER), 'admins', OWNER)))
    await assertFails(getDoc(doc(dbAs(env, FRIEND), 'admins', OWNER)))
  })
  it('nobody can write admins', async () => {
    await seedAdmin(env, OWNER)
    await assertFails(setDoc(doc(dbAs(env, FRIEND), 'admins', FRIEND), {}))
    await assertFails(setDoc(doc(dbAs(env, OWNER), 'admins', OWNER), { note: 'x' }))
    await assertFails(deleteDoc(doc(dbAs(env, OWNER), 'admins', OWNER)))
  })
})

describe('trips create', () => {
  function createBatch(db: Firestore, owner: string) {
    const b = writeBatch(db)
    b.set(doc(db, 'trips', 't2'), { ...tripData([owner]), ownerEmail: owner })
    b.set(doc(db, 'trips', 't2', 'days', FUTURE_DAY),
      { adoptedRouteId: 'main', lockAt: Timestamp.fromDate(new Date('2099-05-11T15:00:00Z')) })
    b.set(doc(db, 'trips', 't2', 'days', FUTURE_DAY, 'routes', 'main'), {
      type: 'main', name: '主線', parentRouteId: null, forkAfterStopId: null, createdBy: owner,
      createdAt: Timestamp.now(),
    })
    return b.commit()
  }
  it('non-admin cannot create a trip', async () => {
    await assertFails(createBatch(dbAs(env, STRANGER), STRANGER))
  })
  it('admin can create a trip with days and main route in one batch', async () => {
    await seedAdmin(env, OWNER)
    await assertSucceeds(createBatch(dbAs(env, OWNER), OWNER))
  })
})

describe('trips update', () => {
  it('member cannot change memberEmails', async () => {
    await assertFails(updateDoc(doc(dbAs(env, FRIEND), 'trips', TRIP), { memberEmails: [OWNER, FRIEND, STRANGER] }))
  })
  it('owner can change memberEmails', async () => {
    await assertSucceeds(updateDoc(doc(dbAs(env, OWNER), 'trips', TRIP), { memberEmails: [OWNER, STRANGER] }))
  })
  it('owner cannot change ownerEmail', async () => {
    await assertFails(updateDoc(doc(dbAs(env, OWNER), 'trips', TRIP), { ownerEmail: FRIEND }))
  })
  it('owner cannot remove themself', async () => {
    await assertFails(updateDoc(doc(dbAs(env, OWNER), 'trips', TRIP), { memberEmails: [FRIEND] }))
  })
})

describe('days update', () => {
  it('member can change adoptedRouteId', async () => {
    await assertSucceeds(updateDoc(doc(dbAs(env, FRIEND), 'trips', TRIP, 'days', FUTURE_DAY), { adoptedRouteId: 'r1' }))
  })
  it('member can change coverPhotoId', async () => {
    await assertSucceeds(updateDoc(doc(dbAs(env, FRIEND), 'trips', TRIP, 'days', FUTURE_DAY), { coverPhotoId: 'p1' }))
  })
  it('coverPhotoId null succeeds, number fails', async () => {
    const ref = doc(dbAs(env, FRIEND), 'trips', TRIP, 'days', FUTURE_DAY)
    await assertSucceeds(updateDoc(ref, { coverPhotoId: null }))
    await assertFails(updateDoc(ref, { coverPhotoId: 5 }))
  })
  it('changing lockAt fails', async () => {
    await assertFails(updateDoc(doc(dbAs(env, FRIEND), 'trips', TRIP, 'days', FUTURE_DAY),
      { lockAt: Timestamp.fromDate(new Date('2100-01-01T00:00:00Z')) }))
  })
})

describe('stops', () => {
  it('main stop can be added before lockAt', async () => {
    await assertSucceeds(setDoc(doc(dbAs(env, FRIEND), 'trips', TRIP, 'days', FUTURE_DAY, 'stops', 's1'), stop('main')))
  })
  it('main stop cannot be added after lockAt', async () => {
    await assertFails(setDoc(doc(dbAs(env, FRIEND), 'trips', TRIP, 'days', PAST_DAY, 'stops', 's1'), stop('main')))
  })
  it('branch stop can still be added after lockAt', async () => {
    await assertSucceeds(setDoc(doc(dbAs(env, FRIEND), 'trips', TRIP, 'days', PAST_DAY, 'stops', 's1'), stop('b1')))
  })
  it('main stop cannot be updated or deleted after lockAt', async () => {
    await seed(async (db) => { await setDoc(doc(db, 'trips', TRIP, 'days', PAST_DAY, 'stops', 's1'), stop('main')) })
    const ref = doc(dbAs(env, FRIEND), 'trips', TRIP, 'days', PAST_DAY, 'stops', 's1')
    await assertFails(updateDoc(ref, { name: 'Temple' }))
    await assertFails(deleteDoc(ref))
  })
  it('cannot move a stop from a branch to main', async () => {
    await seed(async (db) => { await setDoc(doc(db, 'trips', TRIP, 'days', FUTURE_DAY, 'stops', 's1'), stop('b1')) })
    await assertFails(updateDoc(doc(dbAs(env, FRIEND), 'trips', TRIP, 'days', FUTURE_DAY, 'stops', 's1'), { routeId: 'main' }))
  })
})

describe('checkins', () => {
  const path = (db: Firestore, id: string) => doc(db, 'trips', TRIP, 'days', PAST_DAY, 'checkins', id)
  const checkin = (userEmail: string) => ({ routeId: 'main', stopId: 's1', userEmail, time: Timestamp.now() })

  it('member can check in with matching id and own email', async () => {
    await assertSucceeds(setDoc(path(dbAs(env, FRIEND), 'main_s1'), checkin(FRIEND)))
  })
  it('mismatched id fails', async () => {
    await assertFails(setDoc(path(dbAs(env, FRIEND), 'main_s2'), checkin(FRIEND)))
  })
  it('userEmail of someone else fails', async () => {
    await assertFails(setDoc(path(dbAs(env, FRIEND), 'main_s1'), checkin(OWNER)))
  })
  it('writing an existing checkin again fails', async () => {
    await seed(async (db) => { await setDoc(path(db, 'main_s1'), checkin(FRIEND)) })
    await assertFails(setDoc(path(dbAs(env, FRIEND), 'main_s1'), checkin(FRIEND)))
  })
  it('member can delete a checkin', async () => {
    await seed(async (db) => { await setDoc(path(db, 'main_s1'), checkin(OWNER)) })
    await assertSucceeds(deleteDoc(path(dbAs(env, FRIEND), 'main_s1')))
  })
})

describe('photos', () => {
  const photoCol = (email: string) => collection(dbAs(env, email), 'trips', TRIP, 'days', FUTURE_DAY, 'photos')
  const photoDoc = (email: string, id: string) => doc(photoCol(email), id)
  const data = (uploadedBy: string) => ({ driveFileId: 'f1', stopId: null, uploadedBy, createdAt: serverTimestamp() })
  const seedPhoto = (uploadedBy = FRIEND) => seed(async (db) => {
    await setDoc(doc(db, 'trips', TRIP, 'days', FUTURE_DAY, 'photos', 'p1'), data(uploadedBy))
  })

  it('member can create own photo', async () => {
    await assertSucceeds(setDoc(photoDoc(FRIEND, 'p1'), data(FRIEND)))
  })
  it('create with stopId string succeeds', async () => {
    await assertSucceeds(setDoc(photoDoc(FRIEND, 'p1'), { ...data(FRIEND), stopId: 's1' }))
  })
  it('create with someone else as uploadedBy fails', async () => {
    await assertFails(setDoc(photoDoc(FRIEND, 'p1'), data(OWNER)))
  })
  it('create with numeric stopId fails', async () => {
    await assertFails(setDoc(photoDoc(FRIEND, 'p1'), { ...data(FRIEND), stopId: 5 }))
  })
  it('create with client createdAt or missing createdAt fails', async () => {
    await assertFails(setDoc(photoDoc(FRIEND, 'p1'), { ...data(FRIEND), createdAt: Timestamp.now() }))
    const { createdAt: _c, ...noTime } = data(FRIEND)
    await assertFails(setDoc(photoDoc(FRIEND, 'p2'), noTime))
  })
  it('create with non-string driveFileId fails', async () => {
    await assertFails(setDoc(photoDoc(FRIEND, 'p1'), { ...data(FRIEND), driveFileId: 1 }))
  })
  it('non-member cannot create or read', async () => {
    await seedPhoto()
    await assertFails(setDoc(photoDoc(STRANGER, 'p2'), data(STRANGER)))
    await assertFails(getDocs(photoCol(STRANGER)))
  })
  it('member can read', async () => {
    await seedPhoto()
    await assertSucceeds(getDocs(photoCol(OWNER)))
  })
  it('update fails', async () => {
    await seedPhoto()
    await assertFails(updateDoc(photoDoc(FRIEND, 'p1'), { stopId: 's2' }))
  })
  it('uploader can delete', async () => {
    await seedPhoto()
    await assertSucceeds(deleteDoc(photoDoc(FRIEND, 'p1')))
  })
  it('owner can delete another member photo', async () => {
    await seedPhoto()
    await assertSucceeds(deleteDoc(photoDoc(OWNER, 'p1')))
  })
  it('other member cannot delete', async () => {
    await seedPhoto(OWNER)
    await assertFails(deleteDoc(photoDoc(FRIEND, 'p1')))
  })
})
