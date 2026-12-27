import 'server-only'
import { nowInJST, toDateStr } from '@/lib/reservationSlots'
import { htmlToText, parseCalendarEvent } from '@/lib/calendarEventParser'
import type { OtherEventInput } from '@/lib/otherEventInput'
import {
  LINK_PROPERTY, TIME_ZONE, addDay, callApi, getAccessToken, getConfig, isMarkedNotReservation,
  isReservationEventId, listEvents, loadLabelIds, notReservationMark, reservationIdFor, type CalendarEvent, type Config,
} from '@/lib/googleCalendar'
import type { OtherCalendarEvent } from '@/types'

// 「ご予約」カレンダーのうち、予約ではない予定（参拝のみ・行事・会議・その他など）を読む。
// 管理画面の予約スケジュールに表示し、追加・変更・削除もできる。予約としては登録しない。
// from・to は YYYY-MM-DD（両端を含む）。連携が未設定なら空を返す。
export async function listOtherEvents(from: string, to: string): Promise<OtherCalendarEvent[]> {
  const config = getConfig()
  if (!config) return []
  const token = await getAccessToken(config)
  const [events, labelIds] = await Promise.all([
    listEvents(config, token, { from, to, expandRecurring: true }),
    loadLabelIds(config, token),
  ])
  const labelNames = new Map([...labelIds].map(([name, id]) => [id, name]))
  const today = toDateStr(nowInJST())

  return events.flatMap(e => {
    if (e.status === 'cancelled' || isReservationEventId(e.id)) return []
    if (e.extendedProperties?.private?.[LINK_PROPERTY] === reservationIdFor(e.id)) return []
    const startDate = (e.start?.date ?? e.start?.dateTime ?? '').slice(0, 10)
    if (!startDate) return []
    const time = e.start?.dateTime?.slice(11, 16) ?? null
    const endTime = e.end?.dateTime?.slice(11, 16) ?? null
    const label = labelNames.get(e.eventLabelId ?? '') ?? null
    const title = e.summary?.trim() || '（タイトルなし）'
    // これから予約として取り込まれる予定は、予約のほうに出るため省く
    const willBeImported = startDate >= today && !isMarkedNotReservation(e) && !e.recurringEventId && parseCalendarEvent({
      title, description: e.description ?? '', labelName: label, date: startDate, time, endTime,
    }).kind === 'reservation'
    if (willBeImported) return []

    // 終わりの日。Googleは終日の予定を「翌日まで」、深夜0時終わりを翌日の0:00で表すため、1日戻す
    let endDate = (e.end?.date ?? e.end?.dateTime ?? startDate).slice(0, 10)
    if (endDate > startDate && (e.end?.date || endTime === '00:00')) endDate = addDay(endDate, -1)
    return [{ id: e.id, title, description: htmlToText(e.description ?? ''), label, startDate, endDate, time, endTime, recurring: !!e.recurringEventId }]
  })
}

export type OtherEventResult = { ok: true } | { ok: false; message: string }

const NOT_CONFIGURED = { ok: false, message: 'Googleカレンダー連携の初期設定がまだ済んでいません' } as const

function escapeText(text: string): string {
  // 説明欄はHTMLとして解釈されるため、入力がタグとして働かないよう全角にする
  return text.replace(/</g, '＜').replace(/>/g, '＞')
}

function buildOtherEvent(e: OtherEventInput) {
  // 時刻指定⇔終日の変更に対応するため、使わないほうの項目は明示的に null にする
  const point = (date: string, time: string | null) => time === null
    ? { date, dateTime: null, timeZone: null }
    : { date: null, dateTime: `${date}T${time}:00`, timeZone: TIME_ZONE }
  return {
    summary: e.title,
    start: point(e.startDate, e.time),
    // 終日の予定の終わりは、Googleでは「翌日」で表す
    end: point(e.time === null ? addDay(e.endDate) : e.endDate, e.endTime),
  }
}

async function findLabelId(config: Config, token: string, label: string) {
  const id = (await loadLabelIds(config, token)).get(label)
  // ラベルが無いまま登録すると、予約と取り違えて取り込まれるおそれがあるため、保存しない
  return id ?? null
}
const labelMissing = (label: string) =>
  ({ ok: false, message: `Googleカレンダー「ご予約」に「${label}」のラベルが見つからないため、保存できませんでした` } as const)

export async function createOtherEvent(key: string, input: OtherEventInput): Promise<OtherEventResult> {
  const config = getConfig()
  if (!config) return NOT_CONFIGURED
  const token = await getAccessToken(config)
  const eventLabelId = await findLabelId(config, token, input.label)
  if (!eventLabelId) return labelMissing(input.label)
  const id = `e${key.replace(/-/g, '').toLowerCase()}`
  const res = await callApi(config, token, 'POST', '/events?eventLabelVersion=1', {
    ...buildOtherEvent(input), description: escapeText(input.description), eventLabelId,
    id, extendedProperties: notReservationMark(id),
  })
  // 409: 同じ入力がすでに登録されている（通信のやり直し）
  if (!res.ok && res.status !== 409) throw new Error(`create ${res.status}: ${await res.text()}`)
  return { ok: true }
}

// 予約の予定や繰り返しの予定を、ここから変更・削除してしまわないように確かめる
async function getEditableEvent(config: Config, token: string, id: string): Promise<CalendarEvent | OtherEventResult> {
  const isReservation = { ok: false, message: 'これは予約の予定です。予約の画面から変更してください' } as const
  if (isReservationEventId(id)) return isReservation
  const res = await callApi(config, token, 'GET', `/events/${id}?timeZone=${TIME_ZONE}`)
  if (res.status === 404 || res.status === 410) return { ok: false, message: 'この予定は、すでに削除されています' }
  if (!res.ok) throw new Error(`get ${res.status}: ${await res.text()}`)
  const event = await res.json() as CalendarEvent
  if (event.status === 'cancelled') return { ok: false, message: 'この予定は、すでに削除されています' }
  if (event.extendedProperties?.private?.[LINK_PROPERTY] === reservationIdFor(event.id)) return isReservation
  if (event.recurrence || event.recurringEventId) {
    return { ok: false, message: '繰り返しの予定は、Googleカレンダーで変更してください' }
  }
  return event
}

export async function updateOtherEvent(id: string, input: OtherEventInput): Promise<OtherEventResult> {
  const config = getConfig()
  if (!config) return NOT_CONFIGURED
  const token = await getAccessToken(config)
  const [current, eventLabelId] = await Promise.all([
    getEditableEvent(config, token, id), findLabelId(config, token, input.label),
  ])
  if ('ok' in current) return current
  if (!eventLabelId) return labelMissing(input.label)
  const res = await callApi(config, token, 'PATCH', `/events/${id}?eventLabelVersion=1`, {
    ...buildOtherEvent(input), eventLabelId, extendedProperties: notReservationMark(id),
    // メモを変えていないときは触らない（カレンダー側で付けた太字やリンクを残すため）
    ...(htmlToText(current.description ?? '') === input.description ? {} : { description: escapeText(input.description) }),
  })
  if (!res.ok) throw new Error(`update ${res.status}: ${await res.text()}`)
  return { ok: true }
}

export async function deleteOtherEvent(id: string): Promise<OtherEventResult> {
  const config = getConfig()
  if (!config) return NOT_CONFIGURED
  const token = await getAccessToken(config)
  const current = await getEditableEvent(config, token, id)
  if ('ok' in current) return current
  const res = await callApi(config, token, 'DELETE', `/events/${id}`)
  if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`delete ${res.status}: ${await res.text()}`)
  return { ok: true }
}
