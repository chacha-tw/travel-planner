import { auth } from '../firebase/app'
import { gasRequestInit, parseGasResponse, type GasDelete, type GasUpload } from '../domain/gas'
import { GAS_URL } from './config'

async function idToken(): Promise<string> {
  const user = auth.currentUser
  if (!user) throw new Error('not signed in')
  return user.getIdToken()
}

async function callGas(body: GasUpload | GasDelete): Promise<string | undefined> {
  if (!GAS_URL) throw new Error('GAS_URL not set')
  const res = await fetch(GAS_URL, gasRequestInit(body))
  const result = parseGasResponse(await res.json().catch(() => null))
  if (!result.ok) throw new Error(result.error)
  return result.driveFileId
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/** 上傳到 Drive，回傳 driveFileId；GAS 回 ok:false 或網路錯誤都會 reject。 */
export async function uploadPhotoFile(a: { tripId: string; date: string; blob: Blob; fileName: string }): Promise<string> {
  const base64 = await blobToBase64(a.blob)
  const id = await callGas({ action: 'upload', idToken: await idToken(), tripId: a.tripId, date: a.date, fileName: a.fileName, base64 })
  if (!id) throw new Error('bad response')
  return id
}

export async function deletePhotoFile(a: { tripId: string; date: string; photoId: string }): Promise<void> {
  await callGas({ action: 'delete', idToken: await idToken(), tripId: a.tripId, date: a.date, photoId: a.photoId })
}
