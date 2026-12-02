import { collection, doc, getDoc, getDocs, type Firestore } from 'firebase/firestore'
import type { Checkin, Day, Photo, Route, Stop } from '../domain/types'
import { toCheckin, toDay, toRoute, toStop } from './days'
import { toPhoto } from './photos'

export interface TripDayData { date: string; day: Day | null; routes: Route[]; stops: Stop[]; checkins: Checkin[]; photos: Photo[]; failed: boolean }

const empty = (date: string): TripDayData => ({ date, day: null, routes: [], stops: [], checkins: [], photos: [], failed: true })

/** 一次讀整趟旅程每一天（離線時 SDK 走快取）。某天失敗就回空資料（failed: true）並記錄，不讓整體 reject；順序同 dates。 */
export function readTripDays(db: Firestore, tripId: string, dates: string[]): Promise<TripDayData[]> {
  return Promise.all(dates.map(async (date): Promise<TripDayData> => {
    const ref = doc(db, 'trips', tripId, 'days', date)
    try {
      const [day, routes, stops, checkins, photos] = await Promise.all([
        getDoc(ref),
        getDocs(collection(ref, 'routes')),
        getDocs(collection(ref, 'stops')),
        getDocs(collection(ref, 'checkins')),
        getDocs(collection(ref, 'photos')),
      ])
      return {
        date, day: toDay(day), routes: routes.docs.map(toRoute), stops: stops.docs.map(toStop),
        checkins: checkins.docs.map(toCheckin), photos: photos.docs.map(toPhoto), failed: false,
      }
    } catch (err) {
      console.error(`readTripDays ${date}`, err)
      return empty(date)
    }
  }))
}
