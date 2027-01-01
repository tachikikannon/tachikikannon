import 'server-only'
import { createHash } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase-admin'
import { sendLinePush } from '@/lib/line'

// Googleカレンダーに入れた予定が、書き方の間違いなどで予約にならなかったことを、LINEで知らせる。
// 同じ予定・同じ内容につき1回だけ送る。件名を直しても読み取れなければ、もう一度知らせる。

export type ImportProblem = {
  eventId: string
  title: string
  date: string
  time: string | null
  label: string | null
  reason: string
  updated: string // 予定を最後に触った時刻
}

// 以前からある予定をまとめて知らせないよう、最近触られたものに限る
const RECENT_MS = 24 * 60 * 60 * 1000
const MAX_ITEMS = 20

// 予定と内容から決まる番号で記録を1件だけ作れるようにし、二重に送らない
function alertIdFor(p: ImportProblem): string {
  const h = createHash('sha256')
    .update(JSON.stringify(['calendar-import-alert', p.eventId, p.date, p.time, p.label, p.title])).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}

// 例外は投げない（取り込みの処理を止めないため）
export async function alertImportProblems(problems: ImportProblem[]): Promise<void> {
  const recent = problems.filter(p => Date.now() - Date.parse(p.updated) < RECENT_MS)
  if (recent.length === 0) return
  try {
    const supabase = createAdminClient()
    const claimed: { id: string; problem: ImportProblem }[] = []
    for (const problem of recent) {
      const id = alertIdFor(problem)
      const { error } = await supabase.from('admin_activity_logs')
        .insert({ id, action: 'calendar_import_failed', new_value: { date: problem.date, reason: problem.reason } })
      if (!error) claimed.push({ id, problem })
      // 23505: 知らせ済み
      else if (error.code !== '23505') console.error('[calendarImportAlert] log failed:', error.message)
    }
    if (claimed.length === 0) return
    const sent = await sendLinePush([
      `【予約に入っていません】カレンダーの予定 ${claimed.length}件`,
      ...claimed.slice(0, MAX_ITEMS).map(({ problem: p }) =>
        `■${p.date} ${p.time ?? '終日'}\n件名: ${p.title.trim() || '（なし）'}\n理由: ${p.reason}`),
      ...(claimed.length > MAX_ITEMS ? [`ほか${claimed.length - MAX_ITEMS}件`] : []),
      'カレンダーの予定を直すと、5分ほどで自動で予約に入ります。\n予約ではない予定は、このままでかまいません。',
    ].join('\n\n'))
    // 送れなかったら記録を取り消し、次の定期実行で送り直す
    if (!sent) await supabase.from('admin_activity_logs').delete().in('id', claimed.map(c => c.id))
  } catch (err) {
    console.error('[calendarImportAlert] failed:', err)
  }
}
