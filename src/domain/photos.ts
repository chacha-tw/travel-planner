import type { Photo, Trip } from './types'

const byCreatedAt = (a: Photo, b: Photo) => a.createdAt.getTime() - b.createdAt.getTime()

/** 指定的封面存在就用它；否則最早上傳的；沒有照片回 null。 */
export function coverPhoto(photos: Photo[], coverPhotoId: string | null): Photo | null {
  const chosen = coverPhotoId === null ? undefined : photos.find((p) => p.id === coverPhotoId)
  return chosen ?? [...photos].sort(byCreatedAt)[0] ?? null
}

export function canDeletePhoto(photo: Photo, trip: Trip, email: string): boolean {
  const e = email.toLowerCase()
  return photo.uploadedBy.toLowerCase() === e || trip.ownerEmail.toLowerCase() === e
}

export function photosOfStop(photos: Photo[], stopId: string | null): Photo[] {
  return photos.filter((p) => p.stopId === stopId).sort(byCreatedAt)
}

export function canDeleteStop(stopId: string, photos: Photo[]): { ok: true } | { ok: false; message: string } {
  const n = photos.filter((p) => p.stopId === stopId).length
  return n === 0 ? { ok: true } : { ok: false, message: `此站還有 ${n} 張照片，請先刪除照片` }
}

export function driveThumbUrl(driveFileId: string, width: 400 | 1600): string {
  return `https://drive.google.com/thumbnail?id=${driveFileId}&sz=w${width}`
}

/** 長邊不超過 max、等比、整數，小圖不放大。 */
export function fitWithin(w: number, h: number, max = 1600): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(w, h))
  return { width: Math.round(w * scale), height: Math.round(h * scale) }
}

/** 壓縮後一律是 JPEG，檔名副檔名改成 .jpg；沒有副檔名就加上。 */
export function jpgFileName(name: string): string {
  const base = name.replace(/\.[^.]*$/, '')
  return `${base || 'photo'}.jpg`
}

export function uploadProgressText(i: number, n: number): string {
  return `上傳中 ${i}/${n}`
}

export function uploadFailureText(failed: number): string {
  return failed > 0 ? `${failed} 張上傳失敗，請稍後再試` : ''
}
