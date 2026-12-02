type WriteErrorCallback = (label: string, err: unknown) => void

const callbacks = new Set<WriteErrorCallback>()

/** 註冊寫入失敗的回呼，回傳取消註冊函式。 */
export function onWriteError(cb: WriteErrorCallback): () => void {
  callbacks.add(cb)
  return () => { callbacks.delete(cb) }
}

/** 不等待寫入完成；失敗時通知所有回呼，絕不產生 unhandled rejection。 */
export function reportWrite(p: Promise<unknown>, label: string): void {
  p.catch((err: unknown) => {
    for (const cb of [...callbacks]) {
      try { cb(label, err) } catch { /* 回呼本身出錯不可再往外拋 */ }
    }
  })
}
