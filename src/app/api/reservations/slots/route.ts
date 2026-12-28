import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { FREE_STATUSES } from '@/lib/reservationSlots'

// 公開の予約カレンダーが空き枠を計算するための、枠を使っている予約の一覧。
// 誰でも読めるため、日付・時間・人数・区分だけを返す（お名前や連絡先、状態は返さない）。
export const dynamic = 'force-dynamic'

const TYPES = ['prayer', 'shakyou', 'shabutu', 'jyuzu', 'zazen']
const MAX_DAYS = 31

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const type = params.get('type') ?? ''
  const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
  if (!isDate(from) || !isDate(to) || !TYPES.includes(type)
    || Date.parse(to) - Date.parse(from) > MAX_DAYS * 24 * 60 * 60 * 1000) {
    return NextResponse.json({ ok: false }, { status: 400 })
  }
  const { data, error } = await createAdminClient()
    .from('reservations').select('date,time_slot,type,party_size,category_id')
    .eq('type', type).gte('date', from).lte('date', to)
    .not('status', 'in', `(${FREE_STATUSES.join(',')})`)
  if (error) {
    console.error('[api/reservations/slots] failed:', error)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
  return NextResponse.json({ ok: true, slots: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } })
}
