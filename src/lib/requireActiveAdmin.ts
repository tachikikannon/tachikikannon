import 'server-only'
import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'

// ログイン中の有効な職員だけを通す（管理画面のmiddlewareと同じ基準）。
// 通してよければ null、だめなら返すべき応答を返す。
export async function requireActiveAdmin(): Promise<NextResponse | null> {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ ok: false }, { status: 401 })
  const { data: profile } = await supabase
    .from('admin_profiles').select('is_active').eq('id', user.id).maybeSingle()
  if (!profile?.is_active) return NextResponse.json({ ok: false }, { status: 403 })
  return null
}
