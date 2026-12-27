import { NextResponse } from 'next/server'
import { requireActiveAdmin } from '@/lib/requireActiveAdmin'
import { syncReservationToCalendar, syncUpcomingReservationsToCalendar } from '@/lib/googleCalendar'
import { importCalendarEvents } from '@/lib/googleCalendarImport'

// 管理画面で予約を登録・変更・削除したあとに、Googleカレンダーへ反映する窓口。
// { id } で1件、{ all: true } で今日以降の予約すべて
// （先に、カレンダーへ直接入れた予定も取り込む）。ログイン中の管理者だけが使える。
// まとめて反映するときは、Googleの回数制限を避けて送り直すため時間がかかることがある
export const maxDuration = 300

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(req: Request) {
  const denied = await requireActiveAdmin()
  if (denied) return denied

  const body = await req.json().catch(() => null) as { id?: unknown; all?: unknown } | null
  if (body?.all === true) {
    const imported = await importCalendarEvents({ immediate: true })
    return NextResponse.json({ ...await syncUpcomingReservationsToCalendar(), imported })
  }
  if (typeof body?.id === 'string' && UUID_RE.test(body.id)) {
    return NextResponse.json(await syncReservationToCalendar(body.id))
  }
  return NextResponse.json({ ok: false }, { status: 400 })
}
