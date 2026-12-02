import { NextResponse } from 'next/server'
import { notifyNewReservation } from '@/lib/notifyReservation'

// 旧方式（ブラウザが予約を保存したあと、別の通信で通知だけを依頼する）の窓口。
// 現在の予約フォームは /api/reservations で保存と通知をまとめて行うため使っていない。
// 公開直後、更新前の古い画面を開いたままのお客様が送信しても通知が届くよう、
// しばらくは残しておく（数日たって不要になれば削除してよい）。
export async function POST(req: Request) {
  try {
    const body = await req.json()
    await notifyNewReservation(body)
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('notify/reservation error:', err)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}
