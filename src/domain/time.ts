import { fromZonedTime } from 'date-fns-tz'

export const MAX_TRIP_DAYS = 60

/** 該日 00:00（行程時區）對應的 UTC 時間點，即當日鎖定時間。 */
export function dayLockAt(date: string, timeZone: string): Date {
  return fromZonedTime(`${date}T00:00:00`, timeZone)
}

function parseUtc(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!m) throw new Error(`Invalid date: ${date}`)
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3])
  if (new Date(t).toISOString().slice(0, 10) !== date) throw new Error(`Invalid date: ${date}`)
  return t
}

/** 含頭尾的 YYYY-MM-DD 日期列表；起訖顛倒或超過 MAX_TRIP_DAYS 天則丟錯。 */
export function tripDates(startDate: string, endDate: string): string[] {
  const start = parseUtc(startDate)
  const end = parseUtc(endDate)
  if (end < start) throw new Error('endDate must not be before startDate')
  const count = Math.round((end - start) / 86400000) + 1
  if (count > MAX_TRIP_DAYS) throw new Error(`Trip exceeds ${MAX_TRIP_DAYS} days`)
  return Array.from({ length: count }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10))
}
