import { checkinId } from './routes'
import type { Checkin, ResolvedStop, Route } from './types'

export interface StopRow extends ResolvedStop { checkin: Checkin | null }

/** 每站附上打卡；打卡 id 用站點本身的 routeId，繼承的站點因此在各分支間共用打卡。 */
export function stopRows(resolved: ResolvedStop[], checkins: Checkin[]): StopRow[] {
  const byId = new Map(checkins.map((c) => [c.id, c]))
  return resolved.map((r) => ({ ...r, checkin: byId.get(checkinId(r.stop.routeId, r.stop.id)) ?? null }))
}

export function checkedStopIds(checkins: Checkin[]): Set<string> {
  return new Set(checkins.map((c) => c.stopId))
}

/** 「從這裡開新分支」的預設名稱。 */
export function nextBranchName(routes: Route[]): string {
  return `分支 ${routes.filter((r) => r.type === 'branch').length + 1}`
}
