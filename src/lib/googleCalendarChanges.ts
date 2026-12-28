import 'server-only'
import { createAdminClient } from '@/lib/supabase-admin'
import { sendLinePush } from '@/lib/line'
import { nowInJST, reservationTypeLabel, toDateStr } from '@/lib/reservationSlots'
import { readCalendarEdit, type EditableFields } from '@/lib/calendarEventEdits'
import {
  LINK_PROPERTY, REPORTED_PROPERTY, SYNC_COLUMNS, TIME_ZONE, applyRow, buildEvent, callApi, eventIdFor, eventPoint,
  findLinkedEvent, getAccessToken, getConfig, isReservationEventId, listEvents, loadLabelIds, readWrittenMark,
  removeEvent, reservationIdFor, syncReservationToCalendar, writtenMark,
  type CalendarEvent, type CalendarSyncResult, type Config, type LabelIds, type SyncRow,
} from '@/lib/googleCalendar'

// Googleカレンダー「ご予約」での変更・削除を、ホームページの予約に反映する。
// ・日付・時間・内容・人数・お名前の変更 → 予約を書き換える
// ・予定の削除 → 予約は消さず「キャンセル」にする
// すべて編集履歴（admin_activity_logs）に残し、LINEで知らせる。履歴の画面から元に戻せる。
// お客様へのメールは送らない（連絡するかどうかは職員が判断する）。

// 操作の途中で反映しないよう、最後に触ってからこの時間がたったものだけを自動で反映する
const SETTLE_MS = 2 * 60 * 1000
// 削除された予定をさかのぼって調べる期間
const LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000
// 一度にこれより多く消えたときは操作ミスや不具合を疑い、自動ではキャンセルにしない
const MAX_AUTO_CANCEL = 5

type Notice = { title: string; date: string; reason: string }
export type CalendarChangesResult = {
  ok: boolean
  edited: number
  cancelled: number
  failed: number
  held: { title: string; date: string }[] // まとめて消され、確認待ちの予約
  notices: Notice[] // 読み取れない変更など、人の確認が必要なもの
  untouched: string[] // 確認待ちのため、カレンダー側を書き換えてはいけない予約
}

type Supabase = ReturnType<typeof createAdminClient>
type Context = { config: Config; token: string; labelIds: LabelIds; supabase: Supabase; lines: string[] }

const FIELD_LABELS: Record<string, string> = { date: '日付', time_slot: '時間', party_size: '人数', name: 'お名前' }

function pointOf(row: SyncRow) {
  const e = buildEvent(row)
  return eventPoint({ summary: e.summary, start: { date: e.start.date ?? undefined, dateTime: e.start.dateTime ?? undefined } })
}
const describe = (r: SyncRow) => `${reservationTypeLabel(r.type, r.goma_purpose)} ${r.date} ${r.time_slot} ${r.party_size}名 ${r.name}`
const shortTitle = (r: SyncRow) => `${reservationTypeLabel(r.type, r.goma_purpose)} ${r.party_size}名 ${r.name}`

async function writeLog(supabase: Supabase, action: string, id: string | null, oldValue: object | null, newValue: object | null) {
  const { error } = await supabase.from('admin_activity_logs').insert({
    actor_id: null, action, target_table: 'reservations', target_id: id, old_value: oldValue, new_value: newValue,
  })
  if (error) console.error('[googleCalendarChanges] log failed:', action, id, error.message)
}

// 読み込んだ時点から変わっていないときだけ書き換える（同時に管理画面で直された場合に上書きしない）
async function updateRow(supabase: Supabase, row: SyncRow, values: object): Promise<SyncRow | null> {
  const { data, error } = await supabase
    .from('reservations').update(values).eq('id', row.id).eq('updated_at', row.updated_at).select(SYNC_COLUMNS)
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as SyncRow[])[0] ?? null
}

// カレンダーでの変更を1件調べ、あれば予約に反映する。row は反映後の予約
async function adoptEdit(
  ctx: Context, row: SyncRow, event: CalendarEvent, immediate: boolean,
): Promise<{ kind: 'none' | 'edited' | 'wait'; row: SyncRow } | { kind: 'unreadable'; row: SyncRow; reason: string }> {
  const now = eventPoint(event)
  const ours = pointOf(row)
  const nowMark = writtenMark(now)
  if (nowMark === writtenMark(ours)) return { kind: 'none', row }
  // 控えの無い古い予定は、予約より後に触られていれば、カレンダーでの変更とみなす
  const base = readWrittenMark(event)
    ?? (Date.parse(event.updated ?? '') > Date.parse(row.updated_at) ? ours : null)
  if (!base || nowMark === writtenMark(base)) return { kind: 'none', row }
  if (!immediate && Date.now() - Date.parse(event.updated ?? '') < SETTLE_MS) return { kind: 'wait', row }

  const edit = readCalendarEdit(base, now, ours, row)
  if (edit.kind === 'unreadable') {
    if (event.extendedProperties?.private?.[REPORTED_PROPERTY] !== nowMark) {
      const res = await callApi(ctx.config, ctx.token, 'PATCH', `/events/${event.id}`, {
        extendedProperties: { private: { [REPORTED_PROPERTY]: nowMark } },
      })
      if (!res.ok) throw new Error(`mark ${res.status}: ${await res.text()}`)
      await writeLog(ctx.supabase, 'calendar_unreadable', row.id, null, { title: now.summary, start: now.start, reason: edit.reason })
      ctx.lines.push(`■読み取れない変更（予約はそのままです）\n${describe(row)}\nカレンダーの件名: ${now.summary}\n理由: ${edit.reason}`)
    }
    return { kind: 'unreadable', row, reason: edit.reason }
  }
  const keys = Object.keys(edit.patch) as (keyof EditableFields)[]
  if (keys.length === 0) return { kind: 'none', row }
  const updated = await updateRow(ctx.supabase, row, edit.patch)
  if (!updated) return { kind: 'wait', row }
  const before = Object.fromEntries(keys.map(k => [k, row[k]]))
  await writeLog(ctx.supabase, 'calendar_edit', row.id, before, edit.patch)
  const changes = keys.filter(k => FIELD_LABELS[k]).map(k => `${FIELD_LABELS[k]}: ${row[k]} → ${updated[k]}`)
  if (keys.includes('type') || keys.includes('goma_purpose')) {
    changes.push(`内容: ${reservationTypeLabel(row.type, row.goma_purpose)} → ${reservationTypeLabel(updated.type, updated.goma_purpose)}`)
  }
  ctx.lines.push(`■変更\n${describe(row)}\n${changes.join('\n')}`)
  return { kind: 'edited', row: updated }
}

async function notify(lines: string[]) {
  if (lines.length === 0) return
  const shown = lines.slice(0, 10)
  const rest = lines.length > shown.length ? [`ほか${lines.length - shown.length}件`] : []
  await sendLinePush(['【Googleカレンダーでの変更】', ...shown, ...rest,
    `履歴・元に戻す: ${process.env.SITE_URL ?? ''}/admin/reservations/calendar-history`].join('\n\n'))
}

// 予定に対応する予約番号。予約と関係のない予定は null
function reservationIdOf(e: CalendarEvent): string | null {
  if (isReservationEventId(e.id)) {
    const h = e.id.slice(1)
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
  }
  const id = reservationIdFor(e.id)
  // 削除された予定は、IDのほかの項目が残っていないことがある
  return e.status === 'cancelled' || e.extendedProperties?.private?.[LINK_PROPERTY] === id ? id : null
}

export async function applyCalendarChanges(
  { immediate = false, deletions }: { immediate?: boolean; deletions?: 'cancel' | 'restore' } = {},
): Promise<CalendarChangesResult> {
  const result: CalendarChangesResult = { ok: true, edited: 0, cancelled: 0, failed: 0, held: [], notices: [], untouched: [] }
  const config = getConfig()
  if (!config) return result
  const lines: string[] = []
  try {
    const supabase = createAdminClient()
    const today = toDateStr(nowInJST())
    const token = await getAccessToken(config)
    const labelIds = await loadLabelIds(config, token)
    // 予約 → カレンダーの順に読む。逆だと、間に登録された予約の予定が「無い」ように見えてしまう
    const { data, error } = await supabase.from('reservations').select(SYNC_COLUMNS).gte('date', today)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as unknown as SyncRow[]
    const [upcoming, changed] = await Promise.all([
      listEvents(config, token, { from: today }),
      listEvents(config, token, { updatedMin: new Date(Date.now() - LOOKBACK_MS).toISOString() }),
    ])
    const live = new Map<string, CalendarEvent>()
    const deleted = new Map<string, CalendarEvent>()
    for (const e of [...upcoming, ...changed]) {
      const id = reservationIdOf(e)
      if (id) (e.status === 'cancelled' ? deleted : live).set(id, e)
    }
    // 取り込みの途中（予約は登録済みで、予定への印付けがまだ）のもの。続きは取り込み側に任せる
    const importing = new Set(upcoming.filter(e => !isReservationEventId(e.id) && !reservationIdOf(e)).map(e => reservationIdFor(e.id)))
    // 過ぎた予約の予定が、先の日付に動かされたとき
    const known = new Set(rows.map(r => r.id))
    const moved = upcoming.map(reservationIdOf).filter((id): id is string => !!id && !known.has(id))
    if (moved.length > 0) {
      const { data: more, error: moreError } = await supabase.from('reservations').select(SYNC_COLUMNS).in('id', moved)
      if (moreError) throw new Error(moreError.message)
      rows.push(...(more ?? []) as unknown as SyncRow[])
    }

    const ctx: Context = { config, token, labelIds, supabase, lines }
    const removed: { row: SyncRow; event: CalendarEvent }[] = []
    for (const row of rows) {
      try {
        const event = live.get(row.id)
        if (row.status === 'cancelled') {
          if (!event) continue
          if (Date.parse(event.updated ?? '') > Date.parse(row.updated_at) + SETTLE_MS) {
            // ゴミ箱から戻されたなど。どちらが正しいか決められないため、人に確認してもらう
            result.notices.push({ title: event.summary ?? '', date: row.date, reason: 'ホームページではキャンセルになっています。復活させるときは、カレンダーの変更履歴か予約の画面で戻してください' })
            result.untouched.push(row.id)
          } else await removeEvent(config, token, row.id)
          continue
        }
        if (!event) {
          if (importing.has(row.id)) continue
          const gone = deleted.get(row.id)
          // 済んだ予約の予定を片付けただけなら、キャンセルにも作り直しもしない
          if (gone && row.status === 'completed') { result.untouched.push(row.id); continue }
          // 予約のほうを後から直しているときは、削除より予約を優先して予定を作り直す
          if (!gone || Date.parse(gone.updated ?? '') <= Date.parse(row.updated_at)) await applyRow(config, token, labelIds, row)
          else if (immediate || Date.now() - Date.parse(gone.updated ?? '') >= SETTLE_MS) removed.push({ row, event: gone })
          continue
        }
        const adopted = await adoptEdit(ctx, row, event, immediate)
        if (adopted.kind === 'edited') result.edited++
        if (adopted.kind === 'unreadable') {
          result.notices.push({ title: event.summary ?? '', date: row.date, reason: `変更を読み取れません（${adopted.reason}）` })
          result.untouched.push(row.id)
        } else if (adopted.kind !== 'wait') {
          const point = pointOf(adopted.row)
          const mark = readWrittenMark(event)
          const upToDate = writtenMark(eventPoint(event)) === writtenMark(point) && mark && writtenMark(mark) === writtenMark(point)
          if (!upToDate) await applyRow(config, token, labelIds, adopted.row)
        }
      } catch (err) {
        result.failed++
        console.error('[googleCalendarChanges] failed:', row.id, err)
      }
    }

    if (removed.length > MAX_AUTO_CANCEL && !deletions) {
      result.held = removed.map(({ row }) => ({ title: shortTitle(row), date: row.date }))
      result.untouched.push(...removed.map(({ row }) => row.id))
      await reportHeld(ctx, removed)
    } else {
      for (const { row } of removed) {
        try {
          if (deletions === 'restore') { await applyRow(config, token, labelIds, row); continue }
          const updated = await updateRow(supabase, row, { status: 'cancelled' })
          if (!updated) { result.untouched.push(row.id); continue }
          await writeLog(supabase, 'calendar_delete', row.id, { status: row.status }, { status: 'cancelled' })
          lines.push(`■削除 → キャンセルにしました\n${describe(row)}`)
          result.cancelled++
        } catch (err) {
          result.failed++
          console.error('[googleCalendarChanges] cancel failed:', row.id, err)
        }
      }
    }
  } catch (err) {
    console.error('[googleCalendarChanges] failed:', err)
    result.ok = false
  }
  await notify(lines)
  return { ...result, ok: result.ok && result.failed === 0 }
}

// まとめて消されたことを一度だけ知らせる
async function reportHeld(ctx: Context, removed: { row: SyncRow; event: CalendarEvent }[]) {
  const { data, error } = await ctx.supabase.from('admin_activity_logs').select('new_value,created_at')
    .eq('action', 'calendar_held').gte('created_at', new Date(Date.now() - LOOKBACK_MS).toISOString())
  if (error) throw new Error(error.message)
  const reported = (id: string, at: string) => (data ?? []).some(l =>
    (l.new_value as { ids?: string[] } | null)?.ids?.includes(id) && Date.parse(l.created_at) > Date.parse(at))
  if (removed.every(({ row, event }) => reported(row.id, event.updated ?? ''))) return
  await writeLog(ctx.supabase, 'calendar_held', null, null, { ids: removed.map(({ row }) => row.id) })
  ctx.lines.push(`■予定が一度に${removed.length}件消えています\n操作ミスのおそれがあるため、予約はキャンセルにしていません。\n`
    + '予約スケジュールの「Googleカレンダーと同期」を押して、キャンセルにするか、予定を戻すかを選んでください。\n'
    + `${process.env.SITE_URL ?? ''}/admin/reservations/schedule`)
}

// 管理画面で予約を直したときの反映。直前にカレンダーで変更されていた項目を消さないよう、先に取り入れる
export async function syncReservationKeepingEdits(reservationId: string): Promise<CalendarSyncResult> {
  const config = getConfig()
  if (config) {
    const lines: string[] = []
    try {
      const supabase = createAdminClient()
      const { data, error } = await supabase
        .from('reservations').select(SYNC_COLUMNS).eq('id', reservationId).maybeSingle()
      if (error) throw new Error(error.message)
      const row = data as unknown as SyncRow | null
      if (row && row.status !== 'cancelled') {
        const token = await getAccessToken(config)
        const res = await callApi(config, token, 'GET', `/events/${eventIdFor(row.id)}?timeZone=${encodeURIComponent(TIME_ZONE)}`)
        const own = res.ok ? await res.json() as CalendarEvent : null
        const event = own && own.status !== 'cancelled' ? own : await findLinkedEvent(config, token, row.id)
        if (event) await adoptEdit({ config, token, labelIds: new Map(), supabase, lines }, row, event, true)
      }
    } catch (err) {
      console.error('[googleCalendarChanges] merge failed:', reservationId, err)
    }
    await notify(lines)
  }
  return syncReservationToCalendar(reservationId)
}
