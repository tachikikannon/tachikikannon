import type { GomaPurpose, ReservationType } from '@/types'

// 護摩祈願（type='prayer'。公開ページでは「御祈願」表記）の内容の選択肢。
// 管理画面の予約フォームで使う（公開フォームはi18n経由の別リストを持つ）
export const GOMA_PURPOSE_OPTIONS: { value: GomaPurpose; label: string }[] = [
  { value: 'gokigan',     label: '護摩' },
  { value: 'newcar',      label: '新車祈願' },
  { value: 'anzan',       label: '安産祈願' },
  { value: 'shichigosan', label: '七五三祈願' },
  { value: 'other',       label: 'その他' },
]

const RESERVATION_TYPE_LABELS: Record<ReservationType, string> = {
  prayer: '護摩祈願', shakyou: '写経', shabutu: '写仏', jyuzu: '数珠づくり', zazen: '坐禅',
}
// カレンダー・予約一覧の表示専用ラベル。内容ごとに完結したラベルを直接返す
// （内容の指定が無い・「護摩」（デフォルト）の場合は「護摩祈願」を使う）
const GOMA_PURPOSE_DISPLAY_LABELS: Record<GomaPurpose, string> = {
  gokigan: '護摩祈願', newcar: '新車祈願', anzan: '安産祈願', shichigosan: '七五三祈願', other: 'その他祈願',
}
export function reservationTypeLabel(type: ReservationType, gomaPurpose?: string | null): string {
  if (type === 'prayer') {
    return GOMA_PURPOSE_DISPLAY_LABELS[(gomaPurpose || 'gokigan') as GomaPurpose] ?? RESERVATION_TYPE_LABELS.prayer
  }
  return RESERVATION_TYPE_LABELS[type] ?? type
}

// Vercelのサーバー関数はTZ=UTCで動作するため、素の new Date() のローカルgetterを
// SSR時に使うと日本時間の0〜9時台は「前日」を今日だと誤認してしまう
// （UTCではまだ日付が変わっていないため）。この関数は実行環境のタイムゾーンに関わらず
// 常に日本時間の壁時計値を返す。戻り値は必ず getUTC*/setUTC* 系のメソッドで
// 読み書きすること（getDate()等ローカル系と混在させると、今度はJST環境のブラウザで
// 二重にズレるため）。
export function nowInJST(): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  }).formatToParts(new Date())
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value)
  // 環境によってはhour12:falseでも深夜0時が"24"表記になるため0-23に丸める
  const hour = get('hour') % 24
  return new Date(Date.UTC(get('year'), get('month') - 1, get('day'), hour, get('minute'), get('second')))
}

// nowInJST() が返すDate（UTC系メソッドで日本時間を表す）専用のフォーマッタ／週計算。
export function toDateStr(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

export function getMonday(d: Date): Date {
  const day = d.getUTCDay()
  const diff = day === 0 ? -6 : 1 - day
  const mon = new Date(d)
  mon.setUTCDate(d.getUTCDate() + diff)
  mon.setUTCHours(0, 0, 0, 0)
  return mon
}

// 予約不可日（blocked_dates）の種別コード。
// 単体の体験種別に加えて、複数種別をまとめて指定できるグループも用意する。
export const BLOCKED_DATE_TYPES = [
  'all',
  'prayer',
  'shakyou',
  'shabutu',
  'jyuzu',
  'zazen',
  'shakyou_shabutu',
  'shakyou_shabutu_prayer',
] as const
export type BlockedDateType = typeof BLOCKED_DATE_TYPES[number]

export const BLOCKED_DATE_TYPE_LABELS: Record<BlockedDateType, string> = {
  all:                      '全種別',
  prayer:                   '護摩のみ',
  shakyou:                  '写経のみ',
  shabutu:                  '写仏のみ',
  jyuzu:                    '数珠づくりのみ',
  zazen:                    '坐禅のみ',
  shakyou_shabutu:          '写経・写仏のみ',
  shakyou_shabutu_prayer:   '写経・写仏・護摩のみ',
}

// blocked_dates.type が、ある予約種別（reservationType）を対象に含むかどうかを判定する。
export function blockedDateMatchesType(blockedType: string, reservationType: ReservationType): boolean {
  if (blockedType === 'all') return true
  if (blockedType === 'shakyou_shabutu') return reservationType === 'shakyou' || reservationType === 'shabutu'
  if (blockedType === 'shakyou_shabutu_prayer') return reservationType === 'shakyou' || reservationType === 'shabutu' || reservationType === 'prayer'
  return blockedType === reservationType
}

// "9:00" "10:30" のような時刻表記のみ分に変換できる。"午前"/"午後" などのラベル枠はnullを返す。
export function parseSlotMinutes(slot: string): number | null {
  const m = slot.match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return null
  return Number(m[1]) * 60 + Number(m[2])
}

export function getSeason(month: number): 'peak' | 'shoulder' | 'winter' {
  if (month >= 4 && month <= 10) return 'peak'
  if (month === 3 || month === 11) return 'shoulder'
  return 'winter'
}

// startHour:00 から endHour:00 まで30分刻みの時刻文字列を生成する。
function halfHourSlots(startHour: number, endHour: number): string[] {
  const slots: string[] = []
  for (let h = startHour; h <= endHour; h++) {
    slots.push(`${h}:00`)
    if (h < endHour) slots.push(`${h}:30`)
  }
  return slots
}

// 枠を使わない状態。仮予約は予定として表示するだけで、枠は確保しない
export const FREE_STATUSES = ['provisional', 'cancelled'] as const
export const holdsSlot = (status: string) => !(FREE_STATUSES as readonly string[]).includes(status)

// gomaPurpose: 護摩祈願（type='prayer'）の内容。新車祈願だけは受付時間が長く、
// 9:00〜14:00まで30分刻みで受け付ける（それ以外の内容は9:00〜11:30）。
// 枠・定員・前後バッファは護摩祈願全体で共通（同じ護摩祈願の予約として数える）。
export function getTimeSlots(type: ReservationType, month: number, gomaPurpose?: string | null): string[] {
  const season = getSeason(month)
  if (type === 'prayer') {
    if (gomaPurpose === 'newcar') return halfHourSlots(9, 14)
    return ['9:00', '9:30', '10:00', '10:30', '11:00', '11:30']
  }
  if (type === 'shakyou' || type === 'shabutu') {
    return ['午前', '午後']
  }
  if (type === 'jyuzu') {
    // 4月〜10月は9:00〜15:00、11月〜3月は9:00〜14:00
    if (season === 'peak') return halfHourSlots(9, 15)
    return halfHourSlots(9, 14)
  }
  if (type === 'zazen') {
    // 3月〜11月は13:00・14:00の2回、12月〜2月は13:00の1回のみ
    if (season === 'winter') return ['13:00']
    return ['13:00', '14:00']
  }
  return []
}

// 内容を問わず、その種別で予約が入りうる全時間帯（空き状況の詳細設定など管理画面の一覧用）。
// 護摩祈願は新車祈願の枠（9:00〜14:00）が他の内容の枠を包含するため、それを返す。
export function getAllTimeSlots(type: ReservationType, month: number): string[] {
  return getTimeSlots(type, month, type === 'prayer' ? 'newcar' : null)
}
