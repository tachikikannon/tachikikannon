import { NextResponse } from 'next/server'
import { applyCalendarChanges } from '@/lib/googleCalendarChanges'
import { syncCalendarBlocks } from '@/lib/googleCalendarBlocks'
import { sendDailyCalendarDigest } from '@/lib/googleCalendarDigest'
import { importCalendarEvents } from '@/lib/googleCalendarImport'

// Vercelの定期実行（vercel.json）から5分ごとに呼ばれ、カレンダーでの変更・削除と、
// 直接入った新しい予定を予約に反映する。1日1回15時に、変更・削除のまとめをLINEで送る。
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
  // 「予約NG」は急ぎのことが多いため、最初に反映する
  const blocks = await syncCalendarBlocks()
  // 先に削除を反映する（消して入れ直した予定が「同じ予約がある」と判定されないように）
  const changes = await applyCalendarChanges()
  const { ok, imported, failed, skipped } = await importCalendarEvents()
  const digest = await sendDailyCalendarDigest()
  return NextResponse.json({
    ok: ok && changes.ok && blocks.ok, imported, failed: failed + changes.failed, skipped: skipped.length,
    edited: changes.edited, cancelled: changes.cancelled, cleaned: changes.cleaned, held: changes.held.length, notices: changes.notices.length, blocks: blocks.changed, digest,
  })
}
