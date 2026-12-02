import type { TripDayData } from '../data/tripData'
import { checkinId } from './routes'
import type { Trip } from './types'

export interface SearchEntry { tripId: string; tripName: string; date: string; stopName: string; note: string; checked: boolean }

export function buildSearchEntries(trip: Trip, days: TripDayData[]): SearchEntry[] {
  return days.flatMap((d) => {
    const checked = new Set(d.checkins.map((c) => c.id))
    return d.stops.map((s) => ({
      tripId: trip.id, tripName: trip.name, date: d.date, stopName: s.name, note: s.note,
      checked: checked.has(checkinId(s.routeId, s.id)),
    }))
  })
}

export function searchStops(entries: SearchEntry[], query: string): SearchEntry[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  return entries
    .filter((e) => e.stopName.toLowerCase().includes(q) || e.note.toLowerCase().includes(q))
    .sort((x, y) => y.date.localeCompare(x.date))
}
