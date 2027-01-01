'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { requestCalendarSync } from '@/lib/requestCalendarSync'
import DaySlotPicker from '@/components/admin/DaySlotPicker'
import { FREE_STATUSES, getTimeSlots, holdsSlot, reservationTypeLabel } from '@/lib/reservationSlots'
import { BOOKING_METHODS, RESERVATION_STATUS_LABELS } from '@/lib/reservationOptions'
import type { BookingMethod, ReservationCategory, ReservationStatus, ReservationType } from '@/types'

const STATUS_OPTIONS: ReservationStatus[] = ['confirmed', 'provisional', 'unconfirmed', 'in_progress', 'completed', 'cancelled']
const EMPTY_CUSTOMER = { name: '', phone: '', email: '', notes: '', party_size: '1' }

interface Props {
  type: ReservationType
  gomaPurpose: string | null
  date: string
  canEdit: boolean
  /** 予約の登録に成功した直後に、画面に出す予約の説明を渡して呼ばれる */
  onCreated: (description: string) => void
}

// 祈願・体験の予約の入力欄。種類と日付は EntryForm で選ぶ。
export default function NewReservationForm({ type, gomaPurpose, date, canEdit, onCreated }: Props) {
  const supabase = createClient()
  const [categories, setCategories] = useState<ReservationCategory[]>([])
  const [categoryId, setCategoryId] = useState('')
  const [method, setMethod] = useState<BookingMethod | ''>('') // 空は未設定（選ばなくてもよい）
  const [status, setStatus] = useState<ReservationStatus>('confirmed')
  const [customer, setCustomer] = useState(EMPTY_CUSTOMER)
  const [picked, setPicked] = useState<{ type: ReservationType; date: string; slot: string } | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [ritsWarning, setRitsWarning] = useState<string | null>(null)

  // 種類や日付を変えたら、前に選んだ時間は使わない
  const time = picked && date && picked.type === type && picked.date === date
    && getTimeSlots(type, Number(date.split('-')[1]), gomaPurpose).includes(picked.slot) ? picked.slot : ''

  useEffect(() => {
    supabase.from('reservation_categories').select('*').order('sort_order').then(({ data }) => {
      const list = (data ?? []) as ReservationCategory[]
      setCategories(list)
      setCategoryId((list.find(c => c.is_default) ?? list[0])?.id ?? '')
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // リッツの予約を入力しようとしている時、その同時刻にリッツ以外の数珠づくり・
  // 護摩祈願が両方とも既に入っている場合は、リッツ用の枠が確保できないため
  // 入力時に忠告文を出す（送信自体は止めない）。
  useEffect(() => {
    const ritsCategoryId = categories.find(c => c.name.includes('リッツ'))?.id
    let stale = false
    async function check() {
      if (!ritsCategoryId || categoryId !== ritsCategoryId || !time || !holdsSlot(status)) { setRitsWarning(null); return }
      const { data } = await supabase.from('reservations').select('type,category_id')
        .eq('date', date).eq('time_slot', time)
        .in('type', ['jyuzu', 'prayer'])
        .not('status', 'in', `(${FREE_STATUSES.join(',')})`)
      if (stale) return
      const others = (data ?? []).filter(r => r.category_id !== ritsCategoryId)
      setRitsWarning(others.some(r => r.type === 'jyuzu') && others.some(r => r.type === 'prayer')
        ? 'リッツ予約不可（この時間帯はリッツ以外の数珠づくり・護摩祈願が両方とも入っているため、リッツの枠を確保できません）'
        : null)
    }
    check()
    return () => { stale = true }
  }, [categoryId, date, time, status, categories]) // eslint-disable-line react-hooks/exhaustive-deps

  function edit(patch: Partial<typeof EMPTY_CUSTOMER>) {
    setCustomer(c => ({ ...c, ...patch }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!date) { setError('日付を選んでください。'); return }
    if (!time) { setError('時間を選んでください。'); return }
    const partySize = Number(customer.party_size) // 空欄は 0（人数不明）
    if (!Number.isInteger(partySize) || partySize < 0) { setError('人数は数字で入力してください。'); return }
    setSaving(true)
    setError(null)
    const id = crypto.randomUUID()
    const name = customer.name.trim()
    const { error: insertError } = await supabase.from('reservations').insert({
      id, type, date, time_slot: time, status,
      name, name_kana: '', phone: customer.phone.trim(), email: customer.email.trim(),
      party_size: partySize, notes: customer.notes,
      category_id: categoryId || null,
      booking_method: method || null,
      goma_purpose: gomaPurpose,
    })
    setSaving(false)
    if (insertError) { setError('登録に失敗しました：' + insertError.message); return }
    requestCalendarSync(id)
    // 管理画面からの手入力（電話予約等）は確定メールを送らない
    // （お客様がWeb予約後に職員がステータスを確定に変える場合のみ送信＝updateStatus側の処理）

    // 予約方法・区分・状態は続けやすいよう残し、時間とお客様の情報だけ空に戻す
    setCustomer(EMPTY_CUSTOMER)
    setPicked(null)
    setRefreshKey(n => n + 1)
    onCreated(`${date} ${time} ${reservationTypeLabel(type, gomaPurpose)}${name ? `「${name}」様` : ''}の予約`)
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <p className="admin-label">時間</p>
        <DaySlotPicker reservationType={type} gomaPurpose={gomaPurpose} date={date} selectedTime={time}
          onSelect={slot => setPicked(slot ? { type, date, slot } : null)}
          tentative={status === 'provisional'} refreshKey={refreshKey} canEdit={canEdit} />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-4">
        <div>
          <label className="admin-label" htmlFor="res-method">予約方法</label>
          <select id="res-method" className="admin-input" value={method} onChange={e => setMethod(e.target.value as BookingMethod | '')}>
            <option value="">未設定</option>
            {BOOKING_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </div>
        <div>
          <label className="admin-label" htmlFor="res-category">区分</label>
          <select id="res-category" className="admin-input" value={categoryId}
            onChange={e => {
              setCategoryId(e.target.value)
              // リッツの予約は個々のお客様名がわからないことが多いため、お名前が
              // 未入力ならリッツと自動入力する（既に入力済みの名前は上書きしない）
              const isRits = categories.find(c => c.id === e.target.value)?.name.includes('リッツ')
              if (isRits && !customer.name) edit({ name: 'リッツ' })
              if (!isRits && customer.name === 'リッツ') edit({ name: '' })
            }}>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label className="admin-label" htmlFor="res-status">状態</label>
          <select id="res-status" className="admin-input" value={status}
            onChange={e => {
              const next = e.target.value as ReservationStatus
              // 埋まっている枠を選べるのは仮予約だけなので、ほかの状態に変えたら時間を選び直してもらう
              if (!holdsSlot(status) && holdsSlot(next)) setPicked(null)
              setStatus(next)
            }}>
            {STATUS_OPTIONS.map(s => <option key={s} value={s}>{RESERVATION_STATUS_LABELS[s]}</option>)}
          </select>
        </div>
      </div>
      {status === 'provisional' && (
        <p className="text-xs text-gray-500">仮予約は、枠を確保せず、予定として表示するだけです。決まったら「予約確定」に変えてください。</p>
      )}

      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <div>
          <label className="admin-label" htmlFor="res-name">お名前</label>
          <input id="res-name" className="admin-input" value={customer.name} onChange={e => edit({ name: e.target.value })} />
        </div>
        <div>
          <label className="admin-label" htmlFor="res-party">人数</label>
          <input id="res-party" type="number" min={1} inputMode="numeric" className="admin-input" placeholder="不明"
            value={customer.party_size} onFocus={e => e.target.select()} onChange={e => edit({ party_size: e.target.value })} />
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-x-3 gap-y-4">
        <div>
          <label className="admin-label" htmlFor="res-phone">電話番号（なくても可）</label>
          <input id="res-phone" type="tel" className="admin-input" value={customer.phone} onChange={e => edit({ phone: e.target.value })} />
        </div>
        <div>
          <label className="admin-label" htmlFor="res-email">メール（なくても可）</label>
          <input id="res-email" type="email" className="admin-input" value={customer.email} onChange={e => edit({ email: e.target.value })} />
        </div>
      </div>
      <div>
        <label className="admin-label" htmlFor="res-notes">備考（なくても可）</label>
        <textarea id="res-notes" rows={2} className="admin-input" value={customer.notes} onChange={e => edit({ notes: e.target.value })} />
      </div>

      {ritsWarning && (
        <p className="text-amber-700 bg-amber-50 border border-amber-200 rounded-lg text-sm p-3">⚠️ {ritsWarning}</p>
      )}
      {error && <p role="alert" className="text-red-600 text-sm">{error}</p>}

      <button type="submit" disabled={saving || !canEdit} className="btn-primary w-full text-center disabled:opacity-50">
        {saving ? '登録中...' : 'この内容で予約を追加'}
      </button>
    </form>
  )
}
