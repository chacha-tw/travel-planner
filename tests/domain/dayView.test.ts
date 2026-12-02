import { describe, it, expect } from 'vitest'
import { stopRows, checkedStopIds, nextBranchName } from '../../src/domain/dayView'
import { resolveRouteStops } from '../../src/domain/routes'
import type { Checkin, Route, Stop } from '../../src/domain/types'

const T = new Date('2026-01-01T00:00:00Z')
const route = (id: string, parentRouteId: string | null = null, forkAfterStopId: string | null = null): Route => ({
  id, type: id === 'main' ? 'main' : 'branch', name: id, parentRouteId, forkAfterStopId, createdBy: 'a@b.c', createdAt: T,
})
const stop = (id: string, routeId: string, order: number): Stop => ({
  id, routeId, order, name: id, plannedTime: null, note: '', lat: null, lng: null, candidateId: null, originStopId: null,
})
const checkin = (routeId: string, stopId: string): Checkin => ({
  id: `${routeId}_${stopId}`, routeId, stopId, userEmail: 'a@b.c', time: T,
})

const routes = [route('main'), route('rain', 'main', 'B')]
const stops = [stop('A', 'main', 1), stop('B', 'main', 2), stop('C', 'main', 3), stop('X', 'rain', 1)]

describe('stopRows', () => {
  it('attaches check-ins by the stop\'s own routeId, shared across branches', () => {
    const resolved = resolveRouteStops('rain', routes, stops)
    const rows = stopRows(resolved, [checkin('main', 'A'), checkin('rain', 'X')])
    expect(rows.map((r) => [r.stop.id, r.inherited, r.checkin?.id ?? null])).toEqual([
      ['A', true, 'main_A'], ['B', true, null], ['X', false, 'rain_X'],
    ])
  })
  it('ignores a check-in recorded under a different route', () => {
    const resolved = resolveRouteStops('rain', routes, stops)
    expect(stopRows(resolved, [checkin('rain', 'A')])[0].checkin).toBeNull()
  })
})

describe('checkedStopIds', () => {
  it('is the set of checked stop ids', () => {
    expect(checkedStopIds([checkin('main', 'A'), checkin('rain', 'X')])).toEqual(new Set(['A', 'X']))
  })
})

describe('nextBranchName', () => {
  it('numbers after existing branches', () => {
    expect(nextBranchName([route('main')])).toBe('分支 1')
    expect(nextBranchName(routes)).toBe('分支 2')
  })
})
