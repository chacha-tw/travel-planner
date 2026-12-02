import { expect, test } from 'vitest'
import { clockText, clockZone, plannedInstant, taipeiSuffix, zoneLabel } from '../../src/domain/zones'

test('taipeiSuffix: Tokyo 09:12 → 台 08:12', () => {
  expect(taipeiSuffix(plannedInstant('2027-05-12', '09:12', 'Asia/Tokyo'), 'Asia/Tokyo')).toBe('（台 08:12）')
})
test('taipeiSuffix: same offset → empty', () => {
  expect(taipeiSuffix(plannedInstant('2027-05-12', '09:00', 'Asia/Taipei'), 'Asia/Taipei')).toBe('')
  expect(taipeiSuffix(plannedInstant('2027-05-12', '09:00', 'Asia/Singapore'), 'Asia/Singapore')).toBe('')
})
test('taipeiSuffix: Tokyo 00:30 is previous day in Taipei', () => {
  expect(taipeiSuffix(plannedInstant('2027-05-12', '00:30', 'Asia/Tokyo'), 'Asia/Tokyo')).toBe('（台 23:30 前一天）')
})
test('taipeiSuffix: Los Angeles 23:00 is next day in Taipei', () => {
  expect(taipeiSuffix(plannedInstant('2027-05-12', '23:00', 'America/Los_Angeles'), 'America/Los_Angeles')).toBe('（台 14:00 隔天）')
})
test('taipeiSuffix: Paris across DST switch (2027-03-28)', () => {
  expect(taipeiSuffix(plannedInstant('2027-03-27', '12:00', 'Europe/Paris'), 'Europe/Paris')).toBe('（台 19:00）')
  expect(taipeiSuffix(plannedInstant('2027-03-29', '12:00', 'Europe/Paris'), 'Europe/Paris')).toBe('（台 18:00）')
})
test('clockText formats HH:mm and weekday in zone', () => {
  expect(clockText(new Date('2027-05-12T05:20:00Z'), 'Asia/Tokyo')).toBe('14:20 (三)')
})
test('zoneLabel known and fallback', () => {
  expect(zoneLabel('Asia/Tokyo')).toBe('東京')
  expect(zoneLabel('Pacific/Port_Moresby')).toBe('Port Moresby')
  expect(zoneLabel('America/Argentina/Buenos_Aires')).toBe('Buenos Aires')
})
test('clockZone: in-progress trip wins, else nearest upcoming, else null', () => {
  const t = (id: string, s: string, e: string, tz: string) => ({ id, name: id, startDate: s, endDate: e, timeZone: tz,
    ownerEmail: 'a@x', memberEmails: ['a@x'], calendarId: null, driveFolderId: null })
  const now = new Date('2027-05-12T03:00:00Z')
  expect(clockZone([t('a', '2027-06-01', '2027-06-05', 'Europe/Paris'), t('b', '2027-05-10', '2027-05-14', 'Asia/Tokyo')], now)).toBe('Asia/Tokyo')
  expect(clockZone([t('a', '2027-07-01', '2027-07-05', 'Europe/Paris'), t('c', '2027-06-01', '2027-06-02', 'Asia/Seoul')], now)).toBe('Asia/Seoul')
  expect(clockZone([t('a', '2027-01-01', '2027-01-05', 'Europe/Paris')], now)).toBeNull()
})
test('zoneLabel: every phase-1 select zone has a Chinese label', () => {
  const zones = ['Asia/Tokyo', 'Asia/Seoul', 'Asia/Taipei', 'Asia/Hong_Kong', 'Asia/Singapore', 'Asia/Bangkok',
    'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Los_Angeles', 'Australia/Sydney']
  for (const tz of zones) {
    const label = zoneLabel(tz)
    expect(label).not.toMatch(/[/_]/)
    expect(label).not.toBe(tz.split('/').pop())
    expect(label).toMatch(/[\u4e00-\u9fff]/)
  }
})
