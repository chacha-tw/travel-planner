import { describe, expect, it } from 'vitest'
import { exportCsv, exportFileNames, exportJson } from '../../src/domain/exportData'
import type { Trip } from '../../src/domain/types'
import type { TripDayData } from '../../src/data/tripData'

const trip: Trip = { id: 't1', name: '東京行', startDate: '2027-05-20', endDate: '2027-05-21', timeZone: 'Asia/Tokyo',
  ownerEmail: 'a@x.com', memberEmails: ['a@x.com'], calendarId: null, driveFolderId: null }
const created = new Date('2027-05-01T00:00:00Z')
const mkDay = (over: Partial<TripDayData> = {}): TripDayData => ({
  date: '2027-05-20', day: null,
  routes: [{ id: 'main', type: 'main', name: '主線', parentRouteId: null, forkAfterStopId: null, createdBy: 'a@x.com', createdAt: created },
    { id: 'r2', type: 'branch', name: '雨天備案', parentRouteId: 'main', forkAfterStopId: null, createdBy: 'a@x.com', createdAt: created }],
  stops: [
    { id: 's1', routeId: 'main', order: 1, name: '淺草寺', plannedTime: null, note: '買伴手禮, 吃"炸肉餅"', lat: null, lng: null, candidateId: null, originStopId: null },
    { id: 's2', routeId: 'r2', order: 1, name: '博物館', plannedTime: null, note: '', lat: null, lng: null, candidateId: null, originStopId: null },
  ],
  checkins: [], photos: [], failed: false, ...over,
})

describe('exportCsv', () => {
  it('以 BOM 開頭且表頭正確', () => {
    const csv = exportCsv(trip, [mkDay()])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv.split('\r\n')[0]).toBe('\uFEFF日期,時間（當地）,時間（台灣）,站名,路線,打卡者,備註')
  })
  it('東京 09:12 打卡 → 當地 09:12、台灣 08:12', () => {
    const d = mkDay({ checkins: [{ id: 'c1', routeId: 'main', stopId: 's1', userEmail: 'b@x.com', time: new Date('2027-05-20T00:12:00Z') }] })
    const row = exportCsv(trip, [d]).split('\r\n')[1]
    expect(row.startsWith('2027-05-20,09:12,08:12,淺草寺,主線,b@x.com,')).toBe(true)
  })
  it('分支路線寫名稱；備註含逗號與引號時跳脫', () => {
    const d = mkDay({ checkins: [
      { id: 'c1', routeId: 'main', stopId: 's1', userEmail: 'b@x.com', time: new Date('2027-05-20T00:12:00Z') },
      { id: 'c2', routeId: 'r2', stopId: 's2', userEmail: 'b@x.com', time: new Date('2027-05-20T02:00:00Z') },
    ] })
    const rows = exportCsv(trip, [d]).split('\r\n')
    expect(rows[1].endsWith(',"買伴手禮, 吃""炸肉餅"""')).toBe(true)
    expect(rows[2]).toContain(',博物館,雨天備案,')
  })
  it('依日期、時間排序；站已不存在仍輸出空站名與備註', () => {
    const d1 = mkDay({ date: '2027-05-21', checkins: [{ id: 'c1', routeId: 'main', stopId: 'gone', userEmail: 'b@x.com', time: new Date('2027-05-21T00:00:00Z') }] })
    const d0 = mkDay({ checkins: [
      { id: 'c2', routeId: 'main', stopId: 's1', userEmail: 'b@x.com', time: new Date('2027-05-20T05:00:00Z') },
      { id: 'c3', routeId: 'main', stopId: 's1', userEmail: 'b@x.com', time: new Date('2027-05-20T01:00:00Z') },
    ] })
    const rows = exportCsv(trip, [d1, d0]).split('\r\n')
    expect(rows[1]).toContain('2027-05-20,10:00')
    expect(rows[2]).toContain('2027-05-20,14:00')
    expect(rows[3]).toBe('2027-05-21,09:00,08:00,,主線,b@x.com,')
  })
})

describe('exportJson', () => {
  it('可 parse 且照片有 driveUrl、日期為 ISO 字串', () => {
    const d = mkDay({ photos: [{ id: 'p1', driveFileId: 'abc', stopId: 's1', uploadedBy: 'a@x.com', createdAt: created }] })
    const o = JSON.parse(exportJson(trip, [d]))
    expect(o.trip.name).toBe('東京行')
    expect(typeof o.exportedAt).toBe('string')
    expect(o.days[0].photos[0].driveUrl).toBe('https://drive.google.com/file/d/abc/view')
    expect(o.days[0].photos[0].createdAt).toBe('2027-05-01T00:00:00.000Z')
    expect(o.days[0].date).toBe('2027-05-20')
  })
})

describe('exportFileNames', () => {
  it('取代非法字元並以台灣時區日期命名', () => {
    expect(exportFileNames({ ...trip, name: '京都/大阪' }, new Date('2027-05-20T00:00:00Z')))
      .toEqual({ json: '京都_大阪_20270520.json', csv: '京都_大阪_打卡紀錄.csv' })
  })
})
