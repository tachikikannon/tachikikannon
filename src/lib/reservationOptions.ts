import type { BookingMethod, ReservationCategory, ReservationStatus } from '@/types'

// 予約を受けた方法。予約区分（だれの予約か）とは別に記録する
export const BOOKING_METHODS: { value: BookingMethod; label: string }[] = [
  { value: 'homepage', label: 'ホームページ' },
  { value: 'phone',    label: '電話' },
  { value: 'fax',      label: 'FAX' },
  { value: 'email',    label: 'メール' },
]
export function bookingMethodLabel(value: string | null | undefined): string {
  return BOOKING_METHODS.find(m => m.value === value)?.label ?? '未設定'
}

// 以前の予約の記録として残しているだけの区分。新しく選ぶことはできない
const RETIRED_CATEGORY_NAMES = ['団体予約']
export const isRetiredCategory = (c: ReservationCategory) => RETIRED_CATEGORY_NAMES.includes(c.name)
// 選べる区分。currentId: その予約に今付いている区分（使わなくなった区分でも、消さずに表示する）
export function selectableCategories(categories: ReservationCategory[], currentId?: string | null) {
  return categories.filter(c => !isRetiredCategory(c) || c.id === currentId)
}

export const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
  unconfirmed: '未確認', pending: '未確認', provisional: '仮予約', in_progress: '対応中',
  confirmed: '予約確定', completed: '完了', cancelled: 'キャンセル',
}
