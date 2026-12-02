import type { TripDayData } from '../data/tripData'
import { photosOfStop } from './photos'
import { checkinId, resolveRouteStops } from './routes'
import { MAIN_ROUTE_ID, type Checkin, type Photo, type Stop } from './types'

export interface JournalDay {
  planned: { stop: Stop; skipped: boolean }[]
  actual: { stop: Stop; routeName: string | null; checkin: Checkin; photos: Photo[] }[]
  otherPhotos: { photo: Photo; stopName: string | null }[]
  plannedCount: number
  actualCount: number
}

export function journalDay(d: TripDayData): JournalDay {
  const stopById = new Map(d.stops.map((s) => [s.id, s]))
  const checkedIds = new Set(d.checkins.map((c) => c.id))

  const actual = d.checkins
    .flatMap((checkin) => {
      const stop = stopById.get(checkin.stopId)
      return stop ? [{ stop, checkin }] : []
    })
    .sort((a, b) => a.checkin.time.getTime() - b.checkin.time.getTime())
    .map(({ stop, checkin }) => ({
      stop, checkin,
      routeName: stop.routeId === MAIN_ROUTE_ID ? null : (d.routes.find((r) => r.id === stop.routeId)?.name ?? null),
      photos: photosOfStop(d.photos, stop.id),
    }))

  const visitedOrigins = new Set(actual.map((a) => a.stop.originStopId).filter((x): x is string => x !== null))
  const legacyNames = new Set(
    actual.filter((a) => a.stop.originStopId === null && a.stop.routeId !== MAIN_ROUTE_ID).map((a) => a.stop.name),
  )
  const hasMain = d.routes.some((r) => r.id === MAIN_ROUTE_ID)
  const planned = (hasMain ? resolveRouteStops(MAIN_ROUTE_ID, d.routes, d.stops) : []).map(({ stop }) => ({
    stop,
    skipped: !(checkedIds.has(checkinId(stop.routeId, stop.id)) || visitedOrigins.has(stop.id) || legacyNames.has(stop.name)),
  }))

  const checkedStopIds = new Set(actual.map((a) => a.stop.id))
  const otherPhotos = d.photos
    .filter((p) => p.stopId === null || !checkedStopIds.has(p.stopId))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((photo) => ({ photo, stopName: photo.stopId === null ? null : (stopById.get(photo.stopId)?.name ?? null) }))

  return { planned, actual, otherPhotos, plannedCount: planned.length, actualCount: actual.length }
}
