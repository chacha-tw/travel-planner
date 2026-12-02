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

/** today：旅程時區的 YYYY-MM-DD；只有早於今天的日子才會標「略過」。 */
export function journalDay(d: TripDayData, today: string): JournalDay {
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

  // 沿 originStopId 往回找：到主線站就是它的來源；停在沒有來源的分支站（舊資料）就用該站同名判斷。
  const visitedOrigins = new Set<string>()
  const legacyNames = new Set<string>()
  for (const { stop } of actual) {
    if (stop.routeId === MAIN_ROUTE_ID) continue
    let cur: Stop = stop
    const seen = new Set<string>()
    while (cur.originStopId !== null && !seen.has(cur.id)) {
      seen.add(cur.id)
      const next = stopById.get(cur.originStopId)
      if (!next) break
      if (next.routeId === MAIN_ROUTE_ID) { visitedOrigins.add(next.id); cur = next; break }
      cur = next
    }
    if (cur.routeId !== MAIN_ROUTE_ID && cur.originStopId === null) legacyNames.add(cur.name)
  }
  const hasMain = d.routes.some((r) => r.id === MAIN_ROUTE_ID)
  const planned = (hasMain ? resolveRouteStops(MAIN_ROUTE_ID, d.routes, d.stops) : []).map(({ stop }) => ({
    stop,
    skipped: d.date < today && !(checkedIds.has(checkinId(stop.routeId, stop.id)) || visitedOrigins.has(stop.id) || legacyNames.has(stop.name)),
  }))

  const checkedStopIds = new Set(actual.map((a) => a.stop.id))
  const otherPhotos = d.photos
    .filter((p) => p.stopId === null || !checkedStopIds.has(p.stopId))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((photo) => ({ photo, stopName: photo.stopId === null ? null : (stopById.get(photo.stopId)?.name ?? null) }))

  return { planned, actual, otherPhotos, plannedCount: planned.length, actualCount: actual.length }
}
