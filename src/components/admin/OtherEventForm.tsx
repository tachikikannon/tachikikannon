'use client'
import { useState } from 'react'
import { OTHER_EVENT_LABELS, VISIT_LABELS } from '@/lib/reservationLabels'
import { ENTRY_LABELS, validateOtherEvent, type OtherEventInput } from '@/lib/otherEventInput'
import type { OtherCalendarEvent } from '@/types'

// 参拝のみ・行事・会議・その他（予約ではない予定）の入力画面。Googleカレンダー「ご予約」に保存する。
// event を渡すと変更、渡さなければ新規の追加になる。
export default function OtherEventForm({ event, initialDate, onClose, onSaved }: {
  event: OtherCalendarEvent | null
  initialDate: string
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<OtherEventInput>({
    label: event?.label && Object.hasOwn(ENTRY_LABELS, event.label) ? event.label : (event ? 'その他' : '団体予約'),
    title: event?.title ?? '',
    description: event?.description ?? '',
    startDate: event?.startDate ?? initialDate,
    // 深夜0時に終わる予定は、終わりの日が前日として届くため翌日に戻す
    endDate: event ? (event.endTime === '00:00' ? nextDay(event.endDate) : event.endDate) : initialDate,
    time: event ? event.time : '10:00',
    endTime: event ? event.endTime : '11:00',
  })
  const [key] = useState(() => crypto.randomUUID())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isVisit = Object.hasOwn(VISIT_LABELS, form.label)
  const allDay = form.time === null

  function set(patch: Partial<OtherEventInput>) {
    setForm(f => ({ ...f, ...patch }))
  }

  async function send(method: 'POST' | 'PATCH' | 'DELETE') {
    setSaving(true)
    setError(null)
    try {
      const res = method === 'DELETE'
        ? await fetch(`/api/calendar/events?id=${encodeURIComponent(event!.id)}`, { method })
        : await fetch('/api/calendar/events', {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(method === 'POST' ? { ...form, key } : { ...form, id: event!.id }),
          })
      const data = await res.json().catch(() => null) as { ok: boolean; message?: string } | null
      if (data?.ok) { onSaved(); return }
      setError(data?.message ?? (res.status === 403 ? '変更する権限がありません' : '保存できませんでした。もう一度お試しください'))
    } catch {
      setError('通信できませんでした。もう一度お試しください')
    }
    setSaving(false)
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const message = validateOtherEvent(form)
    if (message) { setError(message); return }
    send(event ? 'PATCH' : 'POST')
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 bg-black/50 overflow-y-auto">
      <form onSubmit={submit} className="bg-white rounded-xl shadow-xl p-5 w-full max-w-lg my-8 sm:my-0 max-h-[85vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-medium text-navy">{event ? '予定の変更' : '参拝・行事・その他を追加'}</h2>
          <button type="button" onClick={onClose} aria-label="閉じる" className="text-gray-400 hover:text-gray-600 text-lg">✕</button>
        </div>

        {([['参拝のみ（体験・祈祷なし）', VISIT_LABELS, 'grid-cols-2'], ['行事など', OTHER_EVENT_LABELS, 'grid-cols-3']] as const).map(([heading, labels, columns]) => (
        <div key={heading}>
          <p className="admin-label">{heading}</p>
          <div className={`grid ${columns} gap-2`}>
            {Object.entries(labels).map(([label, color]) => (
              <button key={label} type="button" onClick={() => set({ label })} aria-pressed={form.label === label}
                className={`px-3 py-2.5 rounded-lg border text-sm ${form.label === label ? 'font-medium ring-2 ring-offset-1 ring-navy' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
                style={form.label === label ? { backgroundColor: color.background, color: color.text } : undefined}>
                {label}
              </button>
            ))}
          </div>
        </div>
        ))}
        {isVisit && (
          <p className="text-xs text-gray-500">護摩・念珠・写経などの体験や祈祷があるときは、こちらではなく、日付を押して「予約を追加」から入れてください。</p>
        )}

        <div>
          <label className="admin-label" htmlFor="other-title">件名</label>
          <input id="other-title" className="admin-input w-full" value={form.title} maxLength={200}
            placeholder={isVisit ? '例：○○会 参拝 40名' : undefined}
            onChange={e => set({ title: e.target.value })} />
        </div>

        <div>
          <label className="flex items-center gap-2 text-sm text-gray-600 mb-2 select-none cursor-pointer">
            <input type="checkbox" checked={allDay}
              onChange={e => set(e.target.checked
                ? { time: null, endTime: null, endDate: form.endTime === '00:00' && form.endDate > form.startDate ? prevDay(form.endDate) : form.endDate }
                : { time: '10:00', endTime: '11:00' })} />
            終日（時間を決めない）
          </label>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500 w-10 shrink-0 whitespace-nowrap">始まり</span>
              <input type="date" aria-label="始まりの日" className="admin-input min-w-0" value={form.startDate}
                onChange={e => {
                  const startDate = e.target.value
                  // 1日だけの予定なら、終わりの日も一緒に動かす
                  set({ startDate, ...(form.endDate === form.startDate || form.endDate < startDate ? { endDate: startDate } : {}) })
                }} />
              {!allDay && <input type="time" aria-label="始まりの時間" className="admin-input min-w-0" value={form.time ?? ''}
                onChange={e => set({ time: e.target.value })} />}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500 w-10 shrink-0 whitespace-nowrap">終わり</span>
              <input type="date" aria-label="終わりの日" className="admin-input min-w-0" value={form.endDate}
                onChange={e => set({ endDate: e.target.value })} />
              {!allDay && <input type="time" aria-label="終わりの時間" className="admin-input min-w-0" value={form.endTime ?? ''}
                onChange={e => set({ endTime: e.target.value })} />}
            </div>
          </div>
        </div>

        <div>
          <label className="admin-label" htmlFor="other-description">メモ（なくても可）</label>
          <textarea id="other-description" rows={3} className="admin-input w-full" value={form.description}
            onChange={e => set({ description: e.target.value })} />
        </div>

        {error && <p role="alert" className="text-sm text-red-600">⚠ {error}</p>}

        <div className="flex items-center gap-3">
          <button type="submit" disabled={saving} className="btn-primary text-sm px-5 py-2 disabled:opacity-50">
            {saving ? '処理中…' : event ? '変更を保存' : '追加する'}
          </button>
          <button type="button" onClick={onClose} disabled={saving} className="text-xs text-gray-400 underline">やめる</button>
          {event && (
            <button type="button" disabled={saving} className="ml-auto text-xs text-red-500 hover:underline"
              onClick={() => { if (confirm(`「${event.title}」を削除しますか？Googleカレンダーからも消えます。`)) send('DELETE') }}>
              削除
            </button>
          )}
        </div>
        <p className="text-[11px] text-gray-400">Googleカレンダー「ご予約」に保存されます。予約の件数や空き状況には影響しません。</p>
      </form>
    </div>
  )
}

function shiftDay(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
const nextDay = (date: string) => shiftDay(date, 1)
const prevDay = (date: string) => shiftDay(date, -1)
