import { describe, it, expect } from 'vitest'
import { buildSearchEntries, searchStops } from '../../src/domain/search'
import type { TripDayData } from '../../src/data/tripData'
import type { Stop, Trip } from '../../src/domain/types'
import { checkinId } from '../../src/domain/routes'

const trip = (id: string, name: string) => ({ id, name } as unknown as Trip)
const stop = (id: string, routeId: string, name: string, note = ''): Stop => ({
  id, routeId, order: 0, name, plannedTime: null, note, lat: null, lng: null, candidateId: null, originStopId: null,
})
const data = (date: string, stops: Stop[], checked: Stop[] = []): TripDayData => ({
  date, day: null, routes: [], stops, photos: [], failed: false,
  checkins: checked.map((s) => ({ id: checkinId(s.routeId, s.id), routeId: s.routeId, stopId: s.id, userEmail: 'a@b.c', time: new Date() })),
})

describe('search', () => {
  const s1 = stop('s1', 'main', '錦市場')
  const s2 = stop('s2', 'main', '京都駅', 'kyoto station')
  const s3 = stop('s3', 'br', '分支站')
  const a = buildSearchEntries(trip('t1', '京都'), [data('2027-05-12', [s1, s2, s3], [s1])])
  const b = buildSearchEntries(trip('t2', '東京'), [data('2028-01-02', [stop('x', 'main', '錦市場')])])

  it('builds entries for all stops with checked flag', () => {
    expect(a).toHaveLength(3)
    expect(a.map((e) => e.checked)).toEqual([true, false, false])
    expect(a[0]).toMatchObject({ tripId: 't1', tripName: '京都', date: '2027-05-12', stopName: '錦市場' })
  })
  it('matches name', () => { expect(searchStops(a, '錦市場').map((e) => e.stopName)).toEqual(['錦市場']) })
  it('matches note case-insensitively', () => { expect(searchStops(a, 'KYOTO').map((e) => e.stopName)).toEqual(['京都駅']) })
  it('blank query returns empty', () => {
    expect(searchStops(a, '')).toEqual([])
    expect(searchStops(a, '   ')).toEqual([])
  })
  it('sorts newest date first across trips', () => {
    expect(searchStops([...a, ...b], ' 錦市場 ').map((e) => e.tripId)).toEqual(['t2', 't1'])
  })
})
