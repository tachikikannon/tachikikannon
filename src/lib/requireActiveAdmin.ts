import 'server-only'
import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'

// 予約を編集できるロール（useAdminProfile の canEditReservations と揃えておくこと）
const RESERVATION_EDIT_ROLES = ['admin', 'super_admin', 'reservation_admin', 'reservation_search_admin']

// ログイン中の有効な職員だけを通す（管理画面のmiddlewareと同じ基準）。
// editReservations を指定すると、さらに予約を編集できる職員だけに限る。
// 通してよければ null、だめなら返すべき応答を返す。
export async function requireActiveAdmin({ editReservations = false } = {}): Promise<NextResponse | null> {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ ok: false }, { status: 401 })
  const { data: profile } = await supabase
    .from('admin_profiles').select('is_active,role').eq('id', user.id).maybeSingle()
  if (!profile?.is_active || (editReservations && !RESERVATION_EDIT_ROLES.includes(profile.role))) {
    return NextResponse.json({ ok: false }, { status: 403 })
  }
  return null
}
