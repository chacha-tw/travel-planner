import { describe, expect, it } from 'vitest'
import { gasRequestInit, parseGasResponse, type GasDelete, type GasUpload } from '../../src/domain/gas'

describe('gasRequestInit', () => {
  const up: GasUpload = { action: 'upload', idToken: 'tok', tripId: 't1', date: '2027-05-12', fileName: 'a.jpg', base64: 'AAA' }
  it('is a simple POST with only a text/plain Content-Type', () => {
    const init = gasRequestInit(up)
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ 'Content-Type': 'text/plain;charset=utf-8' })
  })
  it('body round-trips through JSON', () => {
    expect(JSON.parse(gasRequestInit(up).body as string)).toEqual(up)
    const del: GasDelete = { action: 'delete', idToken: 'tok', tripId: 't1', date: '2027-05-12', photoId: 'p1' }
    expect(JSON.parse(gasRequestInit(del).body as string)).toEqual(del)
  })
})

describe('parseGasResponse', () => {
  it('ok with driveFileId', () => {
    expect(parseGasResponse({ ok: true, driveFileId: 'x' })).toEqual({ ok: true, driveFileId: 'x' })
  })
  it('ok without driveFileId', () => { expect(parseGasResponse({ ok: true })).toEqual({ ok: true }) })
  it('error', () => {
    expect(parseGasResponse({ ok: false, error: 'forbidden' })).toEqual({ ok: false, error: 'forbidden' })
  })
  it('garbage', () => {
    expect(parseGasResponse('garbage')).toEqual({ ok: false, error: 'bad response' })
    expect(parseGasResponse(null)).toEqual({ ok: false, error: 'bad response' })
    expect(parseGasResponse({ ok: true, driveFileId: 5 })).toEqual({ ok: false, error: 'bad response' })
    expect(parseGasResponse({ ok: false })).toEqual({ ok: false, error: 'bad response' })
  })
})
