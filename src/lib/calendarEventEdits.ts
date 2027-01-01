import { isTentativeTitle, parseCalendarEvent, stripTentativeMark } from '@/lib/calendarEventParser'
import { PARTY_UNKNOWN } from '@/lib/reservationOptions'
import { GOMA_PURPOSE_OPTIONS, parseSlotMinutes, reservationTypeLabel } from '@/lib/reservationSlots'
import type { EventPoint } from '@/lib/googleCalendar'
import type { ReservationType } from '@/types'

// カレンダーの画面で変更された予定から、「どの項目が変わったか」を読み取る。
// ホームページが書いた内容（base）と今の予定（now）を同じ読み方で比べ、違う項目だけを変更とみなす。

export type EditableFields = {
  date: string
  time_slot: string
  type: ReservationType
  goma_purpose: string | null
  party_size: number
  name: string
  status: string
}
export type EditResult = { kind: 'patch'; patch: Partial<EditableFields> } | { kind: 'unreadable'; reason: string }

// 予約の今の値が、履歴に残した値と同じかどうか
export const matchesValues = (row: Record<string, unknown>, values: Record<string, unknown> | null) =>
  Object.entries(values ?? {}).every(([key, value]) => (row[key] ?? null) === (value ?? null))

type Read = {
  date: string
  clock: string | null // H:MM。終日は null
  half: string | null // 午前・午後
  type: ReservationType
  goma: string
  party: number | null // null: 書かれていない（変更しない）。0: 人数不明
  name: string | null
  tentative: boolean // 【仮】が付いている
}

const TITLES = new Map<string, { type: ReservationType; goma: string }>([
  ...GOMA_PURPOSE_OPTIONS.map(o => [reservationTypeLabel('prayer', o.value), { type: 'prayer', goma: o.value }] as const),
  ...(['shakyou', 'shabutu', 'jyuzu', 'zazen'] as const).map(type => [reservationTypeLabel(type), { type, goma: '' }] as const),
])
// ホームページが書く件名の形：【仮】午前 写経 3名 お名前
const TITLE_RE = new RegExp(`^(【仮】|【未確認】)?(?:(午前|午後) )?(${[...TITLES.keys()].join('|')}) (?:(\\d+)名|${PARTY_UNKNOWN})(?: (.*))?$`)

const normalizeName = (name: string) => name.normalize('NFKC').replace(/\s|様|さま/g, '')

function read(p: EventPoint): Read | string {
  const date = p.start.slice(0, 10)
  const clock = p.start.length > 10 ? `${Number(p.start.slice(11, 13))}:${p.start.slice(14, 16)}` : null
  const m = p.summary.match(TITLE_RE)
  if (m) {
    const name = m[5]?.trim() ?? ''
    const cleanName = stripTentativeMark(name)
    return { date, clock, half: m[2] ?? null, ...TITLES.get(m[3])!, party: Number(m[4] ?? 0), name: cleanName || null, tentative: m[1] === '【仮】' || cleanName !== name }
  }
  // 人が自由に書き直した件名
  if (/キャンセル|取消|取り消し|中止/.test(p.summary)) return 'キャンセルと書かれています。キャンセルするときは、予定を削除してください'
  const parsed = parseCalendarEvent({
    title: p.summary, description: '', labelName: '団体予約', date, time: p.start.slice(11) || null, endTime: null,
  })
  if (parsed.kind !== 'reservation') return parsed.kind === 'unreadable' ? parsed.reason : '内容（護摩・念珠など）がわかりません'
  if (parsed.followUp) return '内容が2つ書かれています。1つずつ予定を分けてください'
  const v = parsed.value
  return {
    date, clock, half: /^午[前後]$/.test(v.time_slot) ? v.time_slot : null,
    type: v.type, goma: v.goma_purpose ?? '',
    party: /\d\s*(?:名|人)/.test(p.summary.normalize('NFKC')) ? v.party_size
      : p.summary.includes(PARTY_UNKNOWN) ? 0 : null,
    name: v.name === 'お名前未記入' ? null : v.name,
    tentative: isTentativeTitle(p.summary),
  }
}

// 予約の時間帯に直す。写経・写仏は、もとが「午前」「午後」の枠なら枠で表す
function slotOf(r: Read, type: ReservationType, currentSlot: string): string | null {
  if ((type === 'shakyou' || type === 'shabutu') && (parseSlotMinutes(currentSlot) === null || !r.clock)) {
    return r.clock ? (Number(r.clock.split(':')[0]) < 12 ? '午前' : '午後') : r.half
  }
  return r.clock
}

// base: ホームページが最後に書いた内容、now: 今の予定、ours: 今の予約から作った内容。
// ホームページ側でも変えた項目は、ホームページを優先する。
export function readCalendarEdit(base: EventPoint, now: EventPoint, ours: EventPoint, row: EditableFields): EditResult {
  const n = read(now)
  if (typeof n === 'string') return { kind: 'unreadable', reason: n }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(n.date)) return { kind: 'unreadable', reason: '日付がわかりません' }
  const b = read(base)
  const o = read(ours)
  if (typeof b === 'string' || typeof o === 'string') return { kind: 'unreadable', reason: '元の内容と比べられません' }

  const patch: Partial<EditableFields> = {}
  if (n.date !== b.date && o.date === b.date) patch.date = n.date
  const typeChanged = (n.type !== b.type || n.goma !== b.goma) && o.type === b.type && o.goma === b.goma
  if (typeChanged) {
    patch.type = n.type
    patch.goma_purpose = n.type === 'prayer' ? n.goma : null
  }
  const type = patch.type ?? row.type
  const timeChanged = n.clock !== b.clock || n.half !== b.half
  if ((timeChanged && o.clock === b.clock && o.half === b.half) || type !== row.type) {
    const slot = slotOf(n, type, row.time_slot)
    if (!slot) return { kind: 'unreadable', reason: '時間がわかりません' }
    patch.time_slot = slot
  }
  if (n.party !== null && n.party !== b.party && o.party === b.party) {
    if (n.party < 0 || n.party > 1000) return { kind: 'unreadable', reason: '人数がわかりません' }
    patch.party_size = n.party
  }
  if (n.name !== null && normalizeName(n.name) !== normalizeName(b.name ?? '') && o.name === b.name) patch.name = n.name

  // 【仮】の付け外し。未確認の予約は、お客様への確定メールが要るため、カレンダーからは確定にしない
  if (n.tentative !== b.tentative && o.tentative === b.tentative) {
    if (n.tentative && row.status !== 'completed') patch.status = 'provisional'
    if (!n.tentative && row.status === 'provisional') patch.status = 'confirmed'
  }

  for (const key of Object.keys(patch) as (keyof EditableFields)[]) if (patch[key] === row[key]) delete patch[key]
  return { kind: 'patch', patch }
}
