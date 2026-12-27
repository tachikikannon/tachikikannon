import { NextResponse } from 'next/server'
import { importCalendarEvents } from '@/lib/googleCalendarImport'

// Vercelの定期実行（vercel.json）から5分ごとに呼ばれ、カレンダーに直接入った予定を予約に取り込む。
// 外から値を受け取らず、何度実行しても結果が変わらず、件数しか返さないため、鍵なしでも動くようにしている。
// 環境変数 CRON_SECRET を設定すると、Vercelからの呼び出しだけに限定される。
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const MIN_INTERVAL_MS = 60 * 1000
let lastRunAt = 0

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 })
  }
  // 続けて呼ばれても、GoogleやSupabaseに負荷をかけないようにする
  if (Date.now() - lastRunAt < MIN_INTERVAL_MS) return NextResponse.json({ ok: true, throttled: true })
  lastRunAt = Date.now()
  const { ok, imported, failed, skipped } = await importCalendarEvents()
  return NextResponse.json({ ok, imported, failed, skipped: skipped.length })
}
