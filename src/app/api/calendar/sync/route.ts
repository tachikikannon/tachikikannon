import { NextResponse } from 'next/server'
import { requireActiveAdmin } from '@/lib/requireActiveAdmin'
import { syncUpcomingReservationsToCalendar } from '@/lib/googleCalendar'
import { applyCalendarChanges, syncReservationKeepingEdits } from '@/lib/googleCalendarChanges'
import { syncCalendarBlocks } from '@/lib/googleCalendarBlocks'
import { importCalendarEvents } from '@/lib/googleCalendarImport'

// 管理画面で予約を登録・変更・削除したあとに、Googleカレンダーへ反映する窓口。
// { id } で1件、{ all: true } で今日以降の予約すべて
// （先に、カレンダーでの変更・削除と、直接入れた予定も取り込む）。
// deletions は、まとめて消されて確認待ちになった予約の扱い（cancel: キャンセルにする／restore: 予定を戻す）。
// ログイン中の管理者だけが使える。
// まとめて反映するときは、Googleの回数制限を避けて送り直すため時間がかかることがある
export const maxDuration = 300

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(req: Request) {
  const denied = await requireActiveAdmin({ editReservations: true })
  if (denied) return denied

  const body = await req.json().catch(() => null) as { id?: unknown; all?: unknown; deletions?: unknown } | null
  if (body?.all === true) {
    const deletions = body.deletions === 'cancel' || body.deletions === 'restore' ? body.deletions : undefined
    const blocks = await syncCalendarBlocks()
    const { untouched, ...changes } = await applyCalendarChanges({ immediate: true, deletions })
    const imported = await importCalendarEvents({ immediate: true })
    return NextResponse.json({ ...await syncUpcomingReservationsToCalendar(new Set(untouched)), imported, changes, blocks })
  }
  if (typeof body?.id === 'string' && UUID_RE.test(body.id)) {
    return NextResponse.json(await syncReservationKeepingEdits(body.id))
  }
  return NextResponse.json({ ok: false }, { status: 400 })
}
