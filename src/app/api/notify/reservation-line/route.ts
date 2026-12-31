import { NextResponse } from 'next/server'
import { requireActiveAdmin } from '@/lib/requireActiveAdmin'
import { createAdminClient } from '@/lib/supabase-admin'
import { buildReservationLineText, type NewReservationNotice } from '@/lib/notifyReservation'
import { sendLinePush } from '@/lib/line'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// 予約のお知らせを、寺務所のLINEグループにだけ送り直す（送信数の上限などで届かなかったとき用）。
// お客様へのメールは送らない。
export async function POST(req: Request) {
  const denied = await requireActiveAdmin({ editReservations: true })
  if (denied) return denied
  const body = await req.json().catch(() => null) as { id?: unknown } | null
  if (typeof body?.id !== 'string' || !UUID_RE.test(body.id)) return NextResponse.json({ ok: false }, { status: 400 })
  const { data, error } = await createAdminClient().from('reservations').select('*').eq('id', body.id).maybeSingle()
  if (error) {
    console.error('[api/notify/reservation-line] failed:', error)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
  if (!data) return NextResponse.json({ ok: false }, { status: 404 })
  const sent = await sendLinePush(buildReservationLineText(data as NewReservationNotice, '【予約（再通知）】'))
  return NextResponse.json({ ok: sent }, { status: sent ? 200 : 502 })
}
