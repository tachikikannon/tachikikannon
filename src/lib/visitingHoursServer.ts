import 'server-only'
import { getSeason } from '@/lib/reservationSlots'
import { SEASON_HOURS_KEYS, DEFAULT_SEASON_HOURS, seasonHoursFromContent, currentMonthJST, formatRange, monthLabel, type SeasonHours } from '@/lib/visitingHours'

/** 管理画面「拝観案内」の拝観時間を季節ごとに取得する */
export async function getSeasonHours(): Promise<SeasonHours> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  try {
    const res = await fetch(`${url}/rest/v1/site_content?key=in.(${Object.values(SEASON_HOURS_KEYS).join(',')})&select=key,value`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      next: { revalidate: 60 },
    })
    if (!res.ok) return DEFAULT_SEASON_HOURS
    const rows: { key: string; value: string }[] = await res.json()
    return seasonHoursFromContent(Object.fromEntries(rows.map(r => [r.key, r.value])))
  } catch {
    return DEFAULT_SEASON_HOURS
  }
}

/** 自動返信・予約確定メールに載せる電話の受付時間（例：拝観時間内（12月は8:30〜15:30）） */
export async function phoneHoursForMail(lang: 'ja' | 'en'): Promise<string> {
  const month = currentMonthJST()
  const hours = formatRange((await getSeasonHours())[getSeason(month)], lang)
  return lang === 'ja'
    ? `拝観時間内（${monthLabel(month, lang)}は${hours}）`
    : `during visiting hours: ${hours} in ${monthLabel(month, lang)}`
}
