import 'server-only'
import { createAdminClient } from '@/lib/supabase-admin'
import { nowInJST, toDateStr } from '@/lib/reservationSlots'
import { parseCalendarEvent, type ParsedReservation } from '@/lib/calendarEventParser'
import {
  LINK_PROPERTY, SYNC_COLUMNS, applyRow, callApi, getAccessToken, getConfig, isReservationEventId,
  loadLabelIds, reservationIdFor, type CalendarEvent, type SyncRow,
} from '@/lib/googleCalendar'

// Googleカレンダー「ご予約」に職員が直接入れた予定を、予約として登録する（カレンダー → ホームページ）。
// 対象は今日以降の新しい予定だけ。カレンダー上での変更・削除は予約に反映しない
// （誤操作でお客様の予約が動いたり消えたりしないように。変更・キャンセルは管理画面で行う）。
//
// 予約番号は予定のIDから決まるため、同じ予定を何度読んでも二重に登録されない。
// 登録した予定には予約番号の印を付け、以後はホームページ側の内容に合わせて更新される。

// 入力の途中で取り込まないよう、最後に触ってからこの時間がたった予定だけを自動で取り込む
const SETTLE_MS = 2 * 60 * 1000

export type CalendarImportResult = {
  ok: boolean
  imported: number
  failed: number
  skipped: { title: string; date: string; reason: string }[]
}

function normalizeName(name: string): string {
  return name.normalize('NFKC').replace(/\s|様|さま/g, '')
}

async function listEvents(config: NonNullable<ReturnType<typeof getConfig>>, token: string, from: string) {
  const events: CalendarEvent[] = []
  let pageToken = ''
  do {
    const query = new URLSearchParams({
      timeMin: `${from}T00:00:00+09:00`, timeZone: 'Asia/Tokyo', maxResults: '2500',
      ...(pageToken ? { pageToken } : {}),
    })
    const res = await callApi(config, token, 'GET', `/events?${query}`)
    if (!res.ok) throw new Error(`list ${res.status}: ${await res.text()}`)
    const data = await res.json() as { items?: CalendarEvent[]; nextPageToken?: string }
    events.push(...(data.items ?? []))
    pageToken = data.nextPageToken ?? ''
  } while (pageToken)
  return events
}

// immediate: 管理画面のボタンから実行したとき。入力直後の予定も待たずに取り込む
export async function importCalendarEvents({ immediate = false } = {}): Promise<CalendarImportResult> {
  const result: CalendarImportResult = { ok: true, imported: 0, failed: 0, skipped: [] }
  const config = getConfig()
  if (!config) return { ...result, ok: false }
  try {
    const today = toDateStr(nowInJST())
    const token = await getAccessToken(config)
    const candidates = (await listEvents(config, token, today)).filter(e =>
      !isReservationEventId(e.id)
      && e.extendedProperties?.private?.[LINK_PROPERTY] !== reservationIdFor(e.id)
      && e.status !== 'cancelled'
      && (e.eventType ?? 'default') === 'default'
      && (e.start?.date ?? e.start?.dateTime ?? '').slice(0, 10) >= today
      && (immediate || Date.now() - Date.parse(e.updated ?? '') >= SETTLE_MS))
    if (candidates.length === 0) return result

    const labelIds = await loadLabelIds(config, token)
    const labelNames = new Map([...labelIds].map(([name, id]) => [id, name]))
    const supabase = createAdminClient()
    const { data: categories, error: categoryError } = await supabase.from('reservation_categories').select('id,name')
    if (categoryError) throw new Error(categoryError.message)

    for (const event of candidates) {
      const title = event.summary ?? ''
      const date = (event.start?.date ?? event.start?.dateTime ?? '').slice(0, 10)
      const parsed = parseCalendarEvent({
        title, date,
        description: event.description ?? '',
        labelName: labelNames.get(event.eventLabelId ?? '') ?? null,
        time: event.start?.dateTime?.slice(11, 16) ?? null,
        endTime: event.end?.dateTime?.slice(11, 16) ?? null,
      })
      if (parsed.kind === 'ignore') continue
      if (parsed.kind === 'unreadable') { result.skipped.push({ title, date, reason: parsed.reason }); continue }
      if (event.recurrence || event.recurringEventId) {
        result.skipped.push({ title, date, reason: '繰り返しの予定は取り込めません' })
        continue
      }
      try {
        const id = reservationIdFor(event.id)
        if (await isDuplicate(supabase, id, parsed.value)) {
          result.skipped.push({ title, date, reason: '同じ内容の予約がすでにあります' })
          continue
        }
        const { categoryName, ...reservation } = parsed.value
        const { error } = await supabase.from('reservations').insert({
          ...reservation, id, name_kana: '',
          category_id: categories?.find(c => c.name === categoryName)?.id ?? null,
        })
        // 23505: 前回、予約の登録までは済んでいた。続き（予定への印付け）から行う
        if (error && error.code !== '23505') throw new Error(error.message)
        const { data: row, error: rowError } = await supabase
          .from('reservations').select(SYNC_COLUMNS).eq('id', id).single()
        if (rowError) throw new Error(rowError.message)
        await applyRow(config, token, labelIds, row as unknown as SyncRow, event)
        if (!error) result.imported++
      } catch (err) {
        result.failed++
        console.error('[googleCalendarImport] import failed:', event.id, err)
      }
    }
  } catch (err) {
    console.error('[googleCalendarImport] failed:', err)
    return { ...result, ok: false }
  }
  return { ...result, ok: result.failed === 0 }
}

// 管理画面とカレンダーの両方に手で入れてあった予約を、二重に登録しないための確認
async function isDuplicate(supabase: ReturnType<typeof createAdminClient>, id: string, r: ParsedReservation) {
  const { data, error } = await supabase
    .from('reservations').select('id,name')
    .eq('date', r.date).eq('time_slot', r.time_slot).eq('type', r.type).neq('status', 'cancelled')
  if (error) throw new Error(error.message)
  return (data ?? []).some(x => x.id !== id && normalizeName(x.name) === normalizeName(r.name))
}
