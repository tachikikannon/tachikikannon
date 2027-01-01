import type { BookingMethod, ReservationStatus } from '@/types'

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

// 人数が0の予約は「人数不明」として扱う（空き状況では0名と数える）
export const PARTY_UNKNOWN = '人数不明'
export const partyLabel = (size: number) => size > 0 ? `${size}名` : PARTY_UNKNOWN

export const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
  unconfirmed: '未確認', pending: '未確認', provisional: '仮予約', in_progress: '対応中',
  confirmed: '予約確定', completed: '完了', cancelled: 'キャンセル',
}
