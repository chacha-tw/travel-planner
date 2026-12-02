import { formatInTimeZone, fromZonedTime, getTimezoneOffset } from 'date-fns-tz'
import type { Trip } from './types'

export const TAIPEI_TZ = 'Asia/Taipei'

const LABELS: Record<string, string> = {
  'Asia/Tokyo': '東京',
  'Asia/Seoul': '首爾',
  'Asia/Taipei': '台北',
  'Asia/Hong_Kong': '香港',
  'Asia/Singapore': '新加坡',
  'Asia/Bangkok': '曼谷',
  'Europe/London': '倫敦',
  'Europe/Paris': '巴黎',
  'America/New_York': '紐約',
  'America/Los_Angeles': '洛杉磯',
  'Australia/Sydney': '雪梨',
}

export function zoneLabel(tz: string): string {
  return LABELS[tz] ?? (tz.split('/').pop() ?? tz).replace(/_/g, ' ')
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

/** 例：'14:20 (二)'。 */
export function clockText(now: Date, tz: string): string {
  const iso = Number(formatInTimeZone(now, tz, 'i')) // 1=週一 … 7=週日
  return `${formatInTimeZone(now, tz, 'HH:mm')} (${WEEKDAYS[iso % 7]})`
}

/** 旅程時區的當地日期＋HH:mm 轉成絕對時間。 */
export function plannedInstant(date: string, hhmm: string, tz: string): Date {
  return fromZonedTime(`${date}T${hhmm}:00`, tz)
}

/** 該時刻兩地偏移相同回 ''；否則 '（台 HH:mm）'，跨日加「前一天／隔天」。 */
export function taipeiSuffix(at: Date, tripTz: string): string {
  if (getTimezoneOffset(tripTz, at) === getTimezoneOffset(TAIPEI_TZ, at)) return ''
  const tripDay = formatInTimeZone(at, tripTz, 'yyyy-MM-dd')
  const taipeiDay = formatInTimeZone(at, TAIPEI_TZ, 'yyyy-MM-dd')
  const day = taipeiDay < tripDay ? ' 前一天' : taipeiDay > tripDay ? ' 隔天' : ''
  return `（台 ${formatInTimeZone(at, TAIPEI_TZ, 'HH:mm')}${day}）`
}

/** 進行中的第一趟旅程的時區；否則最近的未來旅程；都沒有回 null。 */
export function clockZone(trips: Trip[], now: Date): string | null {
  const today = (t: Trip) => formatInTimeZone(now, t.timeZone, 'yyyy-MM-dd')
  const current = trips.find((t) => t.startDate <= today(t) && today(t) <= t.endDate)
  if (current) return current.timeZone
  const upcoming = trips.filter((t) => t.startDate > today(t)).sort((a, b) => a.startDate.localeCompare(b.startDate))
  return upcoming[0]?.timeZone ?? null
}
