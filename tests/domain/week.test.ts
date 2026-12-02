import { describe, it, expect } from 'vitest'
import { dayLabel, weekGroups, daySummary } from '../../src/domain/week'
import type { TripDayData } from '../../src/data/tripData'
import type { Day, Photo, Route, Stop } from '../../src/domain/types'

const T = new Date('2026-01-01T00:00:00Z')
const route = (id: string, parentRouteId: string | null = null, forkAfterStopId: string | null = null, name = id): Route => ({
  id, type: id === 'main' ? 'main' : 'branch', name, parentRouteId, forkAfterStopId, createdBy: 'a@b.c', createdAt: T,
})
const stop = (id: string, routeId: string, order: number, plannedTime: string | null = null): Stop => ({
  id, routeId, order, name: id, plannedTime, note: '', lat: null, lng: null, candidateId: null, originStopId: null,
})
const day = (adoptedRouteId: string, coverPhotoId: string | null = null): Day =>
  ({ date: '2027-05-12', adoptedRouteId, lockAt: T, coverPhotoId })
const photo = (id: string, ms: number): Photo => ({ id, driveFileId: `f${id}`, stopId: null, uploadedBy: 'a@b.c', createdAt: new Date(ms) })
const data = (p: Partial<TripDayData>): TripDayData =>
  ({ date: '2027-05-12', day: day('main'), routes: [route('main')], stops: [], checkins: [], photos: [], failed: false, ...p })

describe('dayLabel', () => {
  it('formats m/d with weekday', () => {
    expect(dayLabel('2027-05-12')).toBe('5/12 (三)')
  })
})

describe('weekGroups', () => {
  it('starts a new week on Monday', () => {
    expect(weekGroups(['2027-05-08', '2027-05-09', '2027-05-10', '2027-05-11']))
      .toEqual([['2027-05-08', '2027-05-09'], ['2027-05-10', '2027-05-11']])
  })
  it('empty gives empty', () => {
    expect(weekGroups([])).toEqual([])
  })
})

describe('daySummary', () => {
  const rain = route('rain', 'main', 'A', '雨天')
  const stops = [stop('A', 'main', 1, '09:00'), stop('B', 'main', 2), stop('X', 'rain', 1, '14:00')]
  it('main adopted: no route name, main stops', () => {
    const s = daySummary(data({ routes: [route('main'), rain], stops }))
    expect(s.adoptedRouteName).toBeNull()
    expect(s.stops).toEqual([{ plannedTime: '09:00', name: 'A' }, { plannedTime: null, name: 'B' }])
    expect(s.branchCount).toBe(1)
    expect(s.cover).toBeNull()
  })
  it('branch adopted: name given and inherited stops included', () => {
    const s = daySummary(data({ day: day('rain'), routes: [route('main'), rain], stops }))
    expect(s.adoptedRouteName).toBe('雨天')
    expect(s.stops.map((x) => x.name)).toEqual(['A', 'X'])
  })
  it('counts two branches', () => {
    expect(daySummary(data({ routes: [route('main'), rain, route('b2', 'main', null)], stops })).branchCount).toBe(2)
  })
  it('null day uses main; cover from photos', () => {
    const s = daySummary(data({ day: null, routes: [route('main')], stops, photos: [photo('2', 2000), photo('1', 1000)] }))
    expect(s.stops.map((x) => x.name)).toEqual(['A', 'B'])
    expect(s.cover?.id).toBe('1')
  })
  it('empty data (no routes) gives empty summary', () => {
    const s = daySummary(data({ day: null, routes: [] }))
    expect(s).toEqual({ adoptedRouteName: null, branchCount: 0, stops: [], cover: null })
  })
})
