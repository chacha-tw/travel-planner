/** GAS 照片服務的網頁應用程式網址；使用者依 RUNBOOK 第 7 步部署後填入。 */
export const GAS_URL: string =
  'https://script.google.com/macros/s/AKfycbzqCPjJ28wWQnGJhW5yjAwBAOAXIhWlCb8Uhp8zfZKtfAtvT_ONocDGeEycNRC3Nc0p_Q/exec'

/** 尚未部署 GAS 時，上傳與刪除一定失敗，UI 就隱藏這些入口。 */
export const photosEnabled = (): boolean => GAS_URL !== ''
