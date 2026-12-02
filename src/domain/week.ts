import type { TripDayData } from '../data/tripData'
import { coverPhoto } from './photos'
import { resolveRouteStops } from './routes'
import { MAIN_ROUTE_ID, type Photo } from './types'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

function weekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** 由日期字串本身計算星期（以 UTC 解析，與裝置時區無關）。 */
export function dayLabel(date: string): string {
  const [, m, d] = date.split('-').map(Number)
  return `${m}/${d} (${WEEKDAYS[weekday(date)]})`
}

/** 以週一為一週開始分組，保持順序。 */
export function weekGroups(dates: string[]): string[][] {
  const groups: string[][] = []
  for (const date of dates) {
    if (groups.length === 0 || weekday(date) === 1) groups.push([date])
    else groups[groups.length - 1].push(date)
  }
  return groups
}

export function daySummary(d: TripDayData): {
  adoptedRouteName: string | null; branchCount: number; stops: { plannedTime: string | null; name: string }[]; cover: Photo | null
} {
  const adoptedId = d.day?.adoptedRouteId ?? MAIN_ROUTE_ID
  const adopted = d.routes.find((r) => r.id === adoptedId)
  const stops = adopted ? resolveRouteStops(adoptedId, d.routes, d.stops) : []
  return {
    adoptedRouteName: adopted && adoptedId !== MAIN_ROUTE_ID ? adopted.name : null,
    branchCount: d.routes.filter((r) => r.type === 'branch').length,
    stops: stops.map(({ stop }) => ({ plannedTime: stop.plannedTime, name: stop.name })),
    cover: coverPhoto(d.photos, d.day?.coverPhotoId ?? null),
  }
}
