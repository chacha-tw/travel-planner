/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { writeErrorMessage } from '../../src/domain/writeErrors'

const err = (code: string) => Object.assign(new Error(code), { code })

describe('writeErrorMessage', () => {
  it('maps labels to Traditional Chinese', () => {
    expect(writeErrorMessage('addStop', err('unavailable'))).toBe('同步失敗：新增站點')
    expect(writeErrorMessage('createTrip days', err('unavailable'))).toBe('同步失敗：建立旅程日期')
    expect(writeErrorMessage('checkIn', err('unavailable'))).toBe('同步失敗：打卡')
  })
  it('falls back for unknown labels', () => {
    expect(writeErrorMessage('somethingElse', new Error('x'))).toBe('同步失敗')
  })
  it('suppresses checkIn permission-denied (a companion already checked in)', () => {
    expect(writeErrorMessage('checkIn', err('permission-denied'))).toBeNull()
    expect(writeErrorMessage('addStop', err('permission-denied'))).toBe('同步失敗：新增站點')
  })
  it('every reportWrite label in src/data has its own message', () => {
    const reportLabels = readdirSync('src/data').flatMap((f) => {
      const src = readFileSync(`src/data/${f}`, 'utf8')
      return [...src.matchAll(/(?<!function )reportWrite\(/g)].map((m) => {
        const rest = src.slice(m.index)
        return /,\s*'([^']+)'\s*,?\s*\)/.exec(rest)![1]
      })
    })
    expect(reportLabels.length).toBeGreaterThanOrEqual(10)
    for (const l of reportLabels) expect(writeErrorMessage(l, new Error('x')), l).not.toBe('同步失敗')
  })
})
