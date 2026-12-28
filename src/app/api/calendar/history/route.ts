import { NextResponse } from 'next/server'
import { requireActiveAdmin } from '@/lib/requireActiveAdmin'
import { createAdminClient } from '@/lib/supabase-admin'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { syncReservationToCalendar } from '@/lib/googleCalendar'
import { nowInJST, parseSlotMinutes, toDateStr } from '@/lib/reservationSlots'

// Googleカレンダーでの変更・削除の履歴を返す（GET）・元に戻す（POST）。
// 編集履歴そのものは super_admin しか読めないため、カレンダーからの分だけをここから見せる。
export const maxDuration = 60

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ACTIONS = ['calendar_edit', 'calendar_delete', 'calendar_unreadable']
const COLUMNS = 'id,type,goma_purpose,date,time_slot,name,party_size,status'
type Row = Record<string, string | number | null> & { id: string }
type Values = Record<string, unknown> | null

const matches = (row: Row, values: Values) =>
  Object.entries(values ?? {}).every(([key, value]) => (row[key] ?? null) === (value ?? null))

export async function GET(req: Request) {
  const denied = await requireActiveAdmin()
  if (denied) return denied
  const limit = Math.min(Math.max(Number(new URL(req.url).searchParams.get('limit')) || 50, 1), 500)
  const supabase = createAdminClient()
  const { data: logs, error } = await supabase
    .from('admin_activity_logs').select('id,action,target_id,old_value,new_value,created_at')
    .eq('target_table', 'reservations').in('action', ACTIONS)
    .order('created_at', { ascending: false }).limit(limit)
  const ids = [...new Set((logs ?? []).map(l => l.target_id as string))]
  const { data: rows, error: rowError } = ids.length > 0
    ? await supabase.from('reservations').select(COLUMNS).in('id', ids)
    : { data: [], error: null }
  if (error || rowError) {
    console.error('[api/calendar/history] failed:', error ?? rowError)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
  const byId = new Map(((rows ?? []) as unknown as Row[]).map(r => [r.id, r]))
  return NextResponse.json({
    ok: true,
    items: (logs ?? []).map(l => {
      const row = byId.get(l.target_id) ?? null
      const state = !row ? 'missing'
        : l.action === 'calendar_unreadable' ? 'notice'
        : matches(row, l.new_value) ? 'restorable'
        : matches(row, l.old_value) ? 'restored' : 'changed'
      return { id: l.id, action: l.action, oldValue: l.old_value, newValue: l.new_value, createdAt: l.created_at, reservation: row, state }
    }),
  })
}

// 戻したあとの日時に、定員を超えるほどほかの予約が入っていないかを調べる
async function findWarnings(target: Row): Promise<string[]> {
  const warnings: string[] = []
  if (String(target.date) < toDateStr(nowInJST())) warnings.push('戻したあとの日付は、すでに過ぎています。')
  if (target.status === 'cancelled') return warnings
  const supabase = createAdminClient()
  const [{ data: others, error }, { data: capacity, error: capacityError }] = await Promise.all([
    supabase.from('reservations').select('time_slot,party_size')
      .eq('date', target.date).eq('type', target.type).neq('status', 'cancelled').neq('id', target.id),
    supabase.from('capacity_settings').select('max_groups,max_people,buffer_minutes').eq('type', target.type).maybeSingle(),
  ])
  if (error || capacityError) throw new Error((error ?? capacityError)!.message)
  const at = parseSlotMinutes(String(target.time_slot))
  const same = (others ?? []).filter(o => {
    const other = parseSlotMinutes(o.time_slot)
    return o.time_slot === target.time_slot
      || (at !== null && other !== null && Math.abs(other - at) <= (capacity?.buffer_minutes ?? 0))
  })
  if (same.length === 0) return warnings
  const people = same.reduce((sum, o) => sum + o.party_size, 0)
  const over = capacity
    && ((capacity.max_groups && same.length + 1 > capacity.max_groups)
      || (capacity.max_people && people + Number(target.party_size) > capacity.max_people))
  warnings.push(`同じ時間帯に、ほかの予約が${same.length}組・${people}名入っています。${over ? '戻すと定員を超えます。' : ''}`)
  return warnings
}

export async function POST(req: Request) {
  const denied = await requireActiveAdmin({ editReservations: true })
  if (denied) return denied
  const body = await req.json().catch(() => null) as { id?: unknown; force?: unknown } | null
  if (typeof body?.id !== 'string' || !UUID_RE.test(body.id)) return NextResponse.json({ ok: false }, { status: 400 })
  try {
    const supabase = createAdminClient()
    const { data: log, error } = await supabase
      .from('admin_activity_logs').select('action,target_id,old_value,new_value').eq('id', body.id)
      .in('action', ['calendar_edit', 'calendar_delete']).maybeSingle()
    if (error) throw new Error(error.message)
    if (!log?.old_value) return NextResponse.json({ ok: false, message: 'この履歴は見つかりません' }, { status: 404 })
    const { data, error: rowError } = await supabase
      .from('reservations').select(`${COLUMNS},updated_at`).eq('id', log.target_id).maybeSingle()
    if (rowError) throw new Error(rowError.message)
    const row = data as unknown as Row | null
    if (!row) return NextResponse.json({ ok: false, message: 'この予約は、管理画面で削除されています' }, { status: 409 })
    if (!matches(row, log.new_value)) {
      return NextResponse.json({ ok: false, message: 'このあとに予約が変更されているため、元に戻せません。予約の画面で直してください' }, { status: 409 })
    }
    if (body.force !== true) {
      const warnings = await findWarnings({ ...row, ...log.old_value } as Row)
      if (warnings.length > 0) return NextResponse.json({ ok: false, confirm: warnings.join('\n') })
    }
    // 操作した職員の名前が編集履歴に残るよう、本人のログインで書き換える
    const { data: updated, error: updateError } = await (await createServerSupabaseClient())
      .from('reservations').update(log.old_value).eq('id', row.id).eq('updated_at', row.updated_at).select('id')
    if (updateError) throw new Error(updateError.message)
    if (!updated?.length) return NextResponse.json({ ok: false, message: '元に戻せませんでした。もう一度お試しください' }, { status: 409 })
    const sync = await syncReservationToCalendar(row.id)
    return NextResponse.json({ ok: true, calendar: sync.ok })
  } catch (err) {
    console.error('[api/calendar/history] restore failed:', err)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}
