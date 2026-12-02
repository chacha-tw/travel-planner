import { expect, test } from 'vitest'
import { dayLockAt, tripDates } from '../../src/domain/time'

test('dayLockAt uses trip time zone', () => {
  expect(dayLockAt('2026-05-12', 'Asia/Tokyo').toISOString()).toBe('2026-05-11T15:00:00.000Z')
  expect(dayLockAt('2026-05-12', 'Europe/Paris').toISOString()).toBe('2026-05-11T22:00:00.000Z') // 夏令時間
})
test('tripDates is inclusive', () => {
  expect(tripDates('2026-05-30', '2026-06-02')).toEqual(['2026-05-30', '2026-05-31', '2026-06-01', '2026-06-02'])
})
test('tripDates rejects reversed or too long range', () => {
  expect(() => tripDates('2026-05-02', '2026-05-01')).toThrow()
  expect(() => tripDates('2026-01-01', '2026-03-15')).toThrow() // 超過 60 天
})
