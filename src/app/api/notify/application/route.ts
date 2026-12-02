import { NextResponse } from 'next/server'
import { notifyNewApplication } from '@/lib/notifyApplication'

// 旧方式（ブラウザが登録したあと、別の通信で通知だけを依頼する）の窓口。
// 現在のフォームは /api/forms/… で登録と通知をまとめて行うため使っていない。
// 公開直後、更新前の古い画面を開いたままの方が送信しても通知が届くよう、
// しばらくは残しておく（数日たって不要になれば削除してよい）。
export async function POST(req: Request) {
  try {
    await notifyNewApplication(await req.json())
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('notify/application error:', err)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}
