import { getAllTimeSlots, parseSlotMinutes } from '@/lib/reservationSlots'
import type { ReservationType } from '@/types'

// Googleカレンダーの「予約不可」「予約NG」の予定を、受付を止める日・時間帯に読み替える。

const BLOCK_RE = /予約\s*[はをの]?\s*(?:受付|受け付け)?\s*(?:不可|NG)/i
// 条件つきの書き方は、止める範囲を決められないため読み取らない
const CONDITION_RE = /以外|以上|以下|未満|解除|可能/

const ALL_TYPES: ReservationType[] = ['prayer', 'shakyou', 'shabutu', 'jyuzu', 'zazen']
const TYPE_PATTERNS: [ReservationType, RegExp][] = [
  ['prayer', /護摩|祈[願祷禱]/],
  ['shakyou', /写経/],
  ['shabutu', /写仏/],
  ['jyuzu', /[数念]珠/],
  ['zazen', /[坐座]禅/],
]
const DAY_MINUTES = 24 * 60
const SLOT_MINUTES = 30

const normalize = (title: string) => title.normalize('NFKC').replace(/\s+/g, ' ').trim()

export type BlockTitle = 'none' | 'block' | 'conditional'
export function readBlockTitle(title: string): BlockTitle {
  const text = normalize(title)
  if (!BLOCK_RE.test(text)) return 'none'
  return CONDITION_RE.test(text) ? 'conditional' : 'block'
}

// 「元旦護摩のため」のような理由は、止める種類とは関係がないため除いて読む
const withoutReason = (text: string) => text.replace(/^.*(?:のため|の為|につき|により)/, '')

function readTypes(text: string): ReservationType[] {
  const rest = withoutReason(text)
  const types = TYPE_PATTERNS.filter(([, re]) => re.test(rest)).map(([type]) => type)
  return types.length > 0 ? types : ALL_TYPES
}

type Range = { from: number; to: number } // 0時からの分。to は含まない

function toMinutes(half: string | undefined, hour: string, colon?: string, minute?: string): number {
  let h = Number(hour)
  // 「3時」のように午前・午後が無い早い時刻は、受付時間に合わせて午後とみなす
  if (h < 12 && (half === '午後' || (!half && h < 8))) h += 12
  return h * 60 + (minute === '半' ? 30 : Number(colon ?? minute?.replace('分', '') ?? 0))
}

const CLOCK = '(午前|午後)?\\s*(\\d{1,2})(?::(\\d{2})|時(\\d{1,2}分|半)?)'
const RANGE_RE = new RegExp(`(午前|午後)?\\s*(\\d{1,2})(?::(\\d{2})|時(\\d{1,2}分|半)?)?\\s*(?:[~〜-]|から)\\s*${CLOCK}`)

// 終日の予定の件名に書かれた時間。書かれていなければ null（1日すべて）
function readTitleRange(text: string): Range | null {
  const range = text.match(RANGE_RE)
  if (range) {
    const from = toMinutes(range[1], range[2], range[3], range[4])
    let to = toMinutes(range[5] ?? range[1], range[6], range[7], range[8])
    if (to <= from && to + DAY_MINUTES / 2 > from) to += DAY_MINUTES / 2
    return to > from ? { from, to } : null
  }
  const before = text.match(new RegExp(`${CLOCK}\\s*(?:まで|以前)`)) ?? text.match(new RegExp(`[~〜]\\s*${CLOCK}`))
  if (before) return { from: 0, to: toMinutes(before[1], before[2], before[3], before[4]) }
  const after = text.match(new RegExp(`${CLOCK}\\s*(?:[~〜]|から|以降)`))
  if (after) return { from: toMinutes(after[1], after[2], after[3], after[4]), to: DAY_MINUTES }
  const single = withoutReason(text).match(new RegExp(CLOCK))
  if (single) {
    const from = toMinutes(single[1], single[2], single[3], single[4])
    return { from, to: from + SLOT_MINUTES }
  }
  const am = text.includes('午前'), pm = text.includes('午後')
  if (am !== pm) return am ? { from: 0, to: DAY_MINUTES / 2 } : { from: DAY_MINUTES / 2, to: DAY_MINUTES }
  return null
}

function overlaps(slot: string, range: Range): boolean {
  if (slot === '午前') return range.from < DAY_MINUTES / 2
  if (slot === '午後') return range.to > DAY_MINUTES / 2
  const start = parseSlotMinutes(slot)
  return start !== null && start < range.to && start + SLOT_MINUTES > range.from
}

export type BlockEvent = {
  title: string
  startDate: string // YYYY-MM-DD（日本時間）
  endDate: string // 時刻のある予定は終わりの日、終日の予定は終わりの翌日（Googleの表し方のまま）
  time: string | null // HH:MM。終日の予定は null
  endTime: string | null
}
export type BlockTarget = { date: string; type: ReservationType | 'all'; slot: string | null } // slot が null は1日すべて

// from〜to（両端を含む）の日について、止める対象を返す
export function readBlockTargets(e: BlockEvent, from: string, to: string): BlockTarget[] {
  if (readBlockTitle(e.title) !== 'block') return []
  const text = normalize(e.title)
  const types = readTypes(text)
  const titleRange = e.time === null ? readTitleRange(text) : null
  const clock = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
  const targets: BlockTarget[] = []
  const day = new Date(`${e.startDate < from ? from : e.startDate}T00:00:00Z`)
  for (; ; day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10)
    if (date > to || (e.time === null ? date >= e.endDate : date > e.endDate)) return targets
    const range = e.time === null ? titleRange : {
      from: date === e.startDate ? clock(e.time) : 0,
      to: date === e.endDate ? clock(e.endTime ?? e.time) : DAY_MINUTES,
    }
    if (!range) {
      if (types.length === ALL_TYPES.length) targets.push({ date, type: 'all', slot: null })
      else targets.push(...types.map(type => ({ date, type, slot: null })))
      continue
    }
    for (const type of types) {
      for (const slot of getAllTimeSlots(type, day.getUTCMonth() + 1)) {
        if (overlaps(slot, range)) targets.push({ date, type, slot })
      }
    }
  }
}
