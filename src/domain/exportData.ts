import { formatInTimeZone } from 'date-fns-tz'
import type { TripDayData } from '../data/tripData'
import { MAIN_ROUTE_ID, type Trip } from './types'
import { TAIPEI_TZ } from './zones'

export function exportJson(trip: Trip, days: TripDayData[]): string {
  return JSON.stringify({
    exportedAt: new Date(),
    trip,
    days: days.map((d) => ({
      date: d.date, day: d.day, routes: d.routes, stops: d.stops, checkins: d.checkins,
      photos: d.photos.map((p) => ({ ...p, driveUrl: `https://drive.google.com/file/d/${p.driveFileId}/view` })),
    })),
  }, null, 2)
}

const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

export function exportCsv(trip: Trip, days: TripDayData[]): string {
  const rows: { at: number; date: string; cols: string[] }[] = []
  for (const d of days) {
    for (const c of d.checkins) {
      const stop = d.stops.find((s) => s.id === c.stopId)
      const route = d.routes.find((r) => r.id === c.routeId)
      const routeName = c.routeId === MAIN_ROUTE_ID ? '主線' : (route?.name ?? c.routeId)
      rows.push({
        at: c.time.getTime(), date: d.date,
        cols: [d.date, formatInTimeZone(c.time, trip.timeZone, 'HH:mm'), formatInTimeZone(c.time, TAIPEI_TZ, 'HH:mm'),
          stop?.name ?? '', routeName, c.userEmail, stop?.note ?? ''],
      })
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at)
  const head = ['日期', '時間（當地）', '時間（台灣）', '站名', '路線', '打卡者', '備註']
  return '\uFEFF' + [head, ...rows.map((r) => r.cols)].map((cols) => cols.map(cell).join(',')).join('\r\n')
}

export function exportFileNames(trip: Trip, now: Date): { json: string; csv: string } {
  const name = trip.name.replace(/[\/:*?"<>|]/g, '_')
  return { json: `${name}_${formatInTimeZone(now, TAIPEI_TZ, 'yyyyMMdd')}.json`, csv: `${name}_打卡紀錄.csv` }
}
