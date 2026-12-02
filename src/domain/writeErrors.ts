const LABELS: Record<string, string> = {
  createTrip: '建立旅程',
  'createTrip days': '建立旅程日期',
  setMembers: '更新成員',
  addStop: '新增站點',
  updateStop: '修改站點',
  deleteStop: '刪除站點',
  forkRoute: '建立分支',
  setAdoptedRoute: '切換採用路線',
  checkIn: '打卡',
  undoCheckIn: '取消打卡',
  addPhoto: '新增照片',
  deletePhoto: '刪除照片',
  setCoverPhoto: '設定封面',
}

/**
 * 寫入失敗時要顯示的訊息；null 代表不顯示。
 * 打卡被拒（permission-denied）表示旅伴已先打卡，畫面已顯示他的 ✔，不算錯誤。
 */
export function writeErrorMessage(label: string, err: unknown): string | null {
  const code = (err as { code?: unknown } | null)?.code
  if (label === 'checkIn' && code === 'permission-denied') return null
  const what = LABELS[label]
  return what ? `同步失敗：${what}` : '同步失敗'
}
