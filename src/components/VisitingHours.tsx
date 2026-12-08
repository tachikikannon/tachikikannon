'use client'
import { useLocale, useTranslations } from 'next-intl'
import { useVisitingHours } from '@/components/VisitingHoursProvider'
import { FAQ_HOURS_TOKEN, formatRange, monthLabel, type Season } from '@/lib/visitingHours'

// その月の拝観時間に自動で切り替わる表示部品（立木観音）。

function useLang() {
  return useLocale() === 'en' ? 'en' as const : 'ja' as const
}

/** 電話の受付時間「受付時間：拝観時間内（12月は8:30〜15:30）」 */
export function PhoneHours() {
  const t = useTranslations('visitingHours')
  const lang = useLang()
  const { month, hours } = useVisitingHours()
  return <>{t('phone', { month: monthLabel(month, lang), hours: formatRange(hours, lang) })}</>
}

/** 「12月は8:30〜14:30」。closeBefore は受付終了が閉門の何分前か */
export function MonthHours({ closeBefore = 0 }: { closeBefore?: number }) {
  const t = useTranslations('visitingHours')
  const lang = useLang()
  const { month, hours } = useVisitingHours()
  return <>{t('month', { month: monthLabel(month, lang), hours: formatRange({ open: hours.open, close: hours.close - closeBefore }, lang) })}</>
}

function NowBadge() {
  const t = useTranslations('visitingHours')
  return <span className="inline-block align-middle bg-gold text-white text-[10px] leading-none px-2 py-1 rounded-full font-sans">{t('now')}</span>
}

/** 拝観案内の表「拝観時間」欄：その月の時間（times は管理画面の文章）＋補足文 */
export function AboutHoursNow({ times, note }: { times: Record<Season, string>; note: string }) {
  const t = useTranslations('visitingHours')
  const lang = useLang()
  const { month, season } = useVisitingHours()
  return (
    <>
      <span className="block font-medium text-navy">{t('month', { month: monthLabel(month, lang), hours: times[season] })}</span>
      <span className="block text-xs text-gray-500 mt-0.5">{note}</span>
    </>
  )
}

/** 拝観案内の季節ごとのカード。今の季節を強調する */
export function SeasonHoursCards({ items }: { items: { season: Season; period: string; time: string }[] }) {
  const { season: current } = useVisitingHours()
  return (
    <div className="grid md:grid-cols-3 gap-4">
      {items.map(({ season, period, time }) => {
        const isNow = season === current
        return (
          <div key={season} className={`rounded-xl p-5 text-center shadow-sm border-t-4 border-gold ${isNow ? 'bg-gold/10 ring-1 ring-gold' : 'bg-white'}`}>
            <p className="font-serif text-navy font-medium mb-2">{period}{isNow && <> <NowBadge /></>}</p>
            <p className={`text-sm ${isNow ? 'text-navy font-medium' : 'text-gray-700'}`}>{time}</p>
          </div>
        )
      })}
    </div>
  )
}

/** 時期によって変わる体験時間。今の月に当てはまるものを先頭に強調し、それ以外は小さく添える */
export function SeasonalTimes({ items }: { items: { months: number[]; text: string }[] }) {
  const { month } = useVisitingHours()
  const now = items.find(i => i.months.includes(month))
  return (
    <>
      {now && <span className="block font-medium text-navy">{now.text} <NowBadge /></span>}
      {items.filter(i => i !== now).map(i => (
        <span key={i.text} className="block text-xs text-gray-500 mt-1">{i.text}</span>
      ))}
    </>
  )
}

/** よくある質問の回答。{拝観時間} をその月の案内文に置き換える */
export function FaqAnswer({ text }: { text: string }) {
  const t = useTranslations('visitingHours')
  const lang = useLang()
  const { month, hours, seasonHours } = useVisitingHours()
  if (!text.includes(FAQ_HOURS_TOKEN)) return <>{text}</>
  const answer = t('faqAnswer', {
    month: monthLabel(month, lang),
    hours: formatRange(hours, lang),
    peak: formatRange(seasonHours.peak, lang),
    shoulder: formatRange(seasonHours.shoulder, lang),
    winter: formatRange(seasonHours.winter, lang),
  })
  return <>{text.split(FAQ_HOURS_TOKEN).join(answer)}</>
}
