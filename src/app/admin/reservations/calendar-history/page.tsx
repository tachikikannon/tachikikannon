'use client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useAdminProfile } from '@/lib/useAdminProfile'
import { partyLabel } from '@/lib/reservationOptions'
import { reservationTypeLabel } from '@/lib/reservationSlots'
import type { ReservationType } from '@/types'

type Values = Record<string, string | number | null> | null
type Item = {
  id: string
  action: 'calendar_edit' | 'calendar_delete' | 'calendar_unreadable'
  oldValue: Values
  newValue: Values
  createdAt: string
  reservation: { id: string; type: ReservationType; goma_purpose: string | null; date: string; time_slot: string; name: string; party_size: number } | null
  state: 'restorable' | 'restored' | 'changed' | 'missing' | 'notice'
}

const ACTIONS = {
  calendar_edit: { label: '変更', color: 'bg-amber-100 text-amber-700' },
  calendar_delete: { label: '削除 → キャンセル', color: 'bg-red-100 text-red-700' },
  calendar_unreadable: { label: '読み取れない変更', color: 'bg-gray-100 text-gray-600' },
}
const FIELD_LABELS: Record<string, string> = { date: '日付', time_slot: '時間', party_size: '人数', name: 'お名前', status: '状態' }
const STATUS_LABELS: Record<string, string> = { unconfirmed: '未確認', pending: '未確認', provisional: '仮予約', in_progress: '対応中', confirmed: '予約確定' }
const STATE_TEXT: Partial<Record<Item['state'], string>> = {
  restored: '元に戻しました',
  changed: 'このあとに予約が変更されています',
  missing: '予約は管理画面で削除されています',
}

const dateLabel = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' })

function changesOf(item: Item): string[] {
  const { oldValue: before, newValue: after } = item
  if (item.action === 'calendar_unreadable') {
    return [`カレンダーの件名：${after?.title ?? ''}`, `理由：${after?.reason ?? ''}（予約は変えていません）`]
  }
  if (item.action === 'calendar_delete' || !before || !after) return []
  const lines = Object.keys(FIELD_LABELS).filter(k => k in after).map(k => {
    const show = (v: string | number | null) => k === 'date' ? dateLabel(String(v)) : k === 'party_size' ? partyLabel(Number(v)) : k === 'status' ? STATUS_LABELS[String(v)] ?? String(v) : String(v ?? '')
    return `${FIELD_LABELS[k]}：${show(before[k])} → ${show(after[k])}`
  })
  if ('type' in after || 'goma_purpose' in after) {
    const show = (v: NonNullable<Values>) => reservationTypeLabel(
      (v.type ?? item.reservation?.type) as ReservationType, (v.goma_purpose ?? null) as string | null)
    lines.push(`内容：${show(before)} → ${show(after)}`)
  }
  return lines
}

export default function CalendarHistoryPage() {
  const { canEditReservations: canEdit } = useAdminProfile()
  const [items, setItems] = useState<Item[]>([])
  const [limit, setLimit] = useState(50)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/calendar/history?limit=${limit}`)
      const data = await res.json()
      if (!data.ok) throw new Error()
      setItems(data.items)
    } catch {
      setMessage({ text: '履歴を読み込めませんでした。画面を開き直してください', error: true })
    }
    setLoading(false)
  }, [limit])
  useEffect(() => { load() }, [load])

  async function restore(item: Item, force = false) {
    if (!force && !confirm(`${item.reservation?.name ?? ''} 様の予約を、この変更の前に戻しますか？\nGoogleカレンダーも元に戻ります。`)) return
    setBusy(item.id)
    setMessage(null)
    try {
      const res = await fetch('/api/calendar/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, force }),
      })
      const data = await res.json().catch(() => null) as { ok: boolean; confirm?: string; message?: string; calendar?: boolean } | null
      if (data?.confirm) {
        if (confirm(`${data.confirm}\n\nそれでも元に戻しますか？`)) { await restore(item, true); return }
      } else if (data?.ok) {
        setMessage(data.calendar
          ? { text: '元に戻しました。Googleカレンダーにも反映しています', error: false }
          : { text: '予約は元に戻しましたが、Googleカレンダーに反映できませんでした。数分後に自動でやり直します', error: true })
      } else {
        setMessage({ text: data?.message ?? (res.status === 403 ? '変更する権限がありません' : '元に戻せませんでした。もう一度お試しください'), error: true })
      }
      await load()
    } catch {
      setMessage({ text: '通信できませんでした。もう一度お試しください', error: true })
    }
    setBusy(null)
  }

  return (
    <div className="p-8">
      <h1 className="text-2xl font-serif text-navy mb-2">カレンダーの変更履歴</h1>
      <p className="text-sm text-gray-500 mb-6">
        Googleカレンダーで変更・削除された予約の記録です。「元に戻す」を押すと、予約とGoogleカレンダーの両方が変更前に戻ります。お客様へのメールは送られません。
      </p>
      {message && (
        <p role={message.error ? 'alert' : 'status'} className={`mb-4 text-sm ${message.error ? 'text-red-600' : 'text-green-700'}`}>{message.text}</p>
      )}
      <div className="bg-white rounded-xl shadow overflow-hidden">
        <ul className="divide-y divide-gray-100">
          {items.map(item => (
            <li key={item.id} className="px-5 py-4">
              <div className="flex items-center justify-between gap-3 flex-wrap mb-1">
                <span className={`badge ${ACTIONS[item.action].color}`}>{ACTIONS[item.action].label}</span>
                <span className="text-xs text-gray-400">{new Date(item.createdAt).toLocaleString('ja-JP')}</span>
              </div>
              {item.reservation ? (
                <p className="font-medium text-navy">
                  {reservationTypeLabel(item.reservation.type, item.reservation.goma_purpose)}／{dateLabel(item.reservation.date)} {item.reservation.time_slot}／{partyLabel(item.reservation.party_size)}／{item.reservation.name}
                </p>
              ) : <p className="text-sm text-gray-500">（予約の情報がありません）</p>}
              <ul className="text-sm text-gray-600 mt-1 space-y-0.5">
                {changesOf(item).map(line => <li key={line} className="break-words">{line}</li>)}
              </ul>
              <div className="mt-2 flex items-center gap-4 text-sm">
                {item.state === 'restorable' && canEdit && (
                  <button onClick={() => restore(item)} disabled={busy !== null} className="btn-primary text-xs px-4 py-1.5 disabled:opacity-50">
                    {busy === item.id ? '処理中…' : '元に戻す'}
                  </button>
                )}
                {STATE_TEXT[item.state] && <span className="text-xs text-gray-400">{STATE_TEXT[item.state]}</span>}
                {item.reservation && (
                  <Link href={`/admin/reservations?id=${item.reservation.id}`} className="text-xs text-navy underline">予約を開く</Link>
                )}
              </div>
            </li>
          ))}
          {items.length === 0 && (
            <li className="px-5 py-10 text-center text-gray-400 text-sm">
              {loading ? '読み込み中...' : 'Googleカレンダーでの変更・削除は、まだありません'}
            </li>
          )}
        </ul>
      </div>
      {items.length >= limit && limit < 500 && (
        <div className="mt-4 text-center">
          <button onClick={() => setLimit(l => Math.min(l + 100, 500))} className="text-sm text-navy underline">さらに読み込む</button>
        </div>
      )}
    </div>
  )
}
