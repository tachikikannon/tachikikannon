'use client'
import { createContext, useContext, useEffect, useState } from 'react'
import { getSeason } from '@/lib/reservationSlots'
import { DEFAULT_SEASON_HOURS, currentMonthJST, type SeasonHours } from '@/lib/visitingHours'

type Value = { month: number; seasonHours: SeasonHours }
const VisitingHoursContext = createContext<Value | null>(null)

// ページはサーバー側でキャッシュされるため、月が変わった直後は前月のまま配信されることがある。
// 最初の表示はサーバーと同じ月にしておき（hydrationエラー防止）、表示後に今の月へ合わせ直す。
// 開きっぱなしのタブも、画面に戻ってきたときに合わせ直す。
export default function VisitingHoursProvider({
  initialMonth, seasonHours, children,
}: {
  initialMonth: number
  seasonHours: SeasonHours
  children: React.ReactNode
}) {
  const [month, setMonth] = useState(initialMonth)
  useEffect(() => {
    const sync = () => setMonth(currentMonthJST())
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [])

  return <VisitingHoursContext.Provider value={{ month, seasonHours }}>{children}</VisitingHoursContext.Provider>
}

/** 今の月・季節と、季節ごとの拝観時間 */
export function useVisitingHours() {
  const { month, seasonHours } = useContext(VisitingHoursContext) ?? { month: currentMonthJST(), seasonHours: DEFAULT_SEASON_HOURS }
  const season = getSeason(month)
  return { month, season, seasonHours, hours: seasonHours[season] }
}
