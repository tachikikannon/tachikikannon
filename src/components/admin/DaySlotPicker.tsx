'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { FREE_STATUSES, getTimeSlots, blockedDateMatchesType, parseSlotMinutes } from '@/lib/reservationSlots'
import type { ReservationType, SlotOverride } from '@/types'

type DayData = {
  key: string // どの日・種別の内容か。切り替え直後に、前の日の空き状況を出さないための目印
  blocked: { type: string; reason: string } | null
  reservations: { time_slot: string; party_size: number }[]
  capacity: { max_groups: number; max_people: number; buffer_minutes: number }
  overrides: SlotOverride[]
}
type SlotState = 'open' | 'closed' | 'full' | 'buffer'

interface Props {
  reservationType: ReservationType
  /** 護摩祈願の内容。新車祈願は受付時間帯が他の内容より長い（getTimeSlots参照） */
  gomaPurpose?: string | null
  date: string
  selectedTime: string
  /** 空文字は選択の解除 */
  onSelect: (time: string) => void
  /** 仮予約の登録。枠を使わないため、埋まっている枠も選べるようにする */
  tentative?: boolean
  /** 値が変わると、空き状況を読み直す（予約を登録した直後など） */
  refreshKey?: number
  canEdit: boolean
}

// 選んだ1日分の時間枠だけを、ボタンで並べて選ぶ。受付の停止・再開もここでできる。
export default function DaySlotPicker({ reservationType, gomaPurpose, date, selectedTime, onSelect, tentative = false, refreshKey = 0, canEdit }: Props) {
  const supabase = createClient()
  const key = `${reservationType}|${date}`
  const [data, setData] = useState<DayData | null>(null)
  const [failedKey, setFailedKey] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [pressed, setPressed] = useState<{ key: string; slot: string } | null>(null) // 選べない枠を押したときに、理由を出す
  const [notice, setNotice] = useState<{ key: string; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!date) return
    let stale = false
    Promise.all([
      supabase.from('blocked_dates').select('type,reason').eq('date', date),
      supabase.from('reservations').select('time_slot,party_size').eq('type', reservationType).eq('date', date)
        .not('status', 'in', `(${FREE_STATUSES.join(',')})`),
      supabase.from('capacity_settings').select('max_groups,max_people,buffer_minutes').eq('type', reservationType).maybeSingle(),
      supabase.from('slot_overrides').select('*').eq('type', reservationType).eq('date', date),
    ]).then(([bd, rs, cap, ov]) => {
      if (stale) return
      // 読めないまま「空き」と出すと二重に受けてしまうため、表示しない
      if (bd.error || rs.error || cap.error || ov.error) { setFailedKey(key); return }
      setFailedKey(null)
      setData({
        key,
        blocked: (bd.data ?? []).find(b => blockedDateMatchesType(b.type, reservationType)) ?? null,
        reservations: rs.data ?? [],
        capacity: cap.data ?? { max_groups: 5, max_people: 20, buffer_minutes: 0 },
        overrides: (ov.data ?? []) as SlotOverride[],
      })
    })
    return () => { stale = true }
  }, [key, refreshKey, reload]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!date) return <p className="text-sm text-gray-500">先に日付を選んでください。</p>
  if (failedKey === key) {
    return (
      <p role="alert" className="text-sm text-red-600">
        空き状況を読み込めませんでした。
        <button type="button" onClick={() => { setFailedKey(null); setReload(n => n + 1) }} className="underline ml-1">もう一度読み込む</button>
      </p>
    )
  }
  if (data?.key !== key) return <p className="text-sm text-gray-400">空き状況を読み込み中…</p>
  if (data.blocked) {
    return (
      <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
        この日は受付を休止しています{data.blocked.reason ? `（${data.blocked.reason}）` : ''}。
        変えるときは<a href="/admin/blocked-dates" target="_blank" rel="noopener" className="underline">予約不可日</a>を開いてください。
      </p>
    )
  }

  const { reservations, capacity } = data
  const override = (slot: string) => data.overrides.find(o => o.time_slot === slot) ?? null
  const groups = (slot: string) => reservations.filter(r => r.time_slot === slot).length
  const maxGroups = (slot: string) => override(slot)?.max_groups ?? capacity.max_groups
  // 前後の調整時間（分）。護摩祈祷など、所要時間が枠の間隔より長い体験では、
  // 近い時間の予約と重なる枠も受けられない（公開カレンダーと同じ考え方）
  function bufferConflicts(slot: string): string[] {
    const at = parseSlotMinutes(slot)
    if (capacity.buffer_minutes <= 0 || at == null) return []
    return Array.from(new Set(reservations.map(r => r.time_slot).filter(other => {
      const minutes = parseSlotMinutes(other)
      return other !== slot && minutes != null && Math.abs(minutes - at) < capacity.buffer_minutes
    })))
  }
  function stateOf(slot: string): SlotState {
    if (override(slot)?.is_closed) return 'closed'
    if (groups(slot) >= maxGroups(slot)) return 'full'
    return bufferConflicts(slot).length > 0 ? 'buffer' : 'open'
  }
  const selectable = (state: SlotState) => state === 'open' || (tentative && state !== 'closed')

  async function setClosed(slot: string, closed: boolean) {
    setBusy(true)
    setNotice(null)
    const existing = override(slot)
    const hasOtherSettings = !!existing && (
      existing.max_groups != null || existing.max_people != null ||
      existing.reserved_groups != null || existing.reserved_people != null || !!existing.note
    )
    const table = supabase.from('slot_overrides')
    const { error } = closed
      ? await table.upsert({
          type: reservationType, date, time_slot: slot, is_closed: true,
          max_groups: existing?.max_groups ?? null,
          max_people: existing?.max_people ?? null,
          reserved_groups: existing?.reserved_groups ?? null,
          reserved_people: existing?.reserved_people ?? null,
          note: existing?.note ?? null,
        }, { onConflict: 'type,date,time_slot' })
      : hasOtherSettings
        ? await table.update({ is_closed: false }).eq('type', reservationType).eq('date', date).eq('time_slot', slot)
        : await table.delete().eq('type', reservationType).eq('date', date).eq('time_slot', slot)
    setBusy(false)
    if (error) { setNotice({ key, text: '変更できませんでした。もう一度お試しください' }); return }
    if (closed) onSelect('')
    setPressed(null)
    setNotice({ key, text: `${slot}の受付を${closed ? '停止' : '再開'}しました` })
    setReload(n => n + 1)
  }

  const slots = getTimeSlots(reservationType, Number(date.split('-')[1]), gomaPurpose)
  const shown = selectedTime || (pressed?.key === key && slots.includes(pressed.slot) ? pressed.slot : '')
  const shownState = shown ? stateOf(shown) : null

  return (
    <div>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" role="group" aria-label="時間">
        {slots.map(slot => {
          const state = stateOf(slot)
          const can = selectable(state)
          const isSelected = selectedTime === slot
          const label = state === 'closed' ? '受付停止'
            : state === 'full' ? (maxGroups(slot) === 1 ? '予約あり' : '満枠')
            : state === 'buffer' ? '前後に予約'
            : groups(slot) > 0 ? `空き（${groups(slot)}組）` : '空き'
          return (
            <button key={slot} type="button" aria-pressed={isSelected}
              onClick={() => { setNotice(null); setPressed({ key, slot }); onSelect(can ? slot : '') }}
              className={`min-h-[3.25rem] rounded-lg border px-1 py-1.5 text-center transition-colors
                ${isSelected ? 'bg-navy text-white border-navy'
                  : can ? 'bg-white border-navy/40 text-navy hover:bg-navy/5'
                  : 'bg-gray-100 border-gray-200 text-gray-400'}
                ${!isSelected && shown === slot ? 'ring-2 ring-gold' : ''}`}>
              <span className="block text-base font-medium leading-tight">{slot}</span>
              <span className={`block text-[11px] leading-tight ${state === 'closed' && !isSelected ? 'text-red-500' : ''}`}>{label}</span>
            </button>
          )
        })}
      </div>

      {shownState && (
        <div className="text-xs text-gray-500 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          {shownState === 'closed' && <span>{shown}は受付を停止しています。</span>}
          {shownState === 'full' && (tentative
            ? <span>ほかの予約で埋まっていますが、仮予約は入れられます。</span>
            : <span>{shown}はほかの予約で埋まっています。定員は<a href="/admin/reservations/availability" target="_blank" rel="noopener" className="underline">空き状況の詳細設定</a>で変えられます。</span>)}
          {shownState === 'buffer' && (tentative
            ? <span>{bufferConflicts(shown).join('・')}の予約と時間が重なりますが、仮予約は入れられます。</span>
            : <span>{bufferConflicts(shown).join('・')}の予約と時間が重なるため選べません。調整時間は<a href="/admin/capacity" target="_blank" rel="noopener" className="underline">定員設定</a>で変えられます。</span>)}
          {canEdit && shownState === 'closed' && (
            <button type="button" disabled={busy} onClick={() => setClosed(shown, false)} className="text-navy underline py-1 disabled:opacity-50">受付を再開する</button>
          )}
          {canEdit && shownState === 'open' && (
            <button type="button" disabled={busy} onClick={() => setClosed(shown, true)} className="text-red-600 underline py-1 disabled:opacity-50">予約を入れずに、{shown}の受付を停止する</button>
          )}
        </div>
      )}
      {notice?.key === key && <p role="status" className="text-xs text-gray-600 mt-2">{notice.text}</p>}
    </div>
  )
}
