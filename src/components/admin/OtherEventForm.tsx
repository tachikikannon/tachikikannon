'use client'
import { useState } from 'react'
import { OTHER_EVENT_LABELS, VISIT_LABELS } from '@/lib/reservationLabels'
import { ENTRY_LABELS, validateOtherEvent, type OtherEventInput } from '@/lib/otherEventInput'
import type { OtherCalendarEvent } from '@/types'

// 参拝のみ・行事・会議・その他（予約ではない予定）の入力欄。Googleカレンダー「ご予約」に保存する。
// 追加のときは event に null を渡し、種類と日付は EntryForm で選んだもの（label・date）を使う。
// event を渡すと、その予定の変更・削除になる。
export default function OtherEventForm({ event, label: fixedLabel, date: fixedDate, canEdit = true, onClose, onSaved }: {
  event: OtherCalendarEvent | null
  label?: string
  date?: string
  canEdit?: boolean
  onClose?: () => void
  onSaved: (title: string) => void
}) {
  // 深夜0時に終わる予定は、終わりの日が前日として届くため翌日に戻す
  const eventEndDate = event && event.endTime === '00:00' ? shiftDay(event.endDate, 1) : event?.endDate
  const [state, setState] = useState<OtherEventInput>({
    label: event?.label && Object.hasOwn(ENTRY_LABELS, event.label) ? event.label : 'その他',
    title: event?.title ?? '',
    description: event?.description ?? '',
    startDate: event?.startDate ?? '',
    endDate: eventEndDate ?? '',
    time: event ? event.time : '10:00',
    endTime: event ? event.endTime : '11:00',
  })
  const [multiDay, setMultiDay] = useState(!!event && eventEndDate !== event.startDate)
  const [key] = useState(() => crypto.randomUUID())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const startDate = fixedDate ?? state.startDate
  const form: OtherEventInput = {
    ...state,
    label: fixedLabel ?? state.label,
    startDate,
    endDate: multiDay && state.endDate > startDate ? state.endDate : startDate,
  }
  const isVisit = Object.hasOwn(VISIT_LABELS, form.label)
  const allDay = form.time === null

  function set(patch: Partial<OtherEventInput>) {
    setState(s => ({ ...s, ...patch }))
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
      if (data?.ok) { onSaved(form.title.trim()); return }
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

  const fields = (
    <form onSubmit={submit} className="space-y-4">
      {event && (
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="admin-label" htmlFor="other-label">種類</label>
            <select id="other-label" className="admin-input" value={state.label} onChange={e => set({ label: e.target.value })}>
              <optgroup label="参拝のみ（祈願・体験なし）">
                {Object.keys(VISIT_LABELS).map(l => <option key={l} value={l}>{l}（参拝のみ）</option>)}
              </optgroup>
              <optgroup label="行事など">
                {Object.keys(OTHER_EVENT_LABELS).map(l => <option key={l} value={l}>{l}</option>)}
              </optgroup>
            </select>
          </div>
          <div>
            <label className="admin-label" htmlFor="other-date">日付</label>
            <input id="other-date" type="date" className="admin-input" value={state.startDate} onChange={e => set({ startDate: e.target.value })} />
          </div>
        </div>
      )}

      <div>
        <label className="admin-label" htmlFor="other-title">件名</label>
        <input id="other-title" className="admin-input" value={form.title} maxLength={200}
          placeholder={isVisit ? '例：○○会 参拝 40名' : undefined}
          onChange={e => set({ title: e.target.value })} />
      </div>

      <div>
        <p className="admin-label">時間</p>
        {!allDay && (
          <div className="flex items-center gap-2 mb-2">
            <input type="time" aria-label="始まりの時間" className="admin-input min-w-0" value={form.time ?? ''}
              onChange={e => set({ time: e.target.value, ...(!multiDay && form.endTime && form.endTime <= e.target.value ? { endTime: oneHourLater(e.target.value) } : {}) })} />
            <span className="text-gray-400 text-sm">〜</span>
            <input type="time" aria-label="終わりの時間" className="admin-input min-w-0" value={form.endTime ?? ''}
              onChange={e => set({ endTime: e.target.value })} />
          </div>
        )}
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-600">
          <label className="flex items-center gap-2 select-none cursor-pointer">
            <input type="checkbox" checked={allDay}
              onChange={e => set(e.target.checked
                ? { time: null, endTime: null, endDate: form.endTime === '00:00' && form.endDate > form.startDate ? shiftDay(form.endDate, -1) : form.endDate }
                : { time: '10:00', endTime: '11:00' })} />
            終日（時間を決めない）
          </label>
          <label className="flex items-center gap-2 select-none cursor-pointer">
            <input type="checkbox" checked={multiDay} disabled={!startDate}
              onChange={e => { setMultiDay(e.target.checked); if (e.target.checked) set({ endDate: shiftDay(startDate, 1) }) }} />
            2日以上にわたる
          </label>
        </div>
        {multiDay && (
          <div className="flex items-center gap-2 mt-2">
            <label className="text-sm text-gray-600 whitespace-nowrap" htmlFor="other-end">終わりの日</label>
            <input id="other-end" type="date" className="admin-input min-w-0" value={form.endDate} min={startDate}
              onChange={e => set({ endDate: e.target.value })} />
          </div>
        )}
      </div>

      <div>
        <label className="admin-label" htmlFor="other-description">メモ（なくても可）</label>
        <textarea id="other-description" rows={2} className="admin-input" value={form.description}
          onChange={e => set({ description: e.target.value })} />
      </div>

      {error && <p role="alert" className="text-sm text-red-600">⚠ {error}</p>}

      {event ? (
        <div className="flex items-center gap-3">
          <button type="submit" disabled={saving || !canEdit} className="btn-primary text-sm px-5 py-2 disabled:opacity-50">
            {saving ? '処理中…' : '変更を保存'}
          </button>
          <button type="button" onClick={onClose} disabled={saving} className="text-xs text-gray-400 underline">やめる</button>
          <button type="button" disabled={saving || !canEdit} className="ml-auto text-xs text-red-500 hover:underline"
            onClick={() => { if (confirm(`「${event.title}」を削除しますか？Googleカレンダーからも消えます。`)) send('DELETE') }}>
            削除
          </button>
        </div>
      ) : (
        <button type="submit" disabled={saving || !canEdit} className="btn-primary w-full text-center disabled:opacity-50">
          {saving ? '処理中…' : 'この内容で予定を追加'}
        </button>
      )}
      <p className="text-[11px] text-gray-400">Googleカレンダー「ご予約」に保存されます。予約の件数や空き状況には影響しません。</p>
    </form>
  )

  if (!event) return fields
  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 bg-black/50 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-xl p-5 w-full max-w-lg my-8 sm:my-0 max-h-[85vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-medium text-navy">予定の変更</h2>
          <button type="button" onClick={onClose} aria-label="閉じる" className="text-gray-400 hover:text-gray-600 text-lg">✕</button>
        </div>
        {fields}
      </div>
    </div>
  )
}

function shiftDay(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
function oneHourLater(time: string): string {
  const [h, m] = time.split(':').map(Number)
  return h >= 23 ? '23:59' : `${String(h + 1).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}
