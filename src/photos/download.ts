export function downloadText(fileName: string, text: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function isLikelyMobile(): boolean {
  return window.matchMedia('(pointer: coarse)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}
