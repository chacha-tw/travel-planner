export type GasUpload = { action: 'upload'; idToken: string; tripId: string; date: string; fileName: string; base64: string }
export type GasDelete = { action: 'delete'; idToken: string; tripId: string; date: string; photoId: string }
export type GasResult = { ok: true; driveFileId?: string } | { ok: false; error: string }

/** GAS 不回應 CORS 預檢，所以只能用「簡單請求」：POST + text/plain，不加其他標頭。 */
export function gasRequestInit(body: GasUpload | GasDelete): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) }
}

export function parseGasResponse(json: unknown): GasResult {
  const bad: GasResult = { ok: false, error: 'bad response' }
  if (typeof json !== 'object' || json === null) return bad
  const r = json as { ok?: unknown; driveFileId?: unknown; error?: unknown }
  if (r.ok === true) {
    if (r.driveFileId === undefined) return { ok: true }
    return typeof r.driveFileId === 'string' ? { ok: true, driveFileId: r.driveFileId } : bad
  }
  if (r.ok === false && typeof r.error === 'string') return { ok: false, error: r.error }
  return bad
}
