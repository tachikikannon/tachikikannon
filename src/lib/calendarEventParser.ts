import { readBlockTitle } from '@/lib/calendarBlockParser'
import type { GomaPurpose, ReservationStatus, ReservationType } from '@/types'

// Googleカレンダーに手で入れた予定（例：「山田様護摩　5名」）を、予約の項目に読み替える。
// 読み違えて余計な予約を作らないよう、はっきり予約とわかるものだけを対象にする。

export type CalendarEventInput = {
  title: string
  description: string
  labelName: string | null // 予定に付いているイベントラベルの名前（一般祈祷・リッツなど）
  date: string // YYYY-MM-DD（日本時間）
  time: string | null // HH:MM（日本時間）。終日の予定は null
  endTime: string | null
}

export type ParsedReservation = {
  type: ReservationType
  goma_purpose: GomaPurpose | null
  date: string
  time_slot: string
  name: string
  email: string
  phone: string
  party_size: number // 0 は人数不明
  notes: string
  status: ReservationStatus
  categoryKeyword: string // 予約区分の名前に含まれる言葉（名前が少し変わっても見つかるように）
}

// ignore: 予約ではない（会議・行事など）。suspect があるときは、予約の書き間違いかもしれない
// unreadable: 予約らしいが、読み取れない項目がある
// followUp: 1つの予定から続けて入れる、2件目の予約（リッツの護摩＋念珠）
export type ParseResult =
  | { kind: 'reservation'; value: ParsedReservation; followUp?: ParsedReservation }
  | { kind: 'ignore'; suspect?: string }
  | { kind: 'unreadable'; reason: string }

const NOT_RESERVATION_LABELS = ['会議', '行事関係', 'その他']
const RESERVATION_LABELS = [
  '一般祈祷', '一般念珠', '写経写仏体験', '坐禅', 'リッツ', 'サンクチュアリコート', '団体予約', '業者アクティビティー',
]

const TYPE_PATTERNS: [ReservationType, RegExp][] = [
  ['shakyou', /写経/],
  ['shabutu', /写仏/],
  ['zazen', /[坐座]禅/],
  ['jyuzu', /[数念]珠/],
  ['prayer', /護摩|祈[願祷禱]|安産|七五三/],
]
// お名前だけを残すために件名から取り除く語。長いものを先に書く
const TITLE_WORDS = new RegExp([
  '護摩祈[願祷禱]', '(?:新車|安産|七五三|その他)(?:の|御|ご)?祈?[願祷禱]?', '[御ご]?祈[願祷禱]', '護摩',
  '[数念]珠(?:づくり|作り|つくり|体験)*', '写経', '写仏', '[坐座]禅', '体験', '[ご御]?予約',
].join('|'), 'g')
const TIME_RE = /(午前|午後)?\s*(\d{1,2})(?::(\d{2})|時(?:(\d{1,2})分|(半))?)(?:\s*[~〜\-－]\s*(?:午前|午後)?\s*\d{1,2}(?::\d{2}|時(?:\d{1,2}分|半)?)|\s*[~〜])?/
const PARTY_RE = /(\d+)\s*(?:名|人)(?:様|さま)?/g
const UNKNOWN_PARTY_RE = /人数\s*(?:不明|未定|未確認)|\?+\s*(?:名|人)(?:様|さま)?/g

// リッツの「護摩＋念珠」は、念珠を予定の時刻に、護摩をその60分後に入れる。
// 「写経＋護摩＋念珠」も同じで、写経は予約に入れない（備考に元の件名が残る）
const RITZ_GOMA_DELAY_MINUTES = 60
// 「護摩＆念珠」のように、つないで書かれた内容（間の「＆」「と」などがお名前に残らないように取り除く）
const JOINED_TYPES_RE = /(護摩(?:祈[願祷禱])?|[数念]珠(?:づくり|作り|つくり)?|写経)[\s&+・、,/と]+(?=護摩|[数念]珠|写経)/g

// 書き間違いではなく、もともと予約ではない予定によく使われる言葉
const NOT_RESERVATION_RE = /参拝|見学|会議|打ち?合わ?せ|行事|法要|法話|法事|研修|準備|当番|護摩木|(?:写経|写仏|[数念]珠|[坐座]禅)会/
const KANA_TYPE_RE = /じゅず|ジュズ|ねんじゅ|ネンジュ|ごま|ゴマ|しゃきょう|しゃぶつ|ざぜん/

// 予約として読めなかった件名が、書き間違いと思われるときに、その理由を返す
function suspectReason(title: string, hasType: boolean, hasClue: boolean): string | undefined {
  if (NOT_RESERVATION_RE.test(title)) return undefined
  if (!hasType && KANA_TYPE_RE.test(title)) return '内容がひらがな・カタカナのため読み取れません。「数珠」「護摩」のように漢字で書いてください'
  if (!hasType) return hasClue ? '内容（護摩・数珠など）がわかりません' : undefined
  if (/NG|不可|OK/i.test(title)) return '受付を止める・受け付ける書き方ではありません。「護摩 予約NG」のように書いてください'
  return '予約かどうかがわかりません。お名前に「様」を付けるか、人数を「2名」のように書いてください'
}

// 仮予約の書き方。「仮屋様」のようなお名前と間違えないよう、書き方を限る。
// 【仮】（仮）「仮」［仮］・閉じカッコだけの 仮）・仮予約。カッコの全角・半角は normalize でそろえてから比べる
const TENTATIVE_MARK = '[【[(「『〔]?\\s*仮(?:予約)?\\s*[】\\])」』〕]|仮予約'
const TENTATIVE_RE = new RegExp(`${TENTATIVE_MARK}|^\\s*仮(?=[\\s:・]|リッツ|サンクチュアリ|JTB|団体|護摩|祈[願祷禱]|新車|安産|七五三|[数念]珠|写経|写仏|[坐座]禅)`, 'g')
export const isTentativeTitle = (title: string) => title.normalize('NFKC').search(TENTATIVE_RE) >= 0
// お名前の後ろなどに書き足された「（仮）」を取り除く。無ければそのまま返す
export function stripTentativeMark(name: string): string {
  const re = new RegExp(TENTATIVE_MARK, 'g')
  const text = name.normalize('NFKC')
  return text.search(re) < 0 ? name : text.replace(re, ' ').replace(/\s+/g, ' ').trim()
}

export function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>|<\/(?:p|div|li)>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .trim()
}

function readPartySize(text: string): number | null {
  const found = [...text.matchAll(PARTY_RE)]
  if (found.length === 0) return null
  // 「大人2名 子供1名」は合計する。「5名（大人3名・子供2名）」は先頭の総数を使う
  const startsWithBreakdown = /(?:大人|子供|子ども|小人)\s*$/.test(text.slice(0, found[0].index))
  const total = startsWithBreakdown
    ? found.reduce((sum, m) => sum + Number(m[1]), 0)
    : Number(found[0][1])
  return total >= 1 && total <= 1000 ? total : null
}

// 「10:00」に分を足す
function addMinutes(clock: string, minutes: number): string {
  const [h, m] = clock.split(':').map(Number)
  const total = h * 60 + m + minutes
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

function readTime(text: string): string | null {
  const m = text.match(TIME_RE)
  if (!m) return null
  let hour = Number(m[2])
  if (m[1] === '午後' && hour < 12) hour += 12
  const minute = m[5] ? 30 : Number(m[3] ?? m[4] ?? 0)
  return hour < 24 && minute < 60 ? `${hour}:${String(minute).padStart(2, '0')}` : null
}

export function parseCalendarEvent(e: CalendarEventInput): ParseResult {
  const title = e.title.normalize('NFKC').replace(/\s+/g, ' ').trim() // 全角の数字・空白をそろえる
  const label = e.labelName ?? ''
  // 「予約不可」「予約NG」は、受付を止める予定（googleCalendarBlocks.ts）。予約としては扱わない
  const block = readBlockTitle(title)
  if (block === 'block') return { kind: 'ignore' }
  if (block === 'conditional') return { kind: 'unreadable', reason: '「予約不可」の範囲がわかりません。受付は止まっていません' }
  if (NOT_RESERVATION_LABELS.includes(label)) return { kind: 'ignore' }

  const hasReservationLabel = RESERVATION_LABELS.includes(label)
  const types = TYPE_PATTERNS.filter(([, re]) => re.test(title)).map(([type]) => type)
  if (types.length === 0 && /新車/.test(title)) types.push('prayer')
  if (types.length === 0) {
    if (label === '一般祈祷') types.push('prayer')
    if (label === '一般念珠') types.push('jyuzu')
    if (label === '坐禅') types.push('zazen')
  }
  const titleParty = readPartySize(title)
  // 「護摩木の準備」のような予定を取り込まないよう、人数・敬称・ラベルなど予約の手がかりを求める
  const looksLikeReservation = hasReservationLabel || titleParty !== null || /様|リッツ|サンクチュアリ|JTB|団体/.test(title)
  if (!looksLikeReservation) return { kind: 'ignore', suspect: suspectReason(title, types.length > 0, false) }
  if (types.length === 0) {
    // 参拝だけの予定は予約にしない（予約スケジュールには「参拝・行事・その他」として出る）
    // 「団体予約」のラベルは、参拝だけの団体に使う
    if (/参拝/.test(title) || label === '団体予約') {
      return { kind: 'ignore', suspect: KANA_TYPE_RE.test(title) ? suspectReason(title, false, true) : undefined }
    }
    return hasReservationLabel ? { kind: 'unreadable', reason: '内容（護摩・念珠など）がわかりません' } : { kind: 'ignore', suspect: suspectReason(title, false, true) }
  }
  if (/キャンセル|取消|取り消し|中止/.test(title)) return { kind: 'ignore' }
  const isRitzSet = /リッツ/.test(`${title} ${label}`) 
    && types.includes('prayer') && types.includes('jyuzu') && types.every(t => ['prayer', 'jyuzu', 'shakyou'].includes(t))
  if (types.length > 1 && !isRitzSet) return { kind: 'unreadable', reason: '内容が2つ以上書かれています。1つずつ予定を分けてください' }
  const type = isRitzSet ? 'jyuzu' : types[0]

  // 時間。写経・写仏は「午前」「午後」の枠で受け付けている
  const clock = e.time ? `${Number(e.time.slice(0, 2))}:${e.time.slice(3, 5)}` : readTime(title)
  let timeSlot = clock
  if (type === 'shakyou' || type === 'shabutu') {
    timeSlot = clock ? (Number(clock.split(':')[0]) < 12 ? '午前' : '午後') : title.match(/午前|午後/)?.[0] ?? null
  }
  if (!timeSlot) return { kind: 'unreadable', reason: '時間がわかりません' }

  // 管理画面から反映した予定をコピーしたものは、説明欄が自動で書いた内容なので備考には写さない
  const fullDescription = htmlToText(e.description)
  const isCopied = /変更・キャンセルは管理画面で行ってください|この予約を管理画面で開く/.test(fullDescription)
  const description = isCopied ? '' : fullDescription
  const contactText = `${title}\n${fullDescription.replace(/^予約番号.*$/gm, '').replace(/https?:\/\/\S+/g, '')}`.normalize('NFKC')
  const email = contactText.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0] ?? ''
  const phone = contactText.match(/(?<!\d)0\d{1,4}-\d{1,4}-\d{3,4}(?!\d)|(?<!\d)0\d{9,10}(?!\d)/)?.[0] ?? ''
  const party = titleParty ?? readPartySize(description.normalize('NFKC'))

  const source = `${title} ${label}`
  const categoryKeyword = /リッツ/.test(source) ? 'リッツ'
    : /JTB|業者/.test(source) ? 'JTB' : '一般'

  let name = title
    .replace(email || /$^/, ' ').replace(phone || /$^/, ' ')
    .replace(TENTATIVE_RE, ' ').replace(/【未確認】/g, ' ')
    .replace(/(?:大人|子供|子ども|小人)?\s*\d+\s*(?:名|人)(?:様|さま)?/g, ' ')
    .replace(/\d{1,2}(?:\/|月)\d{1,2}日?/g, ' ')
    .replace(new RegExp(TIME_RE.source, 'g'), ' ').replace(/午前|午後/g, ' ')
    .replace(UNKNOWN_PARTY_RE, ' ')
    .replace(JOINED_TYPES_RE, '$1 ').replace(TITLE_WORDS, ' ')
    .replace(/[()【】[\]「」・、,\/:]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/\s*(?:様|さま)(?=\s|$)/g, '').trim()
  if (!name) name = /リッツ/.test(source) ? 'リッツ' : 'お名前未記入'
  if (label === 'サンクチュアリコート' && !name.includes('サンクチュアリ')) name += '（サンクチュアリ）'

  const range = e.time ? `（${e.time}〜${e.endTime ?? ''}）` : ''
  const build = (type: ReservationType, slot: string): ParsedReservation => ({
    type,
    goma_purpose: type !== 'prayer' ? null
      : /新車/.test(title) ? 'newcar'
      : /安産/.test(title) ? 'anzan'
      : /七五三/.test(title) ? 'shichigosan'
      : /その他/.test(title) ? 'other' : 'gokigan',
    date: e.date,
    time_slot: slot,
    name, email, phone,
    party_size: party ?? 0,
    notes: [
      description,
      `Googleカレンダーから取り込み：${e.title.trim()}${range}`,
    ].filter(Boolean).join('\n'),
    status: isTentativeTitle(title) ? 'provisional' : /【未確認】/.test(title) ? 'unconfirmed' : 'confirmed',
    categoryKeyword,
  })
  return {
    kind: 'reservation',
    value: build(type, timeSlot),
    ...(isRitzSet ? { followUp: build('prayer', addMinutes(timeSlot, RITZ_GOMA_DELAY_MINUTES)) } : {}),
  }
}
