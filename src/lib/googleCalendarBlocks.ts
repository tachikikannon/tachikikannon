import 'server-only'
import { createAdminClient } from '@/lib/supabase-admin'
import { nowInJST, toDateStr } from '@/lib/reservationSlots'
import { readBlockTargets } from '@/lib/calendarBlockParser'
import {
  LINK_PROPERTY, addDay, getAccessToken, getConfig, isReservationEventId, listEvents, reservationIdFor,
} from '@/lib/googleCalendar'

// Googleカレンダーの「予約不可」「予約NG」の予定に合わせて、予約の受付を止める・再開する。
// 1日すべては「予約不可日」（blocked_dates）、時間帯は「空き状況の詳細設定」（slot_overrides）に書く。
// 下の目印が付いた行だけを扱い、管理画面で入れた設定は変えない。
// どちらの表も誰でも読めるため、予定の件名（お名前が入ることがある）は書かない。
export const CALENDAR_BLOCK_MARK = 'Googleカレンダーの予約NG（再開するときは、カレンダーの予定を消す）'

const DAYS_AHEAD = 400
const PAGE = 1000

type BlockedRow = { id: string; date: string; type: string }
type OverrideRow = {
  id: string; type: string; date: string; time_slot: string; is_closed: boolean; note: string | null
  max_groups: number | null; max_people: number | null; reserved_groups: number | null; reserved_people: number | null
}
type Supabase = ReturnType<typeof createAdminClient>

// 1回に読める件数に上限があるため、分けて読む
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1)
    if (error) throw new Error(error.message)
    const got = (data ?? []) as T[]
    rows.push(...got)
    if (got.length < PAGE) return rows
  }
}

async function must(query: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await query
  if (error) throw new Error(error.message)
}

async function removeRows(supabase: Supabase, table: 'blocked_dates' | 'slot_overrides', ids: string[]) {
  for (let i = 0; i < ids.length; i += 100) await must(supabase.from(table).delete().in('id', ids.slice(i, i + 100)))
}

async function syncDays(supabase: Supabase, today: string, wanted: Map<string, { date: string; type: string }>): Promise<number> {
  const rows = await readAll<BlockedRow>((a, b) => supabase.from('blocked_dates').select('id,date,type')
    .eq('reason', CALENDAR_BLOCK_MARK).gte('date', today).order('id').range(a, b))
  const missing = new Map(wanted)
  const extra = rows.filter(r => !missing.delete(`${r.date}|${r.type}`)).map(r => r.id)
  // 先に止めてから、いらなくなった分を消す（入れ替わりの間に受付が開かないように）
  if (missing.size > 0) {
    await must(supabase.from('blocked_dates').insert([...missing.values()].map(t => ({ ...t, reason: CALENDAR_BLOCK_MARK }))))
  }
  await removeRows(supabase, 'blocked_dates', extra)
  return missing.size + extra.length
}

async function syncSlots(supabase: Supabase, today: string, until: string, wanted: Map<string, { date: string; type: string; time_slot: string }>): Promise<number> {
  const rows = await readAll<OverrideRow>((a, b) => supabase.from('slot_overrides')
    .select('id,type,date,time_slot,is_closed,note,max_groups,max_people,reserved_groups,reserved_people')
    .gte('date', today).lte('date', addDay(until)).order('id').range(a, b))
  const missing = new Map(wanted)
  const extra: string[] = []
  let changed = 0
  const reopen: OverrideRow[] = []
  for (const row of rows) {
    const isWanted = missing.delete(`${row.date}|${row.type}|${row.time_slot}`)
    const isOurs = row.note?.includes(CALENDAR_BLOCK_MARK) ?? false
    if (isWanted && !row.is_closed) {
      // 定員などの設定がある枠は、設定とメモを残したまま止める
      const note = isOurs ? row.note : [row.note, CALENDAR_BLOCK_MARK].filter(Boolean).join(' ')
      await must(supabase.from('slot_overrides').update({ is_closed: true, note }).eq('id', row.id))
      changed++
    }
    if (!isWanted && isOurs) reopen.push(row)
  }
  if (missing.size > 0) {
    await must(supabase.from('slot_overrides').upsert(
      [...missing.values()].map(t => ({ ...t, is_closed: true, note: CALENDAR_BLOCK_MARK })),
      { onConflict: 'type,date,time_slot', ignoreDuplicates: true }))
  }
  for (const row of reopen) {
    const note = row.note!.replace(CALENDAR_BLOCK_MARK, '').trim() || null
    const hasSettings = [row.max_groups, row.max_people, row.reserved_groups, row.reserved_people].some(v => v !== null)
    if (!note && !hasSettings) { extra.push(row.id); continue }
    await must(supabase.from('slot_overrides').update({ is_closed: false, note }).eq('id', row.id))
  }
  await removeRows(supabase, 'slot_overrides', extra)
  return changed + missing.size + reopen.length
}

// changed: 止めた・再開した枠の数
export async function syncCalendarBlocks(): Promise<{ ok: boolean; changed: number }> {
  const config = getConfig()
  if (!config) return { ok: true, changed: 0 }
  try {
    const today = toDateStr(nowInJST())
    const until = addDay(today, DAYS_AHEAD)
    const token = await getAccessToken(config)
    // 読めなかったときは例外になり、今の設定には触らない
    const events = await listEvents(config, token, { from: today, to: until, expandRecurring: true })
    const days = new Map<string, { date: string; type: string }>()
    const slots = new Map<string, { date: string; type: string; time_slot: string }>()
    for (const e of events) {
      if (e.status === 'cancelled' || isReservationEventId(e.id)) continue
      if (e.extendedProperties?.private?.[LINK_PROPERTY] === reservationIdFor(e.id)) continue
      const start = e.start?.date ?? e.start?.dateTime
      const end = e.end?.date ?? e.end?.dateTime
      if (!start || !end) continue
      const targets = readBlockTargets({
        title: e.summary ?? '', startDate: start.slice(0, 10), endDate: end.slice(0, 10),
        time: e.start?.dateTime?.slice(11, 16) ?? null, endTime: e.end?.dateTime?.slice(11, 16) ?? null,
      }, today, until)
      for (const { date, type, slot } of targets) {
        if (slot === null) days.set(`${date}|${type}`, { date, type })
        else slots.set(`${date}|${type}|${slot}`, { date, type, time_slot: slot })
      }
    }
    const supabase = createAdminClient()
    const changed = await syncDays(supabase, today, days) + await syncSlots(supabase, today, until, slots)
    return { ok: true, changed }
  } catch (err) {
    console.error('[googleCalendarBlocks] failed:', err)
    return { ok: false, changed: 0 }
  }
}
