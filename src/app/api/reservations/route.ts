import { NextResponse, after } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { notifyNewReservation } from '@/lib/notifyReservation'
import { syncReservationToCalendar } from '@/lib/googleCalendar'

// Web予約フォーム（/reserve）の送信窓口。
// 以前はブラウザ側で「予約の保存」と「通知（メール・LINE・自動返信）の依頼」を
// 別々の通信で行っていたため、保存直後にお客様の電波が切れる・画面を閉じると
// 予約だけ入って通知が一切届かないことがあった（2026-12-01の護摩祈願予約で発生）。
// ここでは保存と通知をサーバー側でまとめて行い、保存できた予約には必ず通知を送る。

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

export async function POST(req: Request) {
  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 })
  }

  // 予約番号はフォーム側で採番したものを使う。同じ送信の再試行（応答だけが
  // 届かずにもう一度押された場合など）で二重登録・二重通知にならないようにするため。
  const id = typeof body.id === 'string' && UUID_RE.test(body.id) ? body.id : crypto.randomUUID()
  const partySize = Number(body.party_size)
  const locale = str(body.locale) || 'ja'
  const type = str(body.type)

  const reservation = {
    id,
    type,
    date: str(body.date),
    time_slot: str(body.time_slot),
    name: str(body.name),
    name_kana: str(body.name_kana),
    email: str(body.email),
    phone: str(body.phone),
    party_size: Number.isFinite(partySize) && partySize >= 1 ? Math.floor(partySize) : 1,
    notes: str(body.notes),
    goma_purpose: type === 'prayer' ? (str(body.goma_purpose) || null) : null,
    locale,
  }

  // 匿名キーで登録する（RLSの「誰でも予約を登録できる」ポリシーの範囲内。
  // ステータス等をお客様側から指定できないよう、項目はここで固定・選別している）。
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { persistSession: false },
      global: {
        fetch: (url, options) => fetch(url, { ...options, cache: 'no-store' }),
      },
    }
  )

  const { data: defaultCategory } = await supabase
    .from('reservation_categories').select('id').eq('is_default', true).maybeSingle()

  const { error } = await supabase.from('reservations').insert({
    ...reservation,
    status: 'unconfirmed',
    category_id: defaultCategory?.id ?? null,
    booking_method: 'homepage',
  })

  if (error) {
    // 同じ予約番号がすでにある＝前回の送信で保存済み（通知もそのとき送信済み）
    if (error.code === '23505') return NextResponse.json({ ok: true, id })
    console.error('[api/reservations] insert failed:', error)
    return NextResponse.json({ ok: false }, { status: 500 })
  }

  // 通知は応答を返したあとも最後まで実行される（お客様が画面を閉じても止まらない）
  after(() => Promise.all([
    notifyNewReservation(reservation),
    syncReservationToCalendar(id),
  ]))

  return NextResponse.json({ ok: true, id })
}
