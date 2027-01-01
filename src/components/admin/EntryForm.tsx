'use client'
import { useState } from 'react'
import { useAdminProfile } from '@/lib/useAdminProfile'
import { GOMA_PURPOSE_OPTIONS, reservationTypeLabel } from '@/lib/reservationSlots'
import { OTHER_EVENT_LABELS, VISIT_LABELS } from '@/lib/reservationLabels'
import NewReservationForm from '@/components/admin/NewReservationForm'
import OtherEventForm from '@/components/admin/OtherEventForm'
import type { ReservationType } from '@/types'

const EVENT_PREFIX = 'event:'
const EXPERIENCES: ReservationType[] = ['jyuzu', 'shakyou', 'shabutu', 'zazen']

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
function weekday(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('ja-JP', { weekday: 'short', timeZone: 'UTC' })
}

// 予約も、参拝・行事などの予定も、ここ1つから入力する。
// 先に「種類」と「日付」を選ぶと、それに必要な項目だけが下に出る。
export default function EntryForm({ initialDate, onCreated }: {
  initialDate?: string
  /** 登録できた直後に呼ばれる（一覧の読み直しなどに使う） */
  onCreated?: (kind: 'reservation' | 'event') => void
}) {
  const { canEditReservations: canEdit } = useAdminProfile()
  const [kind, setKind] = useState('prayer:gokigan')
  const [date, setDate] = useState(initialDate ?? '')
  const [added, setAdded] = useState<string | null>(null)
  const [eventKey, setEventKey] = useState(0) // 登録のたびに変え、予定の入力欄を空に戻す

  const eventLabel = kind.startsWith(EVENT_PREFIX) ? kind.slice(EVENT_PREFIX.length) : null
  const [type, gomaPurpose] = kind.split(':') as [ReservationType, string | undefined]

  return (
    <div className="space-y-4">
      {!canEdit && (
        <p className="text-sm text-gray-500 bg-gray-50 border border-gray-200 rounded-lg p-4">
          閲覧のみのアカウントです。予約の登録は管理者にご依頼ください。
        </p>
      )}

      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className="admin-label" htmlFor="entry-kind">種類</label>
          <select id="entry-kind" className="admin-input" value={kind} onChange={e => { setKind(e.target.value); setAdded(null) }}>
            <optgroup label="祈願">
              {GOMA_PURPOSE_OPTIONS.map(p => <option key={p.value} value={`prayer:${p.value}`}>{reservationTypeLabel('prayer', p.value)}</option>)}
            </optgroup>
            <optgroup label="体験">
              {EXPERIENCES.map(t => <option key={t} value={t}>{reservationTypeLabel(t)}</option>)}
            </optgroup>
            <optgroup label="参拝のみ（祈願・体験なし）">
              {Object.keys(VISIT_LABELS).map(l => <option key={l} value={EVENT_PREFIX + l}>{l}（参拝のみ）</option>)}
            </optgroup>
            <optgroup label="行事など">
              {Object.keys(OTHER_EVENT_LABELS).map(l => <option key={l} value={EVENT_PREFIX + l}>{l}</option>)}
            </optgroup>
          </select>
        </div>
        <div>
          <label className="admin-label" htmlFor="entry-date">日付{date && `（${weekday(date)}）`}</label>
          <div className="flex gap-1.5">
            <button type="button" aria-label="前の日" disabled={!date} onClick={() => { setDate(addDays(date, -1)); setAdded(null) }}
              className="px-3 rounded border border-gray-300 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-40">‹</button>
            <input id="entry-date" type="date" className="admin-input min-w-0" value={date}
              onChange={e => { setDate(e.target.value); setAdded(null) }} />
            <button type="button" aria-label="次の日" disabled={!date} onClick={() => { setDate(addDays(date, 1)); setAdded(null) }}
              className="px-3 rounded border border-gray-300 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-40">›</button>
          </div>
        </div>
      </div>

      {eventLabel === null ? (
        <NewReservationForm type={type} gomaPurpose={type === 'prayer' ? gomaPurpose ?? 'gokigan' : null} date={date} canEdit={canEdit}
          onCreated={text => { setAdded(text); onCreated?.('reservation') }} />
      ) : (
        <OtherEventForm key={eventKey} event={null} label={eventLabel} date={date} canEdit={canEdit}
          onSaved={title => { setAdded(`${date}「${title}」`); setEventKey(n => n + 1); onCreated?.('event') }} />
      )}

      {added && (
        <p role="status" className="text-green-700 bg-green-50 border border-green-200 rounded-lg text-sm p-3">
          ✓ {added}を登録しました。続けて入力できます。
        </p>
      )}
    </div>
  )
}
