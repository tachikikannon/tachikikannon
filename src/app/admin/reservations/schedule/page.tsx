'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useAdminProfile } from '@/lib/useAdminProfile'
import { getTimeSlots, nowInJST, reservationTypeLabel, GOMA_PURPOSE_OPTIONS } from '@/lib/reservationSlots'
import { updateReservationStatus } from '@/lib/reservationStatus'
import { confirmTakingSlot } from '@/lib/slotConflict'
import { requestCalendarSync } from '@/lib/requestCalendarSync'
import { BOOKING_METHODS, bookingMethodLabel, selectableCategories } from '@/lib/reservationOptions'
import { OTHER_EVENT_LABELS, RESERVATION_LABELS, reservationLabelName } from '@/lib/reservationLabels'
import EntryForm from '@/components/admin/EntryForm'
import OtherEventForm from '@/components/admin/OtherEventForm'
import type { AdminProfile, BookingMethod, OtherCalendarEvent, Reservation, ReservationCategory, ReservationStatus } from '@/types'

type EditForm = {
  date: string; time_slot: string; name: string; name_kana: string
  email: string; phone: string; party_size: number; notes: string; goma_purpose: string
}

const STATUS_LABELS: Record<ReservationStatus, string> = {
  unconfirmed: '未確認', pending: '未確認', provisional: '仮予約', in_progress: '対応中', confirmed: '予約確定', completed: '完了', cancelled: 'キャンセル'
}
const STATUS_COLORS: Record<ReservationStatus, string> = {
  unconfirmed: 'bg-yellow-100 text-yellow-700',
  pending: 'bg-yellow-100 text-yellow-700',
  provisional: 'bg-purple-100 text-purple-700',
  in_progress: 'bg-blue-100 text-blue-700',
  confirmed: 'bg-green-100 text-green-700',
  completed: 'bg-gray-200 text-gray-600',
  cancelled: 'bg-gray-100 text-gray-500',
}
const STATUS_OPTIONS: ReservationStatus[] = ['unconfirmed', 'provisional', 'in_progress', 'confirmed', 'completed', 'cancelled']
const WEEKDAY_LABELS = ['月', '火', '水', '木', '金', '土', '日']

// 行事・会議などの予定の色。ラベルの無い予定は、予約と見間違えないよう白地にする
function otherEventColor(e: OtherCalendarEvent) {
  const colors: Record<string, { background: string; text: string }> = { ...RESERVATION_LABELS, ...OTHER_EVENT_LABELS }
  return colors[e.label ?? ''] ?? { background: '#ffffff', text: '#374151' }
}

// この画面の日付計算はすべてnowInJST()由来のUTC系メソッドで統一する
// （ReservationCalendar.tsxと同じ理由。詳しくはreservationSlots.tsのnowInJSTを参照）。
function dstr(d: Date) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

function timeSlotValue(slot: string) {
  if (slot === '午前') return -2
  if (slot === '午後') return -1
  const m = slot.match(/^(\d+):(\d+)/)
  return m ? Number(m[1]) * 60 + Number(m[2]) : 999
}

function getMonthMatrix(year: number, month: number) {
  const firstDay = new Date(Date.UTC(year, month, 1))
  const startWeekday = (firstDay.getUTCDay() + 6) % 7 // 月曜=0始まり
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const cells: (Date | null)[] = []
  for (let i = 0; i < startWeekday; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(Date.UTC(year, month, d)))
  while (cells.length % 7 !== 0) cells.push(null)
  const weeks: (Date | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

export default function AdminReservationSchedulePage() {
  const supabase = createClient()
  const { profile, canEditReservations: canEdit } = useAdminProfile()
  const today = nowInJST()
  const [year, setYear] = useState(today.getUTCFullYear())
  const [month, setMonth] = useState(today.getUTCMonth()) // 0始まり
  const [list, setList] = useState<Reservation[]>([])
  const [admins, setAdmins] = useState<AdminProfile[]>([])
  const [categories, setCategories] = useState<ReservationCategory[]>([])
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [detail, setDetail] = useState<Reservation | null>(null)
  const [mailNotice, setMailNotice] = useState<string | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [pendingStatus, setPendingStatus] = useState<ReservationStatus | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  const [editForm, setEditForm] = useState<EditForm | null>(null)
  const [saving, setSaving] = useState(false)
  const [calendarSyncing, setCalendarSyncing] = useState(false)
  const [calendarNotice, setCalendarNotice] = useState<string | null>(null)
  const [missingLabels, setMissingLabels] = useState<string[]>([])
  const [calendarSkipped, setCalendarSkipped] = useState<{ title: string; date: string; reason: string }[]>([])
  const [otherEvents, setOtherEvents] = useState<OtherCalendarEvent[]>([])
  // 参拝・行事・その他の予定の変更画面
  const [otherForm, setOtherForm] = useState<OtherCalendarEvent | null>(null)
  // 予約・予定の追加画面。開いたときの日付を入れる
  const [entryDate, setEntryDate] = useState<string | null>(null)
  const [otherEventsError, setOtherEventsError] = useState(false)
  // カレンダーでの変更のうち、確認が必要なもの（読み取れない変更・まとめて消された予定）
  const [calendarChecks, setCalendarChecks] = useState<{ title: string; date: string; reason: string }[]>([])
  const [heldDeletions, setHeldDeletions] = useState<{ title: string; date: string }[]>([])
  const loadSeq = useRef(0)
  const otherSeq = useRef(0)
  const statusSaving = useRef(false)

  const weeks = useMemo(() => getMonthMatrix(year, month), [year, month])
  const monthLabel = new Date(year, month, 1).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long' })

  async function load() {
    const seq = ++loadSeq.current
    const first = dstr(new Date(Date.UTC(year, month, 1)))
    const last = dstr(new Date(Date.UTC(year, month + 1, 0)))
    const { data, error } = await supabase.from('reservations').select('*').gte('date', first).lte('date', last)
    // 後から始めた読み込み（月の切り替え等）がある場合は、古い結果で一覧を上書きしない
    if (seq !== loadSeq.current) return
    // 読み込みに失敗したときは、一覧を空にせず直前の表示を残す
    if (!error) setList(data ?? [])
    const { data: adminData } = await supabase.from('admin_profiles').select('*').eq('is_active', true)
    setAdmins(adminData ?? [])
    const { data: categoryData } = await supabase.from('reservation_categories').select('*').order('sort_order')
    setCategories(categoryData ?? [])
  }
  // Googleカレンダーの行事・会議など（予約ではない予定）。読み込みに少し時間がかかるため、予約とは別に読む
  async function loadOtherEvents() {
    const seq = ++otherSeq.current
    const first = dstr(new Date(Date.UTC(year, month, 1)))
    const last = dstr(new Date(Date.UTC(year, month + 1, 0)))
    let events: OtherCalendarEvent[] | null = null
    try {
      const res = await fetch(`/api/calendar/events?from=${first}&to=${last}`)
      if (res.ok) events = (await res.json()).events
    } catch { /* 下でまとめて知らせる */ }
    if (seq !== otherSeq.current) return
    setOtherEventsError(!events)
    setOtherEvents(events ?? [])
  }
  useEffect(() => { load(); loadOtherEvents() }, [year, month])

  function changeMonth(diff: number) {
    const d = new Date(Date.UTC(year, month + diff, 1))
    setYear(d.getUTCFullYear())
    setMonth(d.getUTCMonth())
    setSelectedDate(null)
    setDetail(null)
  }

  function goToday() {
    setYear(today.getUTCFullYear())
    setMonth(today.getUTCMonth())
    setSelectedDate(dstr(today))
  }

  function openDetail(r: Reservation | null) {
    setDetail(r)
    setPendingStatus(null)
    setMailNotice(null)
    setStatusError(null)
    setIsEditing(false)
    setEditForm(null)
  }

  function startEdit() {
    if (!detail) return
    setEditForm({
      date: detail.date, time_slot: detail.time_slot, name: detail.name, name_kana: detail.name_kana,
      email: detail.email, phone: detail.phone, party_size: detail.party_size, notes: detail.notes ?? '',
      goma_purpose: detail.goma_purpose ?? 'gokigan',
    })
    setIsEditing(true)
  }

  function cancelEdit() {
    setIsEditing(false)
    setEditForm(null)
  }

  async function saveEdit() {
    if (!detail || !editForm) return
    setSaving(true)
    const { error } = await supabase.from('reservations').update({
      date: editForm.date,
      time_slot: editForm.time_slot,
      name: editForm.name,
      name_kana: editForm.name_kana,
      email: editForm.email,
      phone: editForm.phone,
      party_size: editForm.party_size,
      notes: editForm.notes || null,
      goma_purpose: detail.type === 'prayer' ? editForm.goma_purpose : null,
    }).eq('id', detail.id)
    setSaving(false)
    if (error) { alert('保存に失敗しました：' + error.message); return }
    requestCalendarSync(detail.id)
    setIsEditing(false)
    setDetail(d => d ? { ...d, ...editForm, notes: editForm.notes || null } : d)
    setEditForm(null)
    load()
  }

  async function updateStatus(id: string, status: ReservationStatus) {
    if (statusSaving.current) return // 二重タップによる二重送信を防ぐ
    statusSaving.current = true
    setStatusError(null)
    setMailNotice(null)
    const target = list.find(r => r.id === id)
    if (target && !(await confirmTakingSlot(supabase, target, status))) { statusSaving.current = false; return }
    const result = await updateReservationStatus(supabase, id, status)
    statusSaving.current = false
    if (!result.ok) {
      // 保存に失敗したときは確定メールを送らない（メールだけ送られて状態が変わらない状態を防ぐ）
      console.error('reservation status update failed:', result.message)
      setStatusError(`ステータスを変更できませんでした（${result.message}）。もう一度お試しください。メールは送信していません。`)
      return
    }
    load()
    if (detail?.id === id) setDetail(d => d ? { ...d, status } : d)

    if (status === 'confirmed' && target && target.email) {
      setMailNotice('確定メールを送信中…')
      fetch('/api/notify/reservation-confirmed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: target.name, email: target.email, type: target.type,
          date: target.date, time_slot: target.time_slot, party_size: target.party_size,
          locale: target.locale, // 英語で予約したお客様に英語の確定メールを送るために必要
        }),
      })
        .then(res => res.json())
        .then(async data => {
          setMailNotice(data.ok ? '確定メールを送信しました' : '確定メールの送信に失敗しました')
          if (data.ok) {
            const { error: flagError } = await supabase.from('reservations').update({ confirmation_email_sent: true }).eq('id', id)
            if (flagError) setMailNotice('確定メールは送信しましたが、送信済みの記録に失敗しました')
            load()
            if (detail?.id === id) setDetail(d => d ? { ...d, confirmation_email_sent: true } : d)
          }
        })
        .catch(err => { console.error('confirm mail failed:', err); setMailNotice('確定メールの送信に失敗しました') })
    }
  }

  async function updateAssignee(id: string, assigned_admin_id: string) {
    await supabase.from('reservations').update({ assigned_admin_id: assigned_admin_id || null }).eq('id', id)
    requestCalendarSync(id)
    load()
    if (detail?.id === id) setDetail(d => d ? { ...d, assigned_admin_id: assigned_admin_id || null } : d)
  }

  async function updateMethod(id: string, method: BookingMethod | '') {
    const booking_method = method || null
    const { error } = await supabase.from('reservations').update({ booking_method }).eq('id', id)
    if (error) { alert('保存に失敗しました：' + error.message); return }
    requestCalendarSync(id)
    load()
    if (detail?.id === id) setDetail(d => d ? { ...d, booking_method } : d)
  }

  async function updateCategory(id: string, category_id: string) {
    await supabase.from('reservations').update({ category_id: category_id || null }).eq('id', id)
    requestCalendarSync(id)
    load()
    if (detail?.id === id) setDetail(d => d ? { ...d, category_id: category_id || null } : d)
  }

  // 今日以降の予約をまとめてGoogleカレンダーへ反映する（初回の取り込み・反映漏れの修復用）。
  // ふだんは予約の登録・変更のたびに自動で反映されるため、押す必要はない。
  // deletions: まとめて消された予定の扱い（cancel: キャンセルにする／restore: カレンダーに戻す）
  async function syncCalendar(deletions?: 'cancel' | 'restore') {
    setCalendarSyncing(true)
    setCalendarNotice(null)
    setCalendarSkipped([])
    setCalendarChecks([])
    setHeldDeletions([])
    setMissingLabels([])
    try {
      const res = await fetch('/api/calendar/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true, deletions }),
      })
      const data = await res.json()
      const imported = data.imported as { ok: boolean; imported: number; skipped: { title: string; date: string; reason: string }[] } | undefined
      const changes = data.changes as { ok: boolean; edited: number; cancelled: number; held: { title: string; date: string }[]; notices: { title: string; date: string; reason: string }[] } | undefined
      setCalendarSkipped(imported?.skipped ?? [])
      setCalendarChecks(changes?.notices ?? [])
      setHeldDeletions(changes?.held ?? [])
      setMissingLabels(data.missingLabels ?? [])
      if (imported?.imported || changes?.edited || changes?.cancelled) load()
      loadOtherEvents()
      if (data.ok && (imported?.ok === false || changes?.ok === false || data.blocks?.ok === false)) setCalendarNotice('Googleカレンダーの内容に、取り込めなかったものがあります。もう一度お試しください')
      else if (data.ok) setCalendarNotice(`今日以降の予約${data.count}件をGoogleカレンダーに反映しました（カレンダーから取り込んだもの：新しい予約${imported?.imported ?? 0}件・変更${changes?.edited ?? 0}件・削除${changes?.cancelled ?? 0}件）${data.blocks?.changed ? '。「予約NG」に合わせて、受付の停止・再開も反映しました' : ''}`)
      else if (data.reason === 'not_configured') setCalendarNotice('Googleカレンダー連携の初期設定がまだ済んでいません')
      else setCalendarNotice(`Googleカレンダーに反映できなかった予約があります（成功${data.count ?? 0}件・失敗${data.failed ?? 0}件）`)
    } catch {
      setCalendarNotice('Googleカレンダーに反映できませんでした。もう一度お試しください')
    }
    setCalendarSyncing(false)
  }

  async function remove(id: string) {
    if (!confirm('この予約を削除しますか？削除すると元に戻せません。')) return
    const { data, error } = await supabase.from('reservations').delete().eq('id', id).select('id')
    if (error) { alert('削除に失敗しました：' + error.message); return }
    if (!data || data.length === 0) { alert('削除できませんでした（権限がない可能性があります）。管理者にご確認ください。'); return }
    requestCalendarSync(id)
    setDetail(null)
    load()
  }

  const adminName = (id: string | null) => admins.find(a => a.id === id)?.name || '未割当'
  const categoryName = (id: string | null) => categories.find(c => c.id === id)?.name || '区分なし'

  const byDate = useMemo(() => {
    const map = new Map<string, Reservation[]>()
    for (const r of list) {
      const arr = map.get(r.date) ?? []
      arr.push(r)
      map.set(r.date, arr)
    }
    for (const arr of map.values()) arr.sort((a, b) => timeSlotValue(a.time_slot) - timeSlotValue(b.time_slot))
    return map
  }, [list])

  const dayList = selectedDate ? (byDate.get(selectedDate) ?? []) : []
  const otherEventsOn = (date: string) => otherEvents.filter(e => e.startDate <= date && date <= e.endDate)
  const dayOtherEvents = selectedDate ? otherEventsOn(selectedDate) : []
  const selectedDateLabel = selectedDate
    ? new Date(selectedDate + 'T00:00:00').toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' })
    : ''

  // タグの色はGoogleカレンダーと同じ。キャンセルはグレーの打消し線、未確認は●で強調する。
  function tagProps(r: Reservation) {
    const base = 'truncate rounded px-1 py-0.5 text-[10px]'
    if (r.status === 'cancelled') return { className: `${base} bg-gray-100 text-gray-400 line-through` }
    const color = RESERVATION_LABELS[reservationLabelName(r, categories.find(c => c.id === r.category_id)?.name)]
    return { className: base, style: { backgroundColor: color.background, color: color.text } }
  }

  return (
    <div className="p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-serif text-navy">予約スケジュール</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => changeMonth(-1)} className="px-3 py-1.5 rounded border bg-white text-sm hover:bg-gray-50">‹</button>
          <span className="text-sm font-medium text-navy w-28 text-center">{monthLabel}</span>
          <button onClick={() => changeMonth(1)} className="px-3 py-1.5 rounded border bg-white text-sm hover:bg-gray-50">›</button>
          <button onClick={goToday} className="px-3 py-1.5 rounded border bg-white text-xs hover:bg-gray-50">今日</button>
          {canEdit && (
            <button onClick={() => setEntryDate(selectedDate ?? dstr(today))} className="btn-primary text-xs px-3 py-1.5">
              ＋ 予約・予定を追加
            </button>
          )}
          {canEdit && (
            <button onClick={() => syncCalendar()} disabled={calendarSyncing}
              className="px-3 py-1.5 rounded border bg-white text-xs hover:bg-gray-50 disabled:opacity-50">
              {calendarSyncing ? '同期中…' : 'Googleカレンダーと同期'}
            </button>
          )}
        </div>
      </div>
      {calendarNotice && <p role="status" className="mb-4 text-sm text-gray-600">{calendarNotice}</p>}
      {missingLabels.length > 0 && (
        <p role="alert" className="mb-4 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
          Googleカレンダー「ご予約」に次のラベルが無いため、色が付きません：{missingLabels.join('、')}
        </p>
      )}
      {heldDeletions.length > 0 && (
        <div role="alert" className="mb-4 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          <p className="font-medium">Googleカレンダーで、予定が一度に{heldDeletions.length}件消されています。予約はまだキャンセルにしていません</p>
          <ul className="list-disc pl-5 mt-1 space-y-0.5">
            {heldDeletions.map((h, i) => <li key={i}>{h.date} {h.title}</li>)}
          </ul>
          <div className="flex flex-wrap gap-2 mt-3">
            <button onClick={() => syncCalendar('restore')} disabled={calendarSyncing} className="btn-primary text-xs px-4 py-1.5 disabled:opacity-50">カレンダーに戻す</button>
            <button onClick={() => { if (confirm(`${heldDeletions.length}件の予約をキャンセルにしますか？`)) syncCalendar('cancel') }} disabled={calendarSyncing}
              className="px-4 py-1.5 rounded border border-red-300 bg-white text-xs disabled:opacity-50">すべてキャンセルにする</button>
          </div>
        </div>
      )}
      {calendarChecks.length > 0 && (
        <div role="alert" className="mb-4 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
          <p className="font-medium">確認が必要なカレンダーの予定があります（予約は変えていません）</p>
          <ul className="list-disc pl-5 mt-1 space-y-0.5">
            {calendarChecks.map((s, i) => <li key={i}>{s.date}「{s.title}」：{s.reason}</li>)}
          </ul>
        </div>
      )}
      {calendarSkipped.length > 0 && (
        <div role="alert" className="mb-4 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
          <p className="font-medium">予約に取り込まなかったカレンダーの予定があります</p>
          <ul className="list-disc pl-5 mt-1 space-y-0.5">
            {calendarSkipped.map((s, i) => <li key={i}>{s.date}「{s.title}」：{s.reason}</li>)}
          </ul>
        </div>
      )}

      {otherEventsError && (
        <p role="alert" className="mb-4 text-sm text-amber-800">Googleカレンダーの参拝・行事・その他の予定を読み込めませんでした（予約の表示には影響ありません）</p>
      )}

      {/* 凡例（Googleカレンダー「ご予約」と同じ色分け） */}
      <div className="flex flex-wrap gap-3 mb-4 text-xs text-gray-500">
        {Object.entries({ ...RESERVATION_LABELS, ...OTHER_EVENT_LABELS }).map(([label, color]) => (
          <span key={label} className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm" style={{ backgroundColor: color.background }} />
            {label}
          </span>
        ))}
      </div>

      {/* 月間カレンダー */}
      <div className="bg-white rounded-xl shadow overflow-hidden mb-6">
        <div className="grid grid-cols-7 bg-gray-50 border-b">
          {WEEKDAY_LABELS.map(w => (
            <div key={w} className="text-center text-xs text-gray-500 py-2">{w}</div>
          ))}
        </div>
        <div className="divide-y">
          {weeks.map((week, wi) => (
            <div key={wi} className="grid grid-cols-7 divide-x">
              {week.map((d, di) => {
                if (!d) return <div key={di} className="min-h-[6.5rem] bg-gray-50" />
                const ds = dstr(d)
                const items = byDate.get(ds) ?? []
                const others = otherEventsOn(ds)
                const visibleOthers = others.slice(0, 2)
                const isToday = ds === dstr(today)
                const isSelected = ds === selectedDate
                const visible = items.slice(0, 3)
                const overflow = items.length - visible.length + others.length - visibleOthers.length
                return (
                  <button key={di} onClick={() => { setSelectedDate(ds); openDetail(null) }}
                    className={`min-h-[6.5rem] p-1.5 text-left align-top hover:bg-blue-50 transition-colors
                      ${isSelected ? 'bg-blue-50 ring-1 ring-inset ring-navy/30' : ''}`}>
                    <span className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-xs
                      ${isToday ? 'bg-navy text-white' : 'text-gray-500'}`}>{d.getUTCDate()}</span>
                    <div className="mt-1 space-y-0.5">
                      {visibleOthers.map(e => (
                        <div key={e.id} className="truncate rounded px-1 py-0.5 text-[10px] border border-gray-300"
                          style={{ backgroundColor: otherEventColor(e).background, color: otherEventColor(e).text }}>
                          {e.title}
                        </div>
                      ))}
                      {visible.map(r => (
                        <div key={r.id} {...tagProps(r)}>
                          {r.status === 'unconfirmed' || r.status === 'pending' ? '● ' : ''}
                          {r.status === 'provisional' ? '【仮】' : ''}
                          {reservationTypeLabel(r.type, r.goma_purpose)} {r.name}
                        </div>
                      ))}
                      {overflow > 0 && <div className="text-[10px] text-gray-400 px-1">+{overflow}件</div>}
                    </div>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>

      {/* 選択した日の一覧・詳細 */}
      {selectedDate && (
        <div className="bg-white rounded-xl shadow overflow-hidden">
            <div className="p-4 border-b flex items-center justify-between">
              <h2 className="font-medium text-navy text-sm">{selectedDateLabel}　（予約{dayList.length}件）</h2>
              <div className="flex items-center gap-3">
                {canEdit && (
                  <button onClick={() => setEntryDate(selectedDate)} className="btn-primary text-xs px-3 py-1.5">＋ この日に追加</button>
                )}
                <button onClick={() => setSelectedDate(null)} aria-label="閉じる" className="text-gray-400 hover:text-gray-600 text-lg">✕</button>
              </div>
            </div>
            {dayOtherEvents.length > 0 && (
              <div className="px-4 py-3 border-b bg-gray-50">
                <p className="text-xs text-gray-500 mb-2">参拝・行事・その他の予定（体験・祈祷の予約ではないもの）</p>
                <ul className="space-y-2">
                  {dayOtherEvents.map(e => (
                    <li key={e.id} className="flex items-start gap-2 text-sm">
                      <span className="mt-1 inline-block w-3 h-3 rounded-sm shrink-0 border border-gray-300"
                        style={{ backgroundColor: otherEventColor(e).background }} />
                      <span className="text-xs text-gray-500 whitespace-nowrap pt-0.5">
                        {e.time ? `${e.time}〜${e.endTime ?? ''}` : '終日'}
                      </span>
                      <span className="min-w-0">
                        <span className="font-medium text-navy">{e.title}</span>
                        {e.label && <span className="text-xs text-gray-400 ml-2">{e.label}</span>}
                        {canEdit && !e.recurring && (
                          <button onClick={() => setOtherForm(e)} className="text-xs text-navy underline ml-2">変更・削除</button>
                        )}
                        {e.recurring && <span className="text-xs text-gray-400 ml-2">繰り返し（変更はGoogleカレンダーで）</span>}
                        {e.description && <span className="block text-xs text-gray-500 whitespace-pre-wrap break-words">{e.description}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="overflow-y-auto lg:max-h-[calc(100vh-18rem)]">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 sticky top-0 z-10">
                <tr>
                  <th className="text-left px-4 py-2.5 text-xs text-gray-500">時間</th>
                  <th className="text-left px-4 py-2.5 text-xs text-gray-500">種別</th>
                  <th className="text-left px-4 py-2.5 text-xs text-gray-500 whitespace-nowrap">予約方法</th>
                  <th className="text-left px-4 py-2.5 text-xs text-gray-500">区分</th>
                  <th className="text-left px-4 py-2.5 text-xs text-gray-500">お名前</th>
                  <th className="text-left px-4 py-2.5 text-xs text-gray-500">担当者</th>
                  <th className="text-left px-4 py-2.5 text-xs text-gray-500">状態</th>
                  <th className="text-left px-4 py-2.5 text-xs text-gray-500">確定メール</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {dayList.map(r => (
                  <tr key={r.id} onClick={() => openDetail(r)} className="hover:bg-blue-50 cursor-pointer">
                    <td className="px-4 py-2.5 whitespace-nowrap font-medium text-navy">{r.time_slot}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{reservationTypeLabel(r.type, r.goma_purpose)}</td>
                    <td className="px-4 py-2.5 text-xs text-gray-500 whitespace-nowrap">{r.booking_method ? bookingMethodLabel(r.booking_method) : '—'}</td>
                    <td className="px-4 py-2.5 text-xs text-gray-500 whitespace-nowrap">{categoryName(r.category_id)}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{r.name}</td>
                    <td className="px-4 py-2.5 text-xs text-gray-500">{adminName(r.assigned_admin_id)}</td>
                    <td className="px-4 py-2.5">
                      <span className={`badge ${STATUS_COLORS[r.status]}`}>{STATUS_LABELS[r.status]}</span>
                    </td>
                    <td className="px-4 py-2.5 text-xs whitespace-nowrap">
                      {r.confirmation_email_sent
                        ? <span className="text-green-700">✉️ 送信済み</span>
                        : <span className="text-gray-300">—</span>}
                    </td>
                  </tr>
                ))}
                {dayList.length === 0 && (
                  <tr><td colSpan={8} className="px-4 py-8 text-center text-gray-400 text-sm">この日の予約はありません</td></tr>
                )}
              </tbody>
            </table>
            </div>
        </div>
      )}

      {otherForm && (
        <OtherEventForm
          event={otherForm}
          onClose={() => setOtherForm(null)}
          onSaved={() => { setOtherForm(null); loadOtherEvents() }}
        />
      )}

      {detail && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 bg-black/50 overflow-y-auto"
          onClick={() => openDetail(null)}>
          <div className="bg-white rounded-xl shadow-xl p-5 w-full max-w-2xl my-8 sm:my-0 max-h-[85vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-medium text-navy">予約詳細</h2>
                <div className="flex items-center gap-3">
                  {canEdit && !isEditing && <button onClick={startEdit} className="text-navy text-xs hover:underline">編集</button>}
                  {canEdit && !isEditing && <button onClick={() => remove(detail.id)} className="text-red-500 text-xs hover:underline">削除</button>}
                  <button onClick={() => openDetail(null)} className="text-gray-400 hover:text-gray-600 text-lg">✕</button>
                </div>
              </div>
              <dl className="space-y-3 text-sm">
                <div className="grid grid-cols-[6rem_1fr] gap-2">
                  <dt className="text-gray-500 text-xs pt-0.5">種別</dt>
                  <dd className="break-all">{reservationTypeLabel(detail.type, detail.goma_purpose)}</dd>
                </div>

                {isEditing && editForm ? (
                  <>
                    {detail.type === 'prayer' && (
                      <div className="grid grid-cols-[6rem_1fr] gap-2 items-center">
                        <dt className="text-gray-500 text-xs">護摩の内容</dt>
                        <dd>
                          <select className="admin-input w-full"
                            value={editForm.goma_purpose}
                            onChange={e => setEditForm(f => f && { ...f, goma_purpose: e.target.value })}>
                            {GOMA_PURPOSE_OPTIONS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                          </select>
                        </dd>
                      </div>
                    )}
                    <div className="grid grid-cols-[6rem_1fr] gap-2 items-center">
                      <dt className="text-gray-500 text-xs">日付</dt>
                      <dd>
                        <input type="date" className="admin-input w-full"
                          value={editForm.date}
                          onChange={e => setEditForm(f => f && { ...f, date: e.target.value })} />
                      </dd>
                    </div>
                    <div className="grid grid-cols-[6rem_1fr] gap-2 items-center">
                      <dt className="text-gray-500 text-xs">時間</dt>
                      <dd>
                        <select className="admin-input w-full"
                          value={editForm.time_slot}
                          onChange={e => setEditForm(f => f && { ...f, time_slot: e.target.value })}>
                          {(() => {
                            const month = new Date(editForm.date + 'T00:00:00').getMonth() + 1
                            const opts = getTimeSlots(detail.type, month, detail.type === 'prayer' ? editForm.goma_purpose : null)
                            return (opts.includes(editForm.time_slot) ? opts : [editForm.time_slot, ...opts])
                              .map(s => <option key={s} value={s}>{s}</option>)
                          })()}
                        </select>
                      </dd>
                    </div>
                    <div className="grid grid-cols-[6rem_1fr] gap-2 items-center">
                      <dt className="text-gray-500 text-xs">お名前</dt>
                      <dd>
                        <input className="admin-input w-full"
                          value={editForm.name}
                          onChange={e => setEditForm(f => f && { ...f, name: e.target.value })} />
                      </dd>
                    </div>
                    <div className="grid grid-cols-[6rem_1fr] gap-2 items-center">
                      <dt className="text-gray-500 text-xs">フリガナ</dt>
                      <dd>
                        <input className="admin-input w-full"
                          value={editForm.name_kana}
                          onChange={e => setEditForm(f => f && { ...f, name_kana: e.target.value })} />
                      </dd>
                    </div>
                    <div className="grid grid-cols-[6rem_1fr] gap-2 items-center">
                      <dt className="text-gray-500 text-xs">電話番号</dt>
                      <dd>
                        <input type="tel" className="admin-input w-full"
                          value={editForm.phone}
                          onChange={e => setEditForm(f => f && { ...f, phone: e.target.value })} />
                      </dd>
                    </div>
                    <div className="grid grid-cols-[6rem_1fr] gap-2 items-center">
                      <dt className="text-gray-500 text-xs">メール</dt>
                      <dd>
                        <input type="email" className="admin-input w-full"
                          value={editForm.email}
                          onChange={e => setEditForm(f => f && { ...f, email: e.target.value })} />
                      </dd>
                    </div>
                    <div className="grid grid-cols-[6rem_1fr] gap-2 items-center">
                      <dt className="text-gray-500 text-xs">人数</dt>
                      <dd>
                        <input type="number" min={1} className="admin-input w-24"
                          value={editForm.party_size}
                          onChange={e => setEditForm(f => f && { ...f, party_size: Number(e.target.value) })} />
                        <span className="text-xs text-gray-500 ml-1">名</span>
                      </dd>
                    </div>
                    <div className="grid grid-cols-[6rem_1fr] gap-2">
                      <dt className="text-gray-500 text-xs pt-0.5">備考</dt>
                      <dd>
                        <textarea className="admin-input w-full" rows={2}
                          value={editForm.notes}
                          onChange={e => setEditForm(f => f && { ...f, notes: e.target.value })} />
                      </dd>
                    </div>
                    <div className="flex items-center gap-3 pt-1">
                      <button onClick={saveEdit} disabled={saving} className="btn-primary text-xs px-4 py-1.5 disabled:opacity-50">
                        {saving ? '保存中...' : '保存する'}
                      </button>
                      <button onClick={cancelEdit} disabled={saving} className="text-xs text-gray-400 underline disabled:opacity-50">
                        キャンセル
                      </button>
                    </div>
                  </>
                ) : (
                  [
                    ['日付', new Date(detail.date).toLocaleDateString('ja-JP')],
                    ['時間', detail.time_slot],
                    ['お名前', detail.name],
                    ['フリガナ', detail.name_kana],
                    ['電話番号', detail.phone],
                    ['メール', detail.email],
                    ['人数', `${detail.party_size}名`],
                    ['備考', detail.notes || '—'],
                  ].map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[6rem_1fr] gap-2">
                      <dt className="text-gray-500 text-xs pt-0.5">{k}</dt>
                      <dd className="break-all">{v}</dd>
                    </div>
                  ))
                )}

                <div className="grid grid-cols-[6rem_1fr] gap-2">
                  <dt className="text-gray-500 text-xs pt-0.5">更新日時</dt>
                  <dd className="break-all">{detail.updated_at ? new Date(detail.updated_at).toLocaleString('ja-JP') : '—'}</dd>
                </div>
              </dl>

              <div className="mt-5 border-t pt-4">
                <p className="text-xs text-gray-500 mb-2">予約方法</p>
                {canEdit ? (
                  <select className="admin-input" aria-label="予約方法" value={detail.booking_method ?? ''}
                    onChange={e => updateMethod(detail.id, e.target.value as BookingMethod | '')}>
                    <option value="">未設定</option>
                    {BOOKING_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                ) : (
                  <span className="text-sm">{bookingMethodLabel(detail.booking_method)}</span>
                )}
              </div>

              <div className="mt-5 border-t pt-4">
                <p className="text-xs text-gray-500 mb-2">区分</p>
                {canEdit ? (
                  <select className="admin-input" value={detail.category_id ?? ''}
                    onChange={e => updateCategory(detail.id, e.target.value)}>
                    <option value="">区分なし</option>
                    {selectableCategories(categories, detail.category_id).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                ) : (
                  <span className="text-sm">{categoryName(detail.category_id)}</span>
                )}
              </div>

              <div className="mt-5 border-t pt-4">
                <p className="text-xs text-gray-500 mb-2">担当者</p>
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-sm">{adminName(detail.assigned_admin_id)}</span>
                  {canEdit && profile && detail.assigned_admin_id !== profile.id && (
                    <button onClick={() => updateAssignee(detail.id, profile.id)} className="text-xs text-navy underline">
                      自分を担当にする
                    </button>
                  )}
                  {canEdit && detail.assigned_admin_id && (
                    <button onClick={() => updateAssignee(detail.id, '')} className="text-xs text-gray-400 underline">
                      担当を外す
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-5 border-t pt-4">
                <p className="text-xs text-gray-500 mb-2">ステータス変更</p>
                <div className="flex gap-2 flex-wrap">
                  {STATUS_OPTIONS.map(s => (
                    <button key={s} onClick={() => setPendingStatus(s)}
                      disabled={!canEdit || detail.status === s}
                      className={`text-xs px-3 py-1.5 rounded font-medium transition-colors disabled:opacity-40
                        ${STATUS_COLORS[s]} ${pendingStatus === s ? 'ring-2 ring-offset-1 ring-navy' : ''}`}>
                      {STATUS_LABELS[s]}
                    </button>
                  ))}
                </div>
                {pendingStatus && pendingStatus !== detail.status && (
                  <div className="mt-3 flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-gray-500">「{STATUS_LABELS[pendingStatus]}」に変更しますか？{pendingStatus === 'provisional' && '（枠は確保されなくなります）'}</span>
                    <button onClick={() => { updateStatus(detail.id, pendingStatus); setPendingStatus(null) }}
                      className="btn-primary text-xs px-3 py-1.5">確定する</button>
                    <button onClick={() => setPendingStatus(null)} className="text-xs text-gray-400 underline">キャンセル</button>
                  </div>
                )}
                {!canEdit && <p className="text-[11px] text-gray-400 mt-2">閲覧のみのアカウントです。変更は管理者にご依頼ください。</p>}
                {statusError && <p className="text-xs text-red-600 mt-2 font-medium">⚠ {statusError}</p>}
                {mailNotice && <p className="text-[11px] text-gray-500 mt-2">✉️ {mailNotice}</p>}
              </div>

              <div className="mt-5 border-t pt-4">
                <p className="text-xs text-gray-500 mb-2">確定メール</p>
                {detail.confirmation_email_sent
                  ? <p className="text-sm text-green-700">✉️ お客様に送信済みです</p>
                  : <p className="text-sm text-gray-400">未送信（「予約確定」にすると自動送信されます）</p>}
              </div>
          </div>
        </div>
      )}

      {/* 予約も、参拝・行事などの予定も、この1つの画面から追加する */}
      {entryDate !== null && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-6 bg-black/50 overflow-y-auto">
          <div role="dialog" aria-modal="true" aria-label="予約・予定を追加" className="bg-white rounded-xl shadow-xl p-5 w-full max-w-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-medium text-navy">予約・予定を追加</h2>
              <button onClick={() => setEntryDate(null)} aria-label="閉じる" className="text-gray-400 hover:text-gray-600 text-lg">✕</button>
            </div>
            <EntryForm initialDate={entryDate} onCreated={kind => { if (kind === 'event') loadOtherEvents(); else load() }} />
          </div>
        </div>
      )}
    </div>
  )
}
