import { getSeason, nowInJST } from '@/lib/reservationSlots'

// 立木観音の拝観時間（季節で変わる）を、サイト全体で1か所から使うためのまとめ。
// 元になる時間は管理画面「拝観案内」の about_hours_peak / _shoulder / _winter。
// お問い合わせの受付時間・御朱印・写経/写仏・よくある質問・自動返信メールなどは、
// すべてここを通してその月の時間に自動で切り替わる。

export type Season = ReturnType<typeof getSeason>
/** 0時からの分数（例：8:30 → 510） */
export type HoursRange = { open: number; close: number }
export type SeasonHours = Record<Season, HoursRange>
type Lang = 'ja' | 'en'

export const SEASON_HOURS_KEYS: Record<Season, string> = {
  peak: 'about_hours_peak',         // 4〜10月
  shoulder: 'about_hours_shoulder', // 3月・11月
  winter: 'about_hours_winter',     // 12〜2月
}

export const DEFAULT_SEASON_HOURS: SeasonHours = {
  peak:     { open: 8 * 60,      close: 17 * 60 },
  shoulder: { open: 8 * 60,      close: 16 * 60 },
  winter:   { open: 8 * 60 + 30, close: 15 * 60 + 30 },
}

/** 写経・写仏の最終受付は閉門の何分前か */
export const SHAKYOU_LAST_ENTRY_MINUTES = 60
/** 御朱印の受付終了は閉門の何分前か */
export const GOSHUIN_LAST_ENTRY_MINUTES = 30

/** 日本時間での今の月（1〜12） */
export function currentMonthJST(): number {
  return nowInJST().getUTCMonth() + 1
}

/**
 * 管理画面に入力された拝観時間の文章（「午前8時30分〜午後3時30分」「8:30〜15:30」など）から
 * 開門・閉門の時刻を読み取る。読み取れない書き方のときは null。
 */
export function parseHoursText(text: string | undefined): HoursRange | null {
  if (!text) return null
  const times: number[] = []
  // NFKCで全角の数字・コロンを半角に揃えてから読む
  for (const m of text.normalize('NFKC').matchAll(/(午前|午後)?\s*(\d{1,2})(?:時(?:(\d{1,2})分|(半))?|:(\d{2}))/g)) {
    const hour = Number(m[2]) + (m[1] === '午後' && Number(m[2]) < 12 ? 12 : 0)
    const minute = m[4] ? 30 : Number(m[3] ?? m[5] ?? 0)
    if (hour > 23 || minute > 59) return null
    times.push(hour * 60 + minute)
  }
  const [open, close] = times
  if (open == null || close == null || open >= close) return null
  return { open, close }
}

/** site_content の値から季節ごとの拝観時間を作る（未入力・読み取れない季節は既定の時間） */
export function seasonHoursFromContent(content: Record<string, string | undefined>): SeasonHours {
  const pick = (s: Season) => parseHoursText(content[SEASON_HOURS_KEYS[s]]) ?? DEFAULT_SEASON_HOURS[s]
  return { peak: pick('peak'), shoulder: pick('shoulder'), winter: pick('winter') }
}

/** 日本語は「15:30」、英語は「3:30 PM」 */
export function formatClock(minutes: number, lang: Lang): string {
  const h = Math.floor(minutes / 60)
  const mm = String(minutes % 60).padStart(2, '0')
  if (lang === 'ja') return `${h}:${mm}`
  return `${h % 12 || 12}:${mm} ${h < 12 ? 'AM' : 'PM'}`
}

/** 日本語は「8:30〜15:30」、英語は「8:30 AM–3:30 PM」 */
export function formatRange(range: HoursRange, lang: Lang): string {
  return `${formatClock(range.open, lang)}${lang === 'ja' ? '〜' : '–'}${formatClock(range.close, lang)}`
}

const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** 日本語は「12月」、英語は「December」 */
export function monthLabel(month: number, lang: Lang): string {
  return lang === 'ja' ? `${month}月` : MONTHS_EN[month - 1]
}

// ---- よくある質問の「拝観時間」 ----

/** よくある質問の回答にこの文字を書くと、その月の拝観時間の案内文に自動で置き換わる */
export const FAQ_HOURS_TOKEN = '{拝観時間}'

// 自動化する前に固定文で保存されていた回答。DBに残っている分も自動表示に読み替える
const LEGACY_FAQ_HOURS_ANSWERS = [
  '4月〜10月は8:00〜17:00、11月と3月は9:00〜16:00、12月～２月は午前8時30分〜午後3時30分です。',
  '8:00 AM–5:00 PM from April to October, 9:00 AM–4:00 PM in November and March, and 8:30 AM–3:30 PM from December to February.',
]

/** faq_items / faq_items_en のJSON文字列に残っている古い固定文を自動表示用の文字に置き換える */
export function upgradeFaqHours(json: string): string {
  return LEGACY_FAQ_HOURS_ANSWERS.reduce((s, legacy) => s.split(legacy).join(FAQ_HOURS_TOKEN), json)
}
