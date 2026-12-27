import { NextResponse } from 'next/server'
import { requireActiveAdmin } from '@/lib/requireActiveAdmin'
import { validateOtherEvent, type OtherEventInput } from '@/lib/otherEventInput'
import { createOtherEvent, deleteOtherEvent, listOtherEvents, updateOtherEvent } from '@/lib/googleCalendarOtherEvents'

// 予約スケジュールの「行事・会議・その他」（予約ではない予定）の窓口。保存先はGoogleカレンダー「ご予約」。
// 見るのはログイン中の職員、追加・変更・削除は予約を編集できる職員だけ。
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const EVENT_ID_RE = /^[a-z0-9_]{5,200}$/i
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function fail(err: unknown) {
  console.error('[api/calendar/events] failed:', err)
  return NextResponse.json({ ok: false }, { status: 502 })
}

function readInput(body: Record<string, unknown> | null): OtherEventInput {
  const str = (v: unknown) => typeof v === 'string' ? v.trim() : ''
  return {
    label: str(body?.label), title: str(body?.title), description: str(body?.description),
    startDate: str(body?.startDate), endDate: str(body?.endDate),
    time: str(body?.time) || null, endTime: str(body?.endTime) || null,
  }
}

export async function GET(req: Request) {
  const denied = await requireActiveAdmin()
  if (denied) return denied
  const params = new URL(req.url).searchParams
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) return NextResponse.json({ ok: false }, { status: 400 })
  try {
    return NextResponse.json({ ok: true, events: await listOtherEvents(from, to) })
  } catch (err) { return fail(err) }
}

// key は画面側で1回の入力ごとに決める番号。通信のやり直しで同じ予定が2つできるのを防ぐ
export async function POST(req: Request) {
  const denied = await requireActiveAdmin({ editReservations: true })
  if (denied) return denied
  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  const input = readInput(body)
  const message = validateOtherEvent(input)
  if (message) return NextResponse.json({ ok: false, message }, { status: 400 })
  if (typeof body?.key !== 'string' || !UUID_RE.test(body.key)) return NextResponse.json({ ok: false }, { status: 400 })
  try {
    return NextResponse.json(await createOtherEvent(body.key, input))
  } catch (err) { return fail(err) }
}

export async function PATCH(req: Request) {
  const denied = await requireActiveAdmin({ editReservations: true })
  if (denied) return denied
  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  const input = readInput(body)
  const message = validateOtherEvent(input)
  if (message) return NextResponse.json({ ok: false, message }, { status: 400 })
  if (typeof body?.id !== 'string' || !EVENT_ID_RE.test(body.id)) return NextResponse.json({ ok: false }, { status: 400 })
  try {
    return NextResponse.json(await updateOtherEvent(body.id, input))
  } catch (err) { return fail(err) }
}

export async function DELETE(req: Request) {
  const denied = await requireActiveAdmin({ editReservations: true })
  if (denied) return denied
  const id = new URL(req.url).searchParams.get('id') ?? ''
  if (!EVENT_ID_RE.test(id)) return NextResponse.json({ ok: false }, { status: 400 })
  try {
    return NextResponse.json(await deleteOtherEvent(id))
  } catch (err) { return fail(err) }
}
