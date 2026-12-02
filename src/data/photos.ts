import {
  collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc, type Firestore, type QueryDocumentSnapshot,
  type SnapshotOptions, type Unsubscribe,
} from 'firebase/firestore'
import type { Photo } from '../domain/types'
import { normalizeEmail } from './trips'
import { reportWrite } from './writes'

/** 離線寫入的 serverTimestamp 先用本機估計值，不會是 null。 */
const READ: SnapshotOptions = { serverTimestamps: 'estimate' }

function dayRef(db: Firestore, tripId: string, date: string) {
  return doc(db, 'trips', tripId, 'days', date)
}

export function toPhoto(snap: QueryDocumentSnapshot): Photo {
  const d = snap.data(READ)
  return {
    id: snap.id, driveFileId: d.driveFileId, stopId: d.stopId ?? null, uploadedBy: d.uploadedBy,
    createdAt: d.createdAt.toDate(),
  }
}

/** 監聽某天的照片；出錯（例如沒有權限）時記錄並回呼空陣列。 */
export function watchPhotos(db: Firestore, tripId: string, date: string, cb: (photos: Photo[]) => void): Unsubscribe {
  return onSnapshot(collection(dayRef(db, tripId, date), 'photos'), (snap) => cb(snap.docs.map(toPhoto)), (err) => {
    console.error('watchPhotos', err)
    cb([])
  })
}

export function addPhotoDoc(
  db: Firestore, tripId: string, date: string,
  a: { driveFileId: string; stopId: string | null; uploadedBy: string },
): string {
  const ref = doc(collection(dayRef(db, tripId, date), 'photos'))
  reportWrite(setDoc(ref, {
    driveFileId: a.driveFileId, stopId: a.stopId, uploadedBy: normalizeEmail(a.uploadedBy), createdAt: serverTimestamp(),
  }), 'addPhoto')
  return ref.id
}

export function deletePhotoDoc(db: Firestore, tripId: string, date: string, photoId: string): void {
  reportWrite(deleteDoc(doc(dayRef(db, tripId, date), 'photos', photoId)), 'deletePhoto')
}

export function setCoverPhoto(db: Firestore, tripId: string, date: string, photoId: string | null): void {
  reportWrite(updateDoc(dayRef(db, tripId, date), { coverPhotoId: photoId }), 'setCoverPhoto')
}
