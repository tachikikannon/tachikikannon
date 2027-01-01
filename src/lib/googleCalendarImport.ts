import 'server-only'
import { createAdminClient } from '@/lib/supabase-admin'
import { nowInJST, toDateStr } from '@/lib/reservationSlots'
import { alertImportProblems, type ImportProblem } from '@/lib/calendarImportAlert'
import { parseCalendarEvent, type ParsedReservation } from '@/lib/calendarEventParser'
import {
  LINK_PROPERTY, SYNC_COLUMNS, applyRow, getAccessToken, getConfig, isMarkedNotReservation,
  isReservationEventId, listEvents, loadLabelIds, reservationIdFor, type CalendarEvent, type SyncRow,
} from '@/lib/googleCalendar'

// Googleカレンダー「ご予約」に職員が直接入れた予定を、予約として登録する（カレンダー → ホームページ）。
// 対象は今日以降の新しい予定だけ。取り込んだあとの変更・削除は googleCalendarChanges.ts が反映する。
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

// 1つの予定から2件の予約（念珠と護摩）を作るときの、念珠の予定の長さの上限。護摩の時間と重ならないようにする
const SET_FIRST_MS = 60 * 60 * 1000
function shortenForSet(event: CalendarEvent): CalendarEvent {
  const start = Date.parse(event.start?.dateTime ?? '')
  const end = Date.parse(event.end?.dateTime ?? '')
  return end - start > SET_FIRST_MS
    ? { ...event, end: { dateTime: new Date(start + SET_FIRST_MS).toISOString() } } : event
}

function normalizeName(name: string): string {
  return name.normalize('NFKC').replace(/\s|様|さま/g, '')
}

// immediate: 管理画面のボタンから実行したとき。入力直後の予定も待たずに取り込む
export async function importCalendarEvents({ immediate = false } = {}): Promise<CalendarImportResult> {
  const result: CalendarImportResult = { ok: true, imported: 0, failed: 0, skipped: [] }
  const config = getConfig()
  if (!config) return { ...result, ok: false }
  try {
    const today = toDateStr(nowInJST())
    const token = await getAccessToken(config)
    const candidates = (await listEvents(config, token, { from: today })).filter(e =>
      !isReservationEventId(e.id)
      && !isMarkedNotReservation(e)
      && e.extendedProperties?.private?.[LINK_PROPERTY] !== reservationIdFor(e.id)
      && e.status !== 'cancelled'
      && (e.eventType ?? 'default') === 'default'
      && (e.start?.date ?? e.start?.dateTime ?? '').slice(0, 10) >= today
      && (immediate || Date.now() - Date.parse(e.updated ?? '') >= SETTLE_MS))
    if (candidates.length === 0) return result

    const labelIds = await loadLabelIds(config, token)
    // ラベルが読めないと、行事や会議を予約と見分けられない。誤って取り込まないよう、次の回に任せる
    if (labelIds.size === 0) throw new Error('ラベルを読み取れません')
    const labelNames = new Map([...labelIds].map(([name, id]) => [id, name]))
    const supabase = createAdminClient()
    const { data: categories, error: categoryError } = await supabase.from('reservation_categories').select('id,name')
    if (categoryError) throw new Error(categoryError.message)

    const problems: ImportProblem[] = []
    for (const event of candidates) {
      const title = event.summary ?? ''
      const date = (event.start?.date ?? event.start?.dateTime ?? '').slice(0, 10)
      const labelName = labelNames.get(event.eventLabelId ?? '') ?? null
      const time = event.start?.dateTime?.slice(11, 16) ?? null
      const report = (reason: string) =>
        problems.push({ eventId: event.id, title, date, time, label: labelName, reason, updated: event.updated ?? '' })
      const skip = (reason: string) => { result.skipped.push({ title, date, reason }); report(reason) }
      const parsed = parseCalendarEvent({
        title, date, labelName, time,
        description: event.description ?? '',
        endTime: event.end?.dateTime?.slice(11, 16) ?? null,
      })
      if (parsed.kind === 'ignore') { if (parsed.suspect) report(parsed.suspect); continue }
      if (parsed.kind === 'unreadable') { skip(parsed.reason); continue }
      if (event.recurrence || event.recurringEventId) {
        skip('繰り返しの予定は取り込めません')
        continue
      }
      try {
        // 元の予定は1件目の予約に使う。途中で失敗しても次の回に続きからできるよう、元の予定への印付けを最後にする
        const entries = [
          ...(parsed.followUp ? [{ id: reservationIdFor(`${event.id}:followUp`), value: parsed.followUp, source: undefined }] : []),
          { id: reservationIdFor(event.id), value: parsed.value, source: parsed.followUp ? shortenForSet(event) : event },
        ]
        const duplicates = await Promise.all(entries.map(e => isDuplicate(supabase, e.id, e.value)))
        if (duplicates.includes(true)) { skip('同じ内容の予約がすでにあります'); continue }
        for (const { id, value, source } of entries) {
          const { categoryKeyword, ...reservation } = value
          const { error } = await supabase.from('reservations').insert({
            ...reservation, id, name_kana: '',
            category_id: categories?.find(c => c.name.includes(categoryKeyword))?.id ?? null,
          })
          // 23505: 前回、予約の登録までは済んでいた。続き（予定への印付け）から行う
          if (error && error.code !== '23505') throw new Error(error.message)
          const { data: row, error: rowError } = await supabase
            .from('reservations').select(SYNC_COLUMNS).eq('id', id).single()
          if (rowError) throw new Error(rowError.message)
          await applyRow(config, token, labelIds, row as unknown as SyncRow, source)
          if (!error) result.imported++
        }
      } catch (err) {
        result.failed++
        console.error('[googleCalendarImport] import failed:', event.id, err)
      }
    }
    // 管理画面のボタンから実行したときは画面に出る。LINEには次の定期実行で知らせる
    if (!immediate) await alertImportProblems(problems)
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
