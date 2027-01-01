import 'server-only'
import { createHash } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase-admin'
import { sendLinePush } from '@/lib/line'
import { STATUS_LABELS } from '@/lib/googleCalendar'
import { partyLabel } from '@/lib/reservationOptions'
import { matchesValues } from '@/lib/calendarEventEdits'
import { nowInJST, reservationTypeLabel, toDateStr } from '@/lib/reservationSlots'
import type { ReservationType } from '@/types'

// Googleカレンダーでの変更・削除を、1日1回15時（日本時間）にまとめてLINEで知らせる。
// 5分ごとの定期実行から呼ばれ、15時を過ぎて最初の1回だけ送る。変更が無かった日は送らない。
const DIGEST_HOUR = 15
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_ITEMS = 20

type Values = Record<string, string | number | null>
type Row = Values & { id: string; type: ReservationType; goma_purpose: string | null; date: string; time_slot: string; party_size: number; name: string }
type Log = { action: string; target_id: string | null; old_value: Values | null; new_value: (Values & { ids?: string[] }) | null }

const FIELD_LABELS: Record<string, string> = { date: '日付', time_slot: '時間', party_size: '人数', name: 'お名前', status: '状態' }

function describeLog(log: Log, rows: Map<string, Row>): string | null {
  if (log.action === 'calendar_held') {
    return `■予定が一度に${log.new_value?.ids?.length ?? 0}件消されました\n予約はキャンセルにしていません。まだ対応していなければ、予約スケジュールの「Googleカレンダーと同期」を押して、キャンセルにするか、予定を戻すかを選んでください。`
  }
  const row = rows.get(log.target_id ?? '')
  if (!row) return null // 管理画面で削除済み。知らせても対応することがない
  const title = `${reservationTypeLabel(row.type, row.goma_purpose)} ${row.date} ${row.time_slot} ${partyLabel(row.party_size)} ${row.name}`
  if (log.action === 'calendar_unreadable') {
    return `■読み取れない変更（予約はそのままです）\n${title}\nカレンダーの件名: ${log.new_value?.title ?? ''}\n理由: ${log.new_value?.reason ?? ''}`
  }
  const before = log.old_value ?? {}
  const after = log.new_value ?? {}
  const undone = matchesValues(row, before) ? '（元に戻し済み）' : ''
  if (log.action === 'calendar_delete') return `■削除 → キャンセル${undone}\n${title}`
  const changes = Object.keys(FIELD_LABELS).filter(k => k in after).map(k => {
    const show = (v: string | number | null) => k === 'status' ? STATUS_LABELS[String(v)] ?? v
      : k === 'party_size' ? partyLabel(Number(v)) : v
    return `${FIELD_LABELS[k]}: ${show(before[k])} → ${show(after[k])}`
  })
  if ('type' in after || 'goma_purpose' in after) {
    const show = (v: Values) => reservationTypeLabel((v.type ?? row.type) as ReservationType, v.goma_purpose as string | null)
    changes.push(`内容: ${show(before)} → ${show(after)}`)
  }
  return `■変更${undone}\n${title}\n${changes.join('\n')}`
}

// 日付から決まる番号で記録を1件だけ作れるようにし、同じ日に2通送らない
function digestIdFor(date: string): string {
  const h = createHash('sha256').update(`calendar-digest:${date}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}

// 例外は投げない（同期の処理を止めないため）
export async function sendDailyCalendarDigest(): Promise<'sent' | 'nothing' | 'not_yet' | 'done' | 'failed'> {
  const today = nowInJST()
  if (today.getUTCHours() < DIGEST_HOUR) return 'not_yet'
  try {
    const supabase = createAdminClient()
    const id = digestIdFor(toDateStr(today))
    const now = new Date()
    const { data: last, error: lastError } = await supabase
      .from('admin_activity_logs').select('id,created_at').eq('action', 'calendar_digest')
      .order('created_at', { ascending: false }).limit(1)
    if (lastError) throw new Error(lastError.message)
    if (last?.[0]?.id === id) return 'done'

    const { error: claimError } = await supabase.from('admin_activity_logs')
      .insert({ id, action: 'calendar_digest', created_at: now.toISOString() })
    if (claimError?.code === '23505') return 'done' // ほぼ同時に別の処理が送っている
    if (claimError) throw new Error(claimError.message)

    try {
      // 前回のまとめより後の分。送れない日が続いたときも、さかのぼるのは7日まで
      const since = Math.max(Date.parse(last?.[0]?.created_at ?? '') || now.getTime() - DAY_MS, now.getTime() - 7 * DAY_MS)
      const { data: logs, error } = await supabase
        .from('admin_activity_logs').select('action,target_id,old_value,new_value')
        .in('action', ['calendar_edit', 'calendar_delete', 'calendar_unreadable', 'calendar_held'])
        .gt('created_at', new Date(since).toISOString()).lte('created_at', now.toISOString())
        .order('created_at', { ascending: true })
      if (error) throw new Error(error.message)
      const ids = [...new Set((logs ?? []).flatMap(l => l.target_id ? [l.target_id as string] : []))]
      const { data: rows, error: rowError } = ids.length > 0
        ? await supabase.from('reservations').select('id,type,goma_purpose,date,time_slot,party_size,name,status').in('id', ids)
        : { data: [], error: null }
      if (rowError) throw new Error(rowError.message)
      const byId = new Map(((rows ?? []) as unknown as Row[]).map(r => [r.id, r]))
      const lines = ((logs ?? []) as unknown as Log[]).flatMap(l => describeLog(l, byId) ?? [])
      if (lines.length === 0) return 'nothing'
      const sent = await sendLinePush([
        `【Googleカレンダーでの変更（まとめ）】${lines.length}件`,
        ...lines.slice(0, MAX_ITEMS),
        ...(lines.length > MAX_ITEMS ? [`ほか${lines.length - MAX_ITEMS}件`] : []),
        `履歴・元に戻す: ${process.env.SITE_URL ?? ''}/admin/reservations/calendar-history`,
      ].join('\n\n'))
      if (!sent) throw new Error('LINEに送れませんでした')
      return 'sent'
    } catch (err) {
      // 記録を取り消し、次の定期実行で送り直す
      await supabase.from('admin_activity_logs').delete().eq('id', id)
      throw err
    }
  } catch (err) {
    console.error('[googleCalendarDigest] failed:', err)
    return 'failed'
  }
}
