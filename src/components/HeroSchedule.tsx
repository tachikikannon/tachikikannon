'use client'
import { useEffect, useState, type ReactNode } from 'react'
import { heroPhaseAt, type HeroPhase } from '@/lib/newYearHero'

interface HeroScheduleProps {
  start: number
  end: number
  /** サーバーで描画した時点の状態（読み込み直後の表示をサーバーと揃えるため） */
  initialPhase: HeroPhase
  before: ReactNode
  during: ReactNode
  after: ReactNode
}

// 公開期間に合わせてトップのヒーローを切り替える。
// トップページは60秒キャッシュされるため、サーバー側の判定だけだと期間が過ぎても
// 古い表示が残ることがある。開いている端末の時計でも判定し、時刻ちょうどに切り替える。
export default function HeroSchedule({ start, end, initialPhase, before, during, after }: HeroScheduleProps) {
  const [phase, setPhase] = useState<HeroPhase>(initialPhase)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const update = () => {
      clearTimeout(timer)
      const now = Date.now()
      const next = heroPhaseAt(now, start, end)
      setPhase(next)
      if (next === 'after') return
      // setTimeoutは約24日より長い待ち時間を扱えないので、1時間ごとに区切って見直す
      timer = setTimeout(update, Math.min((next === 'before' ? start : end) - now, 3_600_000))
    }
    update()
    // スマホで画面を閉じている間はタイマーが止まるため、戻ってきたときにも見直す
    document.addEventListener('visibilitychange', update)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', update) }
  }, [start, end])

  return <>{phase === 'before' ? before : phase === 'during' ? during : after}</>
}
