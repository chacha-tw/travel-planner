import { describe, it, expect } from 'vitest'
import {
  resolveRouteStops, planFork, plusAction, canEditRoute, nextOrder, checkinId, isForkPoint, pendingAdd,
} from '../../src/domain/routes'
import type { Route, Stop, Day } from '../../src/domain/types'

const T = new Date('2026-01-01T00:00:00Z')
const route = (id: string, parentRouteId: string | null = null, forkAfterStopId: string | null = null): Route => ({
  id, type: id === 'main' ? 'main' : 'branch', name: id, parentRouteId, forkAfterStopId, createdBy: 'a@b.c', createdAt: T,
})
const stop = (id: string, routeId: string, order: number): Stop => ({
  id, routeId, order, name: id, plannedTime: null, note: '', lat: null, lng: null, candidateId: null, originStopId: null,
})

const main = route('main')
const mainStops = [stop('D', 'main', 4), stop('B', 'main', 2), stop('A', 'main', 1), stop('C', 'main', 3)]
const rain = route('rain', 'main', 'B')
const late = route('late', 'rain', 'X')
const all = [...mainStops, stop('X', 'rain', 1), stop('Y', 'late', 1)]
const names = (r: { stop: Stop }[]) => r.map((s) => s.stop.name)

describe('resolveRouteStops', () => {
  it('main resolves own stops sorted by order', () => {
    expect(names(resolveRouteStops('main', [main], all))).toEqual(['A', 'B', 'C', 'D'])
  })
  it('branch inherits up to fork point', () => {
    const r = resolveRouteStops('rain', [main, rain], all)
    expect(names(r)).toEqual(['A', 'B', 'X'])
    expect(r.map((s) => s.inherited)).toEqual([true, true, false])
  })
  it('branch of branch', () => {
    expect(names(resolveRouteStops('late', [main, rain, late], all))).toEqual(['A', 'B', 'X', 'Y'])
  })
  it('fork with null afterStopId inherits nothing', () => {
    const r = resolveRouteStops('rain', [main, route('rain', 'main', null)], all)
    expect(names(r)).toEqual(['X'])
  })
  it('throws on missing parent or cycle', () => {
    expect(() => resolveRouteStops('rain', [rain], all)).toThrow()
    const a = route('a', 'b', null)
    const b = route('b', 'a', null)
    expect(() => resolveRouteStops('a', [a, b], all)).toThrow()
  })
})

describe('planFork', () => {
  const resolved = () => resolveRouteStops('main', [main], all)
  it('copies stops after fork point', () => {
    const d = planFork(resolved(), 'B')
    expect(d.map((s) => s.name)).toEqual(['C', 'D'])
    expect(d.map((s) => s.order)).toEqual([1, 2])
    for (const s of d) {
      expect('id' in s).toBe(false)
      expect('routeId' in s).toBe(false)
    }
  })
  it('sets originStopId to the source id', () => {
    expect(planFork(resolved(), 'B').map((s) => s.originStopId)).toEqual(['C', 'D'])
  })
  it('keeps the original origin when copying a copy', () => {
    const copy = { ...stop('C2', 'rain', 1), originStopId: 'C' }
    const d = planFork([{ stop: copy, inherited: false }], null)
    expect(d[0].originStopId).toBe('C')
  })
  it('after last stop is empty', () => {
    expect(planFork(resolved(), 'D')).toEqual([])
  })
  it('with null copies all', () => {
    expect(planFork(resolved(), null).map((s) => s.name)).toEqual(['A', 'B', 'C', 'D'])
  })
})

describe('plusAction', () => {
  const mainResolved = resolveRouteStops('main', [main], all)
  it('adds to branch being viewed', () => {
    expect(plusAction({ viewingRouteId: 'rain', mainLocked: true, mainResolved, checkedStopIds: new Set() }))
      .toEqual({ kind: 'add', routeId: 'rain' })
  })
  it('adds to unlocked main', () => {
    expect(plusAction({ viewingRouteId: 'main', mainLocked: false, mainResolved, checkedStopIds: new Set(['A']) }))
      .toEqual({ kind: 'add', routeId: 'main' })
  })
  it('forks locked main after last checked stop', () => {
    expect(plusAction({ viewingRouteId: 'main', mainLocked: true, mainResolved, checkedStopIds: new Set(['A', 'B']) }))
      .toEqual({ kind: 'forkThenAdd', sourceRouteId: 'main', afterStopId: 'B' })
    expect(plusAction({ viewingRouteId: 'main', mainLocked: true, mainResolved, checkedStopIds: new Set() }))
      .toEqual({ kind: 'forkThenAdd', sourceRouteId: 'main', afterStopId: null })
  })
})

describe('canEditRoute', () => {
  const day: Day = { date: '2026-01-02', adoptedRouteId: 'main', coverPhotoId: null, lockAt: new Date('2026-01-02T00:00:00Z') }
  it('main editable only before lockAt', () => {
    expect(canEditRoute('main', day, new Date(day.lockAt.getTime() - 1))).toBe(true)
    expect(canEditRoute('main', day, day.lockAt)).toBe(false)
  })
  it('branch always editable', () => {
    expect(canEditRoute('rain', day, new Date(day.lockAt.getTime() + 1e9))).toBe(true)
  })
})

describe('nextOrder / checkinId', () => {
  it('nextOrder ignores inherited stops', () => {
    expect(nextOrder(resolveRouteStops('rain', [main, rain], all))).toBe(2)
    expect(nextOrder([])).toBe(1)
  })
  it('checkinId', () => {
    expect(checkinId('main', 'A')).toBe('main_A')
  })
})

describe('isForkPoint', () => {
  it('is true for a stop some branch forks after', () => {
    expect(isForkPoint('B', [main, rain, late])).toBe(true)
    expect(isForkPoint('X', [main, rain, late])).toBe(true)
  })
  it('is false for other stops and for branches forked at the start', () => {
    expect(isForkPoint('A', [main, rain, late])).toBe(false)
    expect(isForkPoint('C', [main, route('r0', 'main', null)])).toBe(false)
  })
})

describe('pendingAdd', () => {
  const routes = [main, rain]
  const resolve = (id: string) => resolveRouteStops(id, routes, all)
  it('plain add appends after own stops of the route', () => {
    expect(pendingAdd({ kind: 'add', routeId: 'rain' }, resolve, '臨時 10:00'))
      .toEqual({ kind: 'add', routeId: 'rain', order: 2 })
  })
  it('forkThenAdd only plans the fork; nothing is created until save', () => {
    const p = pendingAdd({ kind: 'forkThenAdd', sourceRouteId: 'main', afterStopId: 'B' }, resolve, '臨時 10:00')
    expect(p).toMatchObject({ kind: 'fork', sourceRouteId: 'main', afterStopId: 'B', name: '臨時 10:00', order: 3 })
    if (p.kind !== 'fork') throw new Error('expected fork')
    expect(p.drafts.map((d) => [d.name, d.order])).toEqual([['C', 1], ['D', 2]])
  })
})
