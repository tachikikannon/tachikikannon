import { NextResponse, after } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { notifyNewContact } from '@/lib/notifyContact'
import { notifyNewApplication } from '@/lib/notifyApplication'
import { notifyNewCodOrder } from '@/lib/notifyCodOrder'

// お問い合わせ・行事の申込（contacts）／申請（applications）／代金引換（cod_orders）の送信窓口。
// 以前はブラウザ側で「登録」と「通知（メール・LINE・自動返信）の依頼」を別々の通信で
// 行っていたため、その間に電波が切れると登録だけされて通知が届かないことがあった
// （予約フォームで2026-12-01に発生、/api/reservations で先に修正済み）。
// ここでは登録と通知をサーバー側でまとめて行い、登録できたものには必ず通知を送る。

type Notifier = (input: any) => Promise<void>

const KINDS: Record<string, { table: string; notify: Notifier; notifyOnly: string[] }> = {
  // locale/temple は自動返信メールの言語・寺名の切り替えに使うだけで、テーブルの列ではない
  contact:     { table: 'contacts',     notify: notifyNewContact,     notifyOnly: ['locale', 'temple'] },
  application: { table: 'applications', notify: notifyNewApplication, notifyOnly: [] },
  'cod-order': { table: 'cod_orders',   notify: notifyNewCodOrder,    notifyOnly: [] },
}

// 管理画面側だけが扱う列。送信内容に含まれていても登録しない（各列のDB既定値が使われる）。
const ADMIN_ONLY = ['status', 'auto_reply_sent', 'assigned_admin_id', 'updated_by', 'updated_at', 'created_at', 'confirmation_email_sent']

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params
  const config = KINDS[kind]
  if (!config) return NextResponse.json({ ok: false }, { status: 404 })

  let body: Record<string, unknown>
  try {
    body = await req.json()
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object')
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 })
  }

  // 番号はフォーム側で採番したものを使う。同じ送信の再試行（応答だけが届かずに
  // もう一度押された場合など）で二重登録・二重通知にならないようにするため。
  const id = typeof body.id === 'string' && UUID_RE.test(body.id) ? body.id : crypto.randomUUID()

  const row: Record<string, unknown> = { id }
  const extras: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(body)) {
    if (key === 'id' || ADMIN_ONLY.includes(key)) continue
    if (config.notifyOnly.includes(key)) extras[key] = value
    else row[key] = value
  }

  // 匿名キーで登録する（RLSの「誰でも登録できる」ポリシーの範囲内）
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

  const { error } = await supabase.from(config.table).insert(row)
  if (error) {
    // 同じ番号がすでにある＝前回の送信で登録済み（通知もそのとき送信済み）
    if (error.code === '23505') return NextResponse.json({ ok: true, id })
    console.error(`[api/forms/${kind}] insert failed:`, error)
    return NextResponse.json({ ok: false }, { status: 500 })
  }

  // 通知は応答を返したあとも最後まで実行される（送信者が画面を閉じても止まらない）
  after(() => config.notify({ ...row, ...extras, id }))

  return NextResponse.json({ ok: true, id })
}
