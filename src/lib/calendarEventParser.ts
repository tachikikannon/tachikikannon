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
  party_size: number
  notes: string
  status: ReservationStatus
  categoryKeyword: string // 予約区分の名前に含まれる言葉（名前が少し変わっても見つかるように）
}

// ignore: 予約ではない（会議・行事など）／ unreadable: 予約らしいが、読み取れない項目がある
export type ParseResult =
  | { kind: 'reservation'; value: ParsedReservation }
  | { kind: 'ignore' }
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
  if (!looksLikeReservation) return { kind: 'ignore' }
  if (types.length === 0) {
    // 参拝だけの予定は予約にしない（予約スケジュールには「参拝・行事・その他」として出る）
    // 「団体予約」のラベルは、参拝だけの団体に使う
    if (/参拝/.test(title) || label === '団体予約') return { kind: 'ignore' }
    return hasReservationLabel ? { kind: 'unreadable', reason: '内容（護摩・念珠など）がわかりません' } : { kind: 'ignore' }
  }
  if (/キャンセル|取消|取り消し|中止/.test(title)) return { kind: 'ignore' }
  if (types.length > 1) return { kind: 'unreadable', reason: '内容が2つ以上書かれています。1つずつ予定を分けてください' }
  const type = types[0]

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
    .replace(TITLE_WORDS, ' ')
    .replace(/[()【】[\]「」・、,\/:]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/\s*(?:様|さま)(?=\s|$)/g, '').trim()
  if (!name) name = /リッツ/.test(source) ? 'リッツ' : 'お名前未記入'
  if (label === 'サンクチュアリコート' && !name.includes('サンクチュアリ')) name += '（サンクチュアリ）'

  const range = e.time ? `（${e.time}〜${e.endTime ?? ''}）` : ''
  return {
    kind: 'reservation',
    value: {
      type,
      goma_purpose: type !== 'prayer' ? null
        : /新車/.test(title) ? 'newcar'
        : /安産/.test(title) ? 'anzan'
        : /七五三/.test(title) ? 'shichigosan'
        : /その他/.test(title) ? 'other' : 'gokigan',
      date: e.date,
      time_slot: timeSlot,
      name, email, phone,
      party_size: party ?? 1,
      notes: [
        party === null ? '※人数の記載がなかったため、1名で登録しています' : '',
        description,
        `Googleカレンダーから取り込み：${e.title.trim()}${range}`,
      ].filter(Boolean).join('\n'),
      status: isTentativeTitle(title) ? 'provisional' : /【未確認】/.test(title) ? 'unconfirmed' : 'confirmed',
      categoryKeyword,
    },
  }
}
