import { NextResponse } from 'next/server'
import { requireActiveAdmin } from '@/lib/requireActiveAdmin'
import { listOtherEvents } from '@/lib/googleCalendarOtherEvents'

// 予約スケジュールに表示する、予約ではない予定（行事・会議・その他）を返す。ログイン中の職員だけが使える。
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export async function GET(req: Request) {
  const denied = await requireActiveAdmin()
  if (denied) return denied
  const params = new URL(req.url).searchParams
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) return NextResponse.json({ ok: false }, { status: 400 })
  try {
    return NextResponse.json({ ok: true, events: await listOtherEvents(from, to) })
  } catch (err) {
    console.error('[api/calendar/events] failed:', err)
    return NextResponse.json({ ok: false }, { status: 502 })
  }
}
