import { describe, expect, it } from 'vitest'
import { canDeletePhoto, canDeleteStop, coverPhoto, driveThumbUrl, fitWithin, jpgFileName, photosOfStop, uploadFailureText, uploadProgressText } from '../../src/domain/photos'
import type { Photo, Trip } from '../../src/domain/types'

const photo = (id: string, iso: string, over: Partial<Photo> = {}): Photo => ({
  id, driveFileId: `d${id}`, stopId: null, uploadedBy: 'a@x.com', createdAt: new Date(iso), ...over,
})
const trip = { ownerEmail: 'owner@x.com' } as Trip

describe('coverPhoto', () => {
  const ps = [photo('2', '2026-01-02T00:00:00Z'), photo('1', '2026-01-01T00:00:00Z')]
  it('uses the chosen photo when it exists', () => { expect(coverPhoto(ps, '2')?.id).toBe('2') })
  it('falls back to the earliest when the chosen one is gone', () => { expect(coverPhoto(ps, 'zzz')?.id).toBe('1') })
  it('falls back to the earliest when none chosen', () => { expect(coverPhoto(ps, null)?.id).toBe('1') })
  it('null when no photos', () => { expect(coverPhoto([], null)).toBeNull() })
})

describe('canDeletePhoto', () => {
  const p = photo('1', '2026-01-01T00:00:00Z', { uploadedBy: 'up@x.com' })
  it('uploader', () => { expect(canDeletePhoto(p, trip, 'up@x.com')).toBe(true) })
  it('owner', () => { expect(canDeletePhoto(p, trip, 'owner@x.com')).toBe(true) })
  it('other member', () => { expect(canDeletePhoto(p, trip, 'other@x.com')).toBe(false) })
  it('case-insensitive', () => { expect(canDeletePhoto(p, trip, 'OWNER@x.com')).toBe(true) })
})

describe('photosOfStop', () => {
  it('filters by stop and sorts by createdAt', () => {
    const ps = [photo('b', '2026-01-02T00:00:00Z', { stopId: 's' }), photo('a', '2026-01-01T00:00:00Z', { stopId: 's' }),
      photo('c', '2026-01-01T00:00:00Z', { stopId: 't' }), photo('d', '2026-01-01T00:00:00Z')]
    expect(photosOfStop(ps, 's').map((p) => p.id)).toEqual(['a', 'b'])
    expect(photosOfStop(ps, null).map((p) => p.id)).toEqual(['d'])
  })
})

describe('canDeleteStop', () => {
  it('ok with no photos', () => { expect(canDeleteStop('s', [photo('1', '2026-01-01T00:00:00Z')])).toEqual({ ok: true }) })
  it('blocked with photos', () => {
    const ps = [photo('1', '2026-01-01T00:00:00Z', { stopId: 's' }), photo('2', '2026-01-01T00:00:00Z', { stopId: 's' })]
    expect(canDeleteStop('s', ps)).toEqual({ ok: false, message: '此站還有 2 張照片，請先刪除照片' })
  })
})

describe('fitWithin', () => {
  it('landscape', () => { expect(fitWithin(4032, 3024)).toEqual({ width: 1600, height: 1200 }) })
  it('portrait', () => { expect(fitWithin(3024, 4032)).toEqual({ width: 1200, height: 1600 }) })
  it('no upscale', () => { expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 }) })
})

describe('driveThumbUrl', () => {
  it('builds url', () => { expect(driveThumbUrl('abc', 400)).toBe('https://drive.google.com/thumbnail?id=abc&sz=w400') })
})

describe('upload messages', () => {
  it('progress text', () => {
    expect(uploadProgressText(2, 5)).toBe('上傳中 2/5')
  })
  it('failure text is empty when none failed', () => {
    expect(uploadFailureText(0)).toBe('')
    expect(uploadFailureText(3)).toBe('3 張上傳失敗，請稍後再試')
  })
})

describe('jpgFileName', () => {
  it('replaces the extension with .jpg', () => {
    expect(jpgFileName('IMG_1234.HEIC')).toBe('IMG_1234.jpg')
    expect(jpgFileName('a.b.png')).toBe('a.b.jpg')
  })
  it('appends .jpg when there is no extension', () => {
    expect(jpgFileName('IMG_1234')).toBe('IMG_1234.jpg')
    expect(jpgFileName('')).toBe('photo.jpg')
  })
})
