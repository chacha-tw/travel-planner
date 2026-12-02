import { describe, it, expect } from 'vitest'
import { journalDay } from '../../src/domain/journal'
import { checkinId } from '../../src/domain/routes'
import type { TripDayData } from '../../src/data/tripData'
import type { Checkin, Photo, Route, Stop } from '../../src/domain/types'

const T = new Date('2026-01-01T00:00:00Z')
const route = (id: string, name = id, parentRouteId: string | null = null, forkAfterStopId: string | null = null): Route => ({
  id, type: id === 'main' ? 'main' : 'branch', name, parentRouteId, forkAfterStopId, createdBy: 'a@b.c', createdAt: T,
})
const stop = (id: string, routeId: string, order: number, extra: Partial<Stop> = {}): Stop => ({
  id, routeId, order, name: id, plannedTime: null, note: '', lat: null, lng: null, candidateId: null, originStopId: null, ...extra,
})
const checkin = (s: Stop, min = 0): Checkin => ({
  id: checkinId(s.routeId, s.id), routeId: s.routeId, stopId: s.id, userEmail: 'a@b.c', time: new Date(T.getTime() + min * 60000),
})
const photo = (id: string, stopId: string | null, min = 0): Photo => ({
  id, driveFileId: `f${id}`, stopId, uploadedBy: 'a@b.c', createdAt: new Date(T.getTime() + min * 60000),
})
const data = (p: Partial<TripDayData>): TripDayData => ({
  date: '2027-05-12', day: null, routes: [route('main')], stops: [], checkins: [], photos: [], failed: false, ...p,
})
const A = stop('A', 'main', 1)
const B = stop('B', 'main', 2)
const C = stop('C', 'main', 3)

const jd = (d: TripDayData) => journalDay(d, '2027-05-13')

describe('journalDay', () => {
  it('only marks skipped when the day is before today', () => {
    const d = data({ stops: [A, B], checkins: [checkin(A)] })
    expect(journalDay(d, '2027-05-13').planned.map((p) => p.skipped)).toEqual([false, true])
    expect(journalDay(d, '2027-05-12').planned.map((p) => p.skipped)).toEqual([false, false])
    expect(journalDay(d, '2027-05-11').planned.map((p) => p.skipped)).toEqual([false, false])
  })

  it('marks unchecked main stop as skipped', () => {
    const j = jd(data({ stops: [A, B, C], checkins: [checkin(A), checkin(C)] }))
    expect(j.planned.map((p) => [p.stop.id, p.skipped])).toEqual([['A', false], ['B', true], ['C', false]])
  })

  it('branch copy checked-in counts as visited', () => {
    const Cp = stop('Cp', 'rain', 1, { name: 'C', originStopId: 'C' })
    const j = jd(data({
      routes: [route('main'), route('rain', '雨天', 'main', 'A')],
      stops: [A, B, C, Cp], checkins: [checkin(A, 1), checkin(Cp, 2)],
    }))
    expect(j.planned.find((p) => p.stop.id === 'C')!.skipped).toBe(false)
    expect(j.planned.find((p) => p.stop.id === 'B')!.skipped).toBe(true)
    expect(j.actual.map((a) => [a.stop.id, a.routeName])).toEqual([['A', null], ['Cp', '雨天']])
  })

  it('legacy copy without originStopId matches by name', () => {
    const Cp = stop('Cp', 'rain', 1, { name: 'C' })
    const j = jd(data({
      routes: [route('main'), route('rain', '雨天', 'main', 'A')], stops: [A, C, Cp], checkins: [checkin(Cp)],
    }))
    expect(j.planned.find((p) => p.stop.id === 'C')!.skipped).toBe(false)
  })

  it('copy of a legacy copy resolves through the chain', () => {
    const C1 = stop('C1', 'b1', 1, { name: 'C' })
    const C2 = stop('C2', 'b2', 1, { name: 'C', originStopId: 'C1' })
    const j = jd(data({
      routes: [route('main'), route('b1', 'b1', 'main', 'A'), route('b2', 'b2', 'b1', 'X')],
      stops: [A, C, C1, C2], checkins: [checkin(C2)],
    }))
    expect(j.planned.find((p) => p.stop.id === 'C')!.skipped).toBe(false)
  })

  it('same name does not rescue when copy has an origin elsewhere', () => {
    const Cp = stop('Cp', 'rain', 1, { name: 'C', originStopId: 'Z' })
    const j = jd(data({
      routes: [route('main'), route('rain', '雨天', 'main', 'A')], stops: [A, C, Cp], checkins: [checkin(Cp)],
    }))
    expect(j.planned.find((p) => p.stop.id === 'C')!.skipped).toBe(true)
  })

  it('actual sorted by check-in time and skips orphan check-ins', () => {
    const j = jd(data({
      stops: [A, B, C],
      checkins: [checkin(C, 1), checkin(A, 5), checkin(B, 3), { ...checkin(A), id: 'main_gone', stopId: 'gone' }],
    }))
    expect(j.actual.map((a) => a.stop.id)).toEqual(['C', 'B', 'A'])
  })

  it('photos of checked stops attach; others go to otherPhotos', () => {
    const j = jd(data({
      stops: [A, B], checkins: [checkin(A)],
      photos: [photo('1', 'A', 1), photo('3', 'B', 3), photo('2', null, 2), photo('4', 'ghost', 4)],
    }))
    expect(j.actual[0].photos.map((p) => p.id)).toEqual(['1'])
    expect(j.otherPhotos.map((o) => [o.photo.id, o.stopName])).toEqual([['2', null], ['3', 'B'], ['4', null]])
  })

  it('counts', () => {
    const j = jd(data({ stops: [A, B, C], checkins: [checkin(A), checkin(C)] }))
    expect(j.plannedCount).toBe(3)
    expect(j.actualCount).toBe(2)
  })
})
