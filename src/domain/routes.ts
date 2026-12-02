import { MAIN_ROUTE_ID } from './types'
import type { Day, PlusAction, ResolvedStop, Route, Stop, StopDraft } from './types'

const MAX_DEPTH = 20

export function resolveRouteStops(routeId: string, routes: Route[], stops: Stop[]): ResolvedStop[] {
  const resolve = (id: string, depth: number): ResolvedStop[] => {
    if (depth > MAX_DEPTH) throw new Error(`Route nesting too deep (cycle?) at ${id}`)
    const route = routes.find((r) => r.id === id)
    if (!route) throw new Error(`Route not found: ${id}`)
    const own = stops
      .filter((s) => s.routeId === id)
      .sort((a, b) => a.order - b.order)
      .map((stop) => ({ stop, inherited: false }))
    if (route.parentRouteId === null) return own
    const parent = resolve(route.parentRouteId, depth + 1)
    let kept: ResolvedStop[] = []
    if (route.forkAfterStopId !== null) {
      const idx = parent.findIndex((p) => p.stop.id === route.forkAfterStopId)
      kept = idx === -1 ? [] : parent.slice(0, idx + 1)
    }
    return [...kept.map((p) => ({ stop: p.stop, inherited: true })), ...own]
  }
  return resolve(routeId, 0)
}

export function planFork(sourceResolved: ResolvedStop[], afterStopId: string | null): StopDraft[] {
  let rest = sourceResolved
  if (afterStopId !== null) {
    const idx = sourceResolved.findIndex((r) => r.stop.id === afterStopId)
    rest = idx === -1 ? sourceResolved : sourceResolved.slice(idx + 1)
  }
  return rest.map((r, i) => {
    const { id: _id, routeId: _routeId, ...draft } = r.stop
    return { ...draft, order: i + 1, originStopId: r.stop.originStopId ?? r.stop.id }
  })
}

export function plusAction(a: {
  viewingRouteId: string
  mainLocked: boolean
  mainResolved: ResolvedStop[]
  checkedStopIds: Set<string>
}): PlusAction {
  if (a.viewingRouteId !== MAIN_ROUTE_ID || !a.mainLocked) {
    return { kind: 'add', routeId: a.viewingRouteId }
  }
  let afterStopId: string | null = null
  for (const r of a.mainResolved) if (a.checkedStopIds.has(r.stop.id)) afterStopId = r.stop.id
  return { kind: 'forkThenAdd', sourceRouteId: MAIN_ROUTE_ID, afterStopId }
}

export function canEditRoute(routeId: string, day: Day, now: Date): boolean {
  if (routeId !== MAIN_ROUTE_ID) return true
  return now.getTime() < day.lockAt.getTime()
}

export function nextOrder(resolved: ResolvedStop[]): number {
  const own = resolved.filter((r) => !r.inherited).map((r) => r.stop.order)
  return own.length ? Math.max(...own) + 1 : 1
}

export function checkinId(routeId: string, stopId: string): string {
  return `${routeId}_${stopId}`
}

/** 有分支從這一站岔出；刪除或移動它會讓分支繼承的站點錯亂。 */
export function isForkPoint(stopId: string, routes: Route[]): boolean {
  return routes.some((r) => r.forkAfterStopId === stopId)
}

/** 按 ＋ 後、按儲存前的編輯器狀態；需要開分支時只先記下計畫，儲存時才真的建立。 */
export type PendingAdd =
  | { kind: 'add'; routeId: string; order: number }
  | { kind: 'fork'; sourceRouteId: string; afterStopId: string | null; drafts: StopDraft[]; name: string; order: number }

export function pendingAdd(action: PlusAction, resolve: (routeId: string) => ResolvedStop[], branchName: string): PendingAdd {
  if (action.kind === 'add') return { kind: 'add', routeId: action.routeId, order: nextOrder(resolve(action.routeId)) }
  const drafts = planFork(resolve(action.sourceRouteId), action.afterStopId)
  return {
    kind: 'fork', sourceRouteId: action.sourceRouteId, afterStopId: action.afterStopId, drafts, name: branchName,
    order: drafts.length + 1,
  }
}
