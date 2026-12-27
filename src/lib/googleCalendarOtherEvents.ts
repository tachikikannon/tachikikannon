import 'server-only'
import { nowInJST, toDateStr } from '@/lib/reservationSlots'
import { htmlToText, parseCalendarEvent } from '@/lib/calendarEventParser'
import {
  LINK_PROPERTY, addDay, getAccessToken, getConfig, isReservationEventId, listEvents, loadLabelIds, reservationIdFor,
} from '@/lib/googleCalendar'
import type { OtherCalendarEvent } from '@/types'

// 「ご予約」カレンダーのうち、予約ではない予定（行事・会議・その他など）を読む。
// 管理画面の予約スケジュールに表示するだけで、予約としては登録しない。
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
    const willBeImported = startDate >= today && !e.recurringEventId && parseCalendarEvent({
      title, description: e.description ?? '', labelName: label, date: startDate, time, endTime,
    }).kind === 'reservation'
    if (willBeImported) return []

    // 終わりの日。Googleは終日の予定を「翌日まで」、深夜0時終わりを翌日の0:00で表すため、1日戻す
    let endDate = (e.end?.date ?? e.end?.dateTime ?? startDate).slice(0, 10)
    if (endDate > startDate && (e.end?.date || endTime === '00:00')) endDate = addDay(endDate, -1)
    return [{ id: e.id, title, description: htmlToText(e.description ?? ''), label, startDate, endDate, time, endTime }]
  })
}
