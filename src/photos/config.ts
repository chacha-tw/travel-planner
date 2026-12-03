/** GAS 照片服務的網頁應用程式網址；使用者依 RUNBOOK 第 7 步部署後填入。 */
export const GAS_URL: string =
  'https://script.google.com/macros/s/AKfycbz_n2oKnDfLXfVvxKkh_7d_IY-nzmNYddt2mSxYYGSA0j8M0xETvaCjoSVtg4K2neWAYg/exec'

/** 尚未部署 GAS 時，上傳與刪除一定失敗，UI 就隱藏這些入口。 */
export const photosEnabled = (): boolean => GAS_URL !== ''
