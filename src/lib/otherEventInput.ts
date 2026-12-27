import { OTHER_EVENT_LABELS, VISIT_LABELS } from '@/lib/reservationLabels'

// 管理画面の「参拝・行事・その他」（予約ではない予定）の入力内容。画面とサーバーの両方で同じ確認をする。
export const ENTRY_LABELS = { ...VISIT_LABELS, ...OTHER_EVENT_LABELS }

export type OtherEventInput = {
  label: string // 団体予約・サンクチュアリコート（参拝のみ）・行事関係・会議・その他
  title: string
  description: string
  startDate: string // YYYY-MM-DD
  endDate: string // YYYY-MM-DD（この日を含む）
  time: string | null // HH:MM。終日は time・endTime とも null
  endTime: string | null
}

function isDate(v: string): boolean {
  const d = new Date(`${v}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v)
}
const isTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

// 問題があれば、画面に出す文を返す。なければ null
export function validateOtherEvent(e: OtherEventInput): string | null {
  if (!Object.hasOwn(ENTRY_LABELS, e.label)) return '種類を選んでください'
  if (!e.title.trim()) return '件名を入力してください'
  if (e.title.length > 200) return '件名は200文字までにしてください'
  if (e.description.length > 4000) return 'メモは4000文字までにしてください'
  if (!isDate(e.startDate) || !isDate(e.endDate)) return '日付を入力してください'
  if (e.endDate < e.startDate) return '終わりの日は、始まりの日以降にしてください'
  if (e.time === null && e.endTime === null) return null
  if (!isTime(e.time ?? '') || !isTime(e.endTime ?? '')) return '時間を入力してください'
  if (`${e.endDate}${e.endTime}` <= `${e.startDate}${e.time}`) return '終わりの時間は、始まりの時間より後にしてください'
  return null
}
