// 管理画面（ブラウザ）から、予約1件をGoogleカレンダーへ反映するよう依頼する。
// 予約の保存はすでに終わっているため、結果は待たず、失敗しても操作は止めない。
export function requestCalendarSync(reservationId: string): void {
  fetch('/api/calendar/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: reservationId }),
    keepalive: true, // 直後に画面を閉じても送信を続ける
  }).catch(err => console.error('calendar sync request failed:', err))
}
