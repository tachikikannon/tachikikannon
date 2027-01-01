import 'server-only'
import { createHash, createSign } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase-admin'
import { RESERVATION_LABELS, reservationLabelName } from '@/lib/reservationLabels'
import { nowInJST, parseSlotMinutes, reservationTypeLabel, toDateStr } from '@/lib/reservationSlots'
import { bookingMethodLabel, partyLabel } from '@/lib/reservationOptions'
import type { ReservationType } from '@/types'

// 予約をGoogleカレンダー（立木観音の「ご予約」）へ反映する（ホームページ → カレンダー）。
// 反対向きは、新しい予定の取り込みが googleCalendarImport.ts、変更・削除の反映が googleCalendarChanges.ts。
// 件名に種別・人数・お名前、説明欄に連絡先・備考など予約の全情報を載せる（お寺の希望による）。
// お客様の個人情報が入るため、このカレンダーは一般公開しないこと。
//
// 必要な環境変数（未設定の間は何もしない。予約の動作には影響しない）
//   GOOGLE_CALENDAR_ID           「ご予約」カレンダーのID
//   GOOGLE_SERVICE_ACCOUNT_JSON  サービスアカウントの鍵ファイル（JSON）の中身全体

// 予定の読み書きと、イベントラベル（色分け）の一覧を読むための権限
const SCOPE = 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendars.readonly'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const TIME_ZONE = 'Asia/Tokyo'
// 予約枠が30分刻みのため、予定の長さも30分で表示する（実際の所要時間ではない）
const EVENT_MINUTES = 30
export const SYNC_COLUMNS = 'id,type,date,time_slot,name,name_kana,phone,email,party_size,notes,status,goma_purpose,booking_method,locale,created_at,updated_at,'
  + 'category:reservation_categories!category_id(name),assignee:admin_profiles!assigned_admin_id(name)'

export const STATUS_LABELS: Record<string, string> = {
  unconfirmed: '未確認', pending: '未確認', provisional: '仮予約', in_progress: '対応中',
  confirmed: '予約確定', completed: '完了', cancelled: 'キャンセル',
}

export type SyncRow = {
  id: string
  type: ReservationType
  date: string
  time_slot: string
  name: string
  name_kana: string | null
  phone: string | null
  email: string | null
  party_size: number
  notes: string | null
  status: string
  goma_purpose: string | null
  booking_method: string | null
  locale: string | null
  created_at: string
  updated_at: string
  category: { name: string } | null
  assignee: { name: string | null } | null
}

export type Config = { calendarId: string; clientEmail: string; privateKey: string }

export type CalendarSyncResult =
  | { ok: true; count: number; missingLabels?: string[] } // missingLabels: カレンダーに無く、色を付けられないラベル
  | { ok: false; reason: 'not_configured' | 'failed'; count: number; failed: number }

export function getConfig(): Config | null {
  const calendarId = process.env.GOOGLE_CALENDAR_ID?.trim()
  const json = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()
  if (!calendarId || !json) return null
  try {
    const key = JSON.parse(json) as { client_email?: string; private_key?: string }
    if (!key.client_email || !key.private_key) throw new Error('missing fields')
    return { calendarId, clientEmail: key.client_email, privateKey: key.private_key }
  } catch {
    // 鍵の中身がログに出ないよう、エラーの詳細は出力しない
    console.error('[googleCalendar] GOOGLE_SERVICE_ACCOUNT_JSON を読み取れません')
    return null
  }
}

export async function getAccessToken(config: Config): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const encode = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url')
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
    iss: config.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600,
  })}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(config.privateKey, 'base64url')
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`token ${res.status}: ${await res.text()}`)
  return ((await res.json()) as { access_token: string }).access_token
}

// 予約番号から予定のIDを決める。同じ予約は必ず同じ予定になり、二重に登録されない。
// （予定IDに使える文字は 0-9 と a-v のみのため、ハイフンを除く）
export function eventIdFor(reservationId: string): string {
  return `r${reservationId.replace(/-/g, '').toLowerCase()}`
}

export function addDay(date: string, days = 1): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return toDateStr(d)
}

// 予定の説明欄。空の項目は行ごと省く。
function buildDescription(r: SyncRow): string {
  const receivedAt = new Date(r.created_at).toLocaleString('ja-JP', {
    timeZone: TIME_ZONE, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit',
  })
  const rows: [string, string | null | undefined][] = [
    ['状態', STATUS_LABELS[r.status] ?? r.status],
    ['お名前', r.name],
    ['フリガナ', r.name_kana],
    ['電話番号', r.phone],
    ['メール', r.email],
    ['内容', reservationTypeLabel(r.type, r.goma_purpose)],
    ['日時', `${r.date} ${r.time_slot}`],
    ['人数', partyLabel(r.party_size)],
    ['備考', r.notes],
    ['予約方法', r.booking_method && bookingMethodLabel(r.booking_method)],
    ['区分', r.category?.name],
    ['担当者', r.assignee?.name],
    ['言語', r.locale === 'en' ? '英語フォームからの予約' : null],
    ['受付日時', receivedAt],
  ]
  const details = rows
    .filter(([, value]) => value?.trim())
    .map(([label, value]) => `${label}：${value!.trim()}`)
    .join('\n')
    // 説明欄はHTMLとして解釈されるため、お客様の入力がタグとして働かないよう全角にする
    .replace(/</g, '＜').replace(/>/g, '＞')
  const url = `${process.env.SITE_URL ?? ''}/admin/reservations?id=${r.id}`
  return `${details}\n\n日時・人数・お名前・内容の変更と、削除（キャンセル扱い）は、このカレンダーからもできます。件名の頭に【仮】を付けると仮予約（枠は確保しません）、外すと予約確定になります。ほかの項目は管理画面で直してください。\n<a href="${url}">この予約を管理画面で開く</a>`
}

export type LabelIds = Map<string, string>

// カレンダーに登録されているイベントラベルの「名前 → ID」を読む。
// 読めなくても予定の登録は続ける（色が付かないだけにとどめる）。
export async function loadLabelIds(config: Config, token: string): Promise<LabelIds> {
  try {
    const res = await callApi(config, token, 'GET', '?fields=labelProperties')
    if (!res.ok) throw new Error(`labels ${res.status}: ${await res.text()}`)
    const data = await res.json() as { labelProperties?: { eventLabels?: { id: string; name?: string }[] } }
    const labels = data.labelProperties?.eventLabels ?? []
    return new Map(labels.flatMap(l => l.name?.trim() ? [[l.name.trim(), l.id] as const] : []))
  } catch (err) {
    console.error('[googleCalendar] ラベルを読み取れないため、色分けせずに反映します:', err)
    return new Map()
  }
}

// ホームページが最後に書き込んだ件名と日時を、予定に見えない形で控えておく。
// 今の件名・日時と違っていれば、だれかがカレンダーの画面で変更したとわかる。
export const WRITTEN_PROPERTY = 'written'
// 読み取れない変更を、同じ内容で何度も知らせないための控え
export const REPORTED_PROPERTY = 'reported'
export type EventPoint = { summary: string; start: string } // start: YYYY-MM-DD または YYYY-MM-DDTHH:MM（日本時間）
export function eventPoint(e: Pick<CalendarEvent, 'summary' | 'start'>): EventPoint {
  return { summary: (e.summary ?? '').replace(/\s+/g, ' ').trim(), start: (e.start?.dateTime ?? e.start?.date ?? '').slice(0, 16) }
}
// Googleの上限（1項目1024文字）に収める
export const writtenMark = (p: EventPoint) => `${p.start}|${p.summary}`.slice(0, 1000)
export function readWrittenMark(e: CalendarEvent): EventPoint | null {
  const mark = e.extendedProperties?.private?.[WRITTEN_PROPERTY]
  const at = mark?.indexOf('|') ?? -1
  return mark && at > 0 ? { start: mark.slice(0, at), summary: mark.slice(at + 1) } : null
}

export function buildEvent(r: SyncRow) {
  const isFixed = r.status === 'confirmed' || r.status === 'completed'
  const label = `${reservationTypeLabel(r.type, r.goma_purpose)} ${partyLabel(r.party_size)} ${r.name}`.trim()
  // 【仮】は枠を確保しない仮予約だけに付ける。カレンダーで付け外しすると、予約の状態も変わる
  const prefix = isFixed ? '' : r.status === 'provisional' ? '【仮】' : '【未確認】'
  const minutes = parseSlotMinutes(r.time_slot)
  const clock = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00`

  // 「午前」「午後」の枠は時刻が決まっていないため、終日の予定にして件名に枠を書く。
  // 時刻指定⇔終日の変更に対応するため、使わないほうの項目は明示的に null にする。
  const time = minutes === null
    ? {
        start: { date: r.date, dateTime: null, timeZone: null },
        end: { date: addDay(r.date), dateTime: null, timeZone: null },
      }
    : {
        start: { date: null, dateTime: `${r.date}T${clock(minutes)}`, timeZone: TIME_ZONE },
        end: { date: null, dateTime: `${r.date}T${clock(minutes + EVENT_MINUTES)}`, timeZone: TIME_ZONE },
      }

  const summary = minutes === null ? `${prefix}${r.time_slot} ${label}` : `${prefix}${label}`
  return {
    ...time,
    status: 'confirmed', // 予定そのものの状態。一度消した予定を復活させるためにも必要
    summary,
    description: buildDescription(r),
    extendedProperties: { private: {
      [WRITTEN_PROPERTY]: writtenMark(eventPoint({ summary, start: { date: time.start.date ?? undefined, dateTime: time.start.dateTime ?? undefined } })),
      [REPORTED_PROPERTY]: '',
    } as Record<string, string> },
  }
}

const MAX_ATTEMPTS = 5

// 短時間に続けて送ると、Googleは回数制限として 429 または 403(rateLimitExceeded) を返す。
// 権限不足の 403 は何度送っても直らないため、理由を見て区別する。
async function isRetryable(res: Response): Promise<boolean> {
  if (res.status === 429 || res.status >= 500) return true
  return res.status === 403 && /rateLimitExceeded/i.test(await res.clone().text())
}

// 回数制限・一時的な障害のときは、1・2・4・8秒と間隔を空けて送り直す
export async function callApi(config: Config, token: string, method: string, path: string, body?: object) {
  for (let attempt = 1; ; attempt++) {
    const res = await sendRequest(config, token, method, path, body)
    if (attempt >= MAX_ATTEMPTS || !(await isRetryable(res))) return res
    await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** (attempt - 1) + Math.random() * 500))
  }
}

async function sendRequest(config: Config, token: string, method: string, path: string, body?: object) {
  return fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(config.calendarId)}${path}`,
    {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    }
  )
}

// カレンダーから取り込んだ予約は、職員が入れた元の予定をそのまま使う。
// その予定には、この名前の印（予約番号）が付いている。
export const LINK_PROPERTY = 'reservationId'
// 管理画面の「参拝・行事・その他」から入れた予定の印。件名やラベルが予約のようでも、予約として取り込まない。
// 値は予定のID。カレンダー上で複製した予定は別のIDになるため、印は引き継がれない
const NOT_RESERVATION_PROPERTY = 'notReservation'
export const notReservationMark = (eventId: string) => ({ private: { [NOT_RESERVATION_PROPERTY]: eventId } })
export const isMarkedNotReservation = (e: CalendarEvent) =>
  e.extendedProperties?.private?.[NOT_RESERVATION_PROPERTY] === e.id

export type CalendarEvent = {
  id: string
  status?: string
  summary?: string
  description?: string
  updated?: string
  eventType?: string
  eventLabelId?: string
  recurrence?: string[]
  recurringEventId?: string
  start?: { date?: string; dateTime?: string }
  end?: { date?: string; dateTime?: string }
  extendedProperties?: { private?: Record<string, string> }
}

// ホームページ側から作った予定かどうか（eventIdFor の形）
export function isReservationEventId(eventId: string): boolean {
  return /^r[0-9a-f]{32}$/.test(eventId)
}

// 取り込む予定のIDから、予約番号（UUID）を決める。同じ予定からは必ず同じ番号になる
export function reservationIdFor(eventId: string): string {
  const h = createHash('sha256').update(`calendar-event:${eventId}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}

// from 以降（to を指定したらその日まで）の予定を読む。時刻は日本時間で返る。
// updatedMin を指定すると、その時刻より後に変更・削除された予定を読む（削除された予定は status が cancelled）。
export async function listEvents(
  config: Config, token: string,
  { from, to, updatedMin, expandRecurring = false }: { from?: string; to?: string; updatedMin?: string; expandRecurring?: boolean },
): Promise<CalendarEvent[]> {
  const events: CalendarEvent[] = []
  let pageToken = ''
  do {
    const query = new URLSearchParams({
      timeZone: TIME_ZONE, maxResults: '2500',
      ...(from ? { timeMin: `${from}T00:00:00+09:00` } : {}),
      ...(updatedMin ? { updatedMin, showDeleted: 'true' } : {}),
      ...(to ? { timeMax: `${addDay(to)}T00:00:00+09:00` } : {}),
      ...(expandRecurring ? { singleEvents: 'true', orderBy: 'startTime' } : {}),
      ...(pageToken ? { pageToken } : {}),
    })
    const res = await callApi(config, token, 'GET', `/events?${query}`)
    if (!res.ok) throw new Error(`list ${res.status}: ${await res.text()}`)
    const data = await res.json() as { items?: CalendarEvent[]; nextPageToken?: string }
    events.push(...(data.items ?? []))
    pageToken = data.nextPageToken ?? ''
  } while (pageToken)
  return events
}

export async function findLinkedEvent(config: Config, token: string, reservationId: string): Promise<CalendarEvent | null> {
  const query = new URLSearchParams({
    privateExtendedProperty: `${LINK_PROPERTY}=${reservationId}`, timeZone: TIME_ZONE,
  })
  const res = await callApi(config, token, 'GET', `/events?${query}`)
  if (!res.ok) throw new Error(`find ${res.status}: ${await res.text()}`)
  const { items } = await res.json() as { items?: CalendarEvent[] }
  // 予定をコピーすると印も写ることがあるため、番号が予定のIDと合うものだけを使う
  return items?.find(e => reservationIdFor(e.id) === reservationId) ?? null
}

export async function removeEvent(config: Config, token: string, reservationId: string) {
  let res = await callApi(config, token, 'DELETE', `/events/${eventIdFor(reservationId)}`)
  if (res.status === 404) {
    const linked = await findLinkedEvent(config, token, reservationId)
    if (linked) res = await callApi(config, token, 'DELETE', `/events/${linked.id}`)
  }
  // 404・410 は「もともと無い・削除済み」なので成功扱い
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`delete ${res.status}: ${await res.text()}`)
  }
}

// 取り込んだ予定には印を付け、職員が決めた予定の長さ（10:00〜11:00など）を保つ
function buildLinkedEvent(event: ReturnType<typeof buildEvent>, linked: CalendarEvent, reservationId: string) {
  const extendedProperties = { private: { ...event.extendedProperties.private, [LINK_PROPERTY]: reservationId } }
  const length = Date.parse(linked.end?.dateTime ?? '') - Date.parse(linked.start?.dateTime ?? '')
  if (!event.start.dateTime || !(length > 0)) return { ...event, extendedProperties }
  const end = new Date(Date.parse(`${event.start.dateTime}+09:00`) + length)
  return { ...event, extendedProperties, end: { date: null, dateTime: end.toISOString(), timeZone: TIME_ZONE } }
}

// linkTo: カレンダーから取り込んだときの、元の予定
export async function applyRow(config: Config, token: string, labelIds: LabelIds, row: SyncRow, linkTo?: CalendarEvent) {
  if (row.status === 'cancelled') return removeEvent(config, token, row.id)
  const id = eventIdFor(row.id)
  const labelName = reservationLabelName(row, row.category?.name)
  const eventLabelId = labelIds.get(labelName)
  if (!eventLabelId && labelIds.size > 0) console.error('[googleCalendar] ラベルが見つかりません:', labelName)
  const event = eventLabelId ? { ...buildEvent(row), eventLabelId } : buildEvent(row)
  // ラベルを指定するときだけ付ける（付けて指定しないと、既存のラベルが外れるため）
  const query = eventLabelId ? '?eventLabelVersion=1' : ''
  const patchLinked = (linked: CalendarEvent) =>
    callApi(config, token, 'PATCH', `/events/${linked.id}${query}`, buildLinkedEvent(event, linked, row.id))

  let res = linkTo
    ? await patchLinked(linkTo)
    : await callApi(config, token, 'PATCH', `/events/${id}${query}`, event)
  const linked = !linkTo && res.status === 404 ? await findLinkedEvent(config, token, row.id) : null
  if (linked) {
    res = await patchLinked(linked)
  } else if (!linkTo && res.status === 404) {
    res = await callApi(config, token, 'POST', `/events${query}`, { ...event, id })
    // ほぼ同時に別の処理が登録した場合
    if (res.status === 409) res = await callApi(config, token, 'PATCH', `/events/${id}${query}`, event)
  }
  if (!res.ok) throw new Error(`upsert ${res.status}: ${await res.text()}`)
}

// 予約1件の最新の状態をカレンダーに合わせる。予約が無い（削除済み）・キャンセルなら予定を消す。
// 例外は投げない（予約の登録・変更を失敗扱いにしないため。失敗はVercelのログに残る）。
export async function syncReservationToCalendar(reservationId: string): Promise<CalendarSyncResult> {
  const config = getConfig()
  if (!config) return { ok: false, reason: 'not_configured', count: 0, failed: 0 }
  try {
    const { data, error } = await createAdminClient()
      .from('reservations').select(SYNC_COLUMNS).eq('id', reservationId).maybeSingle()
    if (error) throw new Error(error.message)
    const token = await getAccessToken(config)
    if (data) await applyRow(config, token, await loadLabelIds(config, token), data as unknown as SyncRow)
    else await removeEvent(config, token, reservationId)
    return { ok: true, count: 1 }
  } catch (err) {
    console.error('[googleCalendar] sync failed:', reservationId, err)
    return { ok: false, reason: 'failed', count: 0, failed: 1 }
  }
}

// 今日以降の予約をまとめて反映する（初回の取り込み、反映漏れの修復用）。
// exclude: 確認待ちのため、カレンダーの予定に触らない予約
export async function syncUpcomingReservationsToCalendar(exclude: Set<string> = new Set()): Promise<CalendarSyncResult> {
  const config = getConfig()
  if (!config) return { ok: false, reason: 'not_configured', count: 0, failed: 0 }
  let count = 0
  let failed = 0
  let missingLabels: string[] = []
  try {
    const { data, error } = await createAdminClient()
      .from('reservations').select(SYNC_COLUMNS).gte('date', toDateStr(nowInJST())).order('date')
    if (error) throw new Error(error.message)
    const rows = ((data ?? []) as unknown as SyncRow[]).filter(r => !exclude.has(r.id))
    const token = await getAccessToken(config)
    const labelIds = await loadLabelIds(config, token)
    missingLabels = Object.keys(RESERVATION_LABELS).filter(name => !labelIds.has(name))
    // Google側の回数制限にかからないよう、少しずつ送る
    for (let i = 0; i < rows.length; i += 2) {
      const chunk = rows.slice(i, i + 2)
      const results = await Promise.allSettled(chunk.map(r => applyRow(config, token, labelIds, r)))
      results.forEach((result, j) => {
        if (result.status === 'fulfilled') { count++; return }
        failed++
        console.error('[googleCalendar] sync failed:', chunk[j].id, result.reason)
      })
    }
  } catch (err) {
    console.error('[googleCalendar] bulk sync failed:', err)
    return { ok: false, reason: 'failed', count, failed }
  }
  return failed === 0 ? { ok: true, count, missingLabels } : { ok: false, reason: 'failed', count, failed }
}
