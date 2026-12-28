import type { SupabaseClient } from '@supabase/supabase-js'
import { FREE_STATUSES, holdsSlot, parseSlotMinutes } from '@/lib/reservationSlots'

export type SlotTarget = { id: string; type: string; date: string; time_slot: string; party_size: number }

// 同じ時間帯（前後の調整時間を含む）に入っている、枠を使うほかの予約の数と、加えると定員を超えるかどうか
export async function findSlotConflict(supabase: SupabaseClient, target: SlotTarget) {
  const [{ data: others, error }, { data: capacity, error: capacityError }] = await Promise.all([
    supabase.from('reservations').select('time_slot,party_size')
      .eq('date', target.date).eq('type', target.type).neq('id', target.id)
      .not('status', 'in', `(${FREE_STATUSES.join(',')})`),
    supabase.from('capacity_settings').select('max_groups,max_people,buffer_minutes').eq('type', target.type).maybeSingle(),
  ])
  if (error || capacityError) throw new Error((error ?? capacityError)!.message)
  const at = parseSlotMinutes(target.time_slot)
  const same = (others ?? []).filter(o => {
    const other = parseSlotMinutes(o.time_slot)
    return o.time_slot === target.time_slot
      || (at !== null && other !== null && Math.abs(other - at) < (capacity?.buffer_minutes ?? 0))
  })
  const people = same.reduce((sum, o) => sum + o.party_size, 0)
  const over = same.length > 0 && !!capacity
    && ((!!capacity.max_groups && same.length + 1 > capacity.max_groups)
      || (!!capacity.max_people && people + target.party_size > capacity.max_people))
  return { groups: same.length, people, over }
}

// 枠を使っていない予約（仮予約・キャンセル）を、枠を使う状態に変えてよいかを確かめる。やめるときは false
export async function confirmTakingSlot(
  supabase: SupabaseClient, target: SlotTarget & { status: string }, nextStatus: string,
): Promise<boolean> {
  if (holdsSlot(target.status) || !holdsSlot(nextStatus)) return true
  try {
    const { groups, people, over } = await findSlotConflict(supabase, target)
    return !over || confirm(`同じ時間帯に、ほかの予約が${groups}組・${people}名入っています。変更すると定員を超えます。\n\nそれでも変更しますか？`)
  } catch (err) {
    console.error('slot check failed:', err)
    return confirm('この時間の空き状況を確認できませんでした。\n\nこのまま変更しますか？')
  }
}
