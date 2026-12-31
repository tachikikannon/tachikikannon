// トップページの「除夜・元旦特別護摩」ヒーロー（NewYearHero）の公開期間。
// 毎年使い回す。翌年は管理画面「トップページ編集」の「除夜・元旦ヒーロー」で日時を直すだけでよい。
// 時刻はすべて日本時間。

export const NEW_YEAR_HERO_DEFAULTS: Record<string, string> = {
  newyear_hero_start: '2026-12-31 12:30',
  newyear_hero_end: '2027-01-01 13:30',
  newyear_hero_date: '12月31日（木）',
  newyear_hero_date_en: 'Thu, December 31',
  newyear_hero_open: '23:45',
  newyear_hero_close: '閉門時刻は未定です（昨年は午前2時に閉門）',
  newyear_hero_close_en: 'Closing time to be decided (2 AM last year)',
}

/** 「2026-12-31 12:30」（日本時間）をミリ秒に直す。読み取れない書き方のときは null */
export function parseJstDateTime(text: string | undefined): number | null {
  const m = text?.normalize('NFKC').trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T\s]+(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const [y, mo, d, h, mi] = m.slice(1).map(Number)
  return Date.UTC(y, mo - 1, d, h - 9, mi)
}

export type HeroPhase = 'before' | 'during' | 'after'

export function heroPhaseAt(now: number, start: number, end: number): HeroPhase {
  if (now < start) return 'before'
  return now < end ? 'during' : 'after'
}
