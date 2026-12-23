'use client'
import { useEffect, useRef, useState } from 'react'
import { Link } from '@/i18n/navigation'
import Image from '@/components/SafeImage'

// 大黒天護摩祈願の期間限定トップヒーロー。
// 管理画面「トップページ編集」の「大黒天護摩ヒーロー」で表示する／しない・元旦特別護摩／通常を切り替える。
// 背景は「護摩の炎の動画 → 中禅寺湖の写真（ゆっくり切り替え）→ 動画…」をくり返す。
// 「動きを減らす」設定の端末では動画を流さず、炎の静止画だけを表示する。

export type GomaHeroMode = 'ganjitsu' | 'normal'

interface GomaHeroProps {
  mode: GomaHeroMode
  locale: string
  videoSrc?: string
}

const POSTER = '/images/chuzenji/hero/goma/goma-fire-first-frame-stable.jpg' // 動画（hero-1.mp4）の1コマ目。別の場面だと再生開始時に画面がずれて見える
const LAKE: Record<GomaHeroMode, string> = {
  ganjitsu: '/images/chuzenji/hero/goma/lake-winter.jpg', // 霧氷の男体山（元旦用）
  normal: '/images/chuzenji/hero/goma/lake-autumn.jpg',   // 紅葉と立木観音（通常用）
}
const LAKE_DURATION_MS = 6000

const TEXT = {
  ja: {
    badge: { ganjitsu: '令和九年 元旦特別護摩 受付中', normal: '波之利大黒天護摩 ご祈願受付中' },
    title1: '波之利大黒天',
    title2: '護摩祈願',
    sub: '福徳を授かり、諸願成就を祈る密教の秘法',
    lead: 'ここ中禅寺でしか、授かれない祈り。',
    body1: '栃木県内でも数少ない、大黒天の護摩祈願。',
    body2: '中禅寺湖の波の上に現れた秘仏・波之利大黒天の御宝前で、',
    body3: '新しい一年の福徳を祈念いたします。',
    benefits: ['足止', '安産', '諸願成就', '事業成就', '交通安全'],
    cta: { ganjitsu: '元旦特別護摩を申し込む', normal: '大黒天護摩を申し込む' },
    about: '大黒天護摩について',
    lakeAlt: '中禅寺湖と男体山',
    fireAlt: '護摩祈祷の炎',
  },
  en: {
    badge: { ganjitsu: "New Year's Day Special Goma — Now Accepting", normal: 'Hashiri Daikokuten Goma — Now Accepting' },
    title1: 'Hashiri Daikokuten',
    title2: 'Goma Fire Prayer',
    sub: 'An esoteric Buddhist rite for blessings and the fulfillment of wishes',
    lead: 'A prayer you can receive only here at Chuzenji.',
    body1: 'A Daikokuten goma fire rite, rare even in Tochigi.',
    body2: 'Before the hidden Buddha Hashiri Daikokuten, who appeared on the waves of Lake Chuzenji, ',
    body3: 'we pray for good fortune in the year ahead.',
    benefits: ['Ashidome', 'Safe childbirth', 'Fulfillment of wishes', 'Business success', 'Traffic safety'],
    cta: { ganjitsu: "Apply for the New Year's Day Goma", normal: 'Apply for the Daikokuten Goma' },
    about: 'About the Goma Prayer',
    lakeAlt: 'Lake Chuzenji and Mt. Nantai',
    fireAlt: 'Flames of the goma fire ritual',
  },
}

const APPLY_HREF: Record<GomaHeroMode, string> = {
  ganjitsu: '/annual-events/shogatsu/apply',
  normal: '/reserve?type=prayer&purpose=gokigan',
}

export default function GomaHero({ mode, locale, videoSrc = '/videos/chuzenji/hero-1.mp4' }: GomaHeroProps) {
  const t = locale === 'en' ? TEXT.en : TEXT.ja
  const isJa = locale !== 'en'
  const [phase, setPhase] = useState<'video' | 'lake'>('video')
  const [reduceMotion, setReduceMotion] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduceMotion(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  // 湖の写真を一定時間見せたら、動画を頭から再生し直す
  useEffect(() => {
    if (phase !== 'lake' || reduceMotion) return
    const timer = setTimeout(() => {
      setPhase('video')
      const v = videoRef.current
      if (v) { v.currentTime = 0; v.play().catch(() => {}) }
    }, LAKE_DURATION_MS)
    return () => clearTimeout(timer)
  }, [phase, reduceMotion])

  const fade = 'transition-opacity duration-[1500ms] ease-in-out'

  return (
    <section className="relative min-h-[100svh] overflow-hidden bg-[#0e0b09] text-[#f5efe3]">
      {/* 背景：炎の静止画（動画の読み込み前・動きを減らす設定のとき） */}
      <Image src={POSTER} alt={t.fireAlt} fill priority sizes="100vw"
        className="object-cover object-[40%_center] pointer-events-none" />
      {!reduceMotion && (
        <video
          ref={videoRef}
          src={videoSrc}
          poster={POSTER}
          muted
          playsInline
          autoPlay
          preload="auto"
          onEnded={() => setPhase('lake')}
          aria-hidden="true"
          className={`absolute inset-0 w-full h-full object-cover object-[40%_center] pointer-events-none ${fade}`}
          style={{ opacity: phase === 'video' ? 1 : 0 }}
        />
      )}
      {!reduceMotion && (
        <Image src={LAKE[mode]} alt={t.lakeAlt} fill sizes="100vw"
          className={`object-cover pointer-events-none ${fade}`}
          style={{ opacity: phase === 'lake' ? 1 : 0 }} />
      )}
      {/* 文字を読みやすくするための暗い重ね */}
      <div className="absolute inset-0 bg-[rgba(10,8,8,0.5)] pointer-events-none" />

      <div className="relative z-10 mx-auto flex min-h-[100svh] max-w-[1440px] flex-col justify-end px-6 pb-14 pt-[330px] md:px-16 md:pt-[460px] lg:px-24 lg:pb-28 lg:pt-[300px]">
        {/* 受付中の表示 */}
        <p className="absolute left-6 top-[96px] border border-gold bg-[rgba(14,11,9,0.6)] px-3 py-1.5 text-xs tracking-[0.1em] text-[#e2c27e] md:left-16 lg:left-24 lg:top-[128px] lg:px-5 lg:py-2.5 lg:text-[15px]">
          {t.badge[mode]}
        </p>

        {/* 縦書きタイトル（日本語のみ） */}
        {isJa && (
          // 縦書きは各要素に指定する（親のflexに指定すると、並びまで縦方向になってしまうため）
          <div className="absolute right-6 top-[96px] flex flex-row-reverse items-start gap-3.5 md:right-16 lg:right-28 lg:top-[136px] lg:gap-7">
            <h1 style={{ writingMode: 'vertical-rl' }} className="m-0 whitespace-nowrap font-serif text-[32px] font-bold leading-[1.2] tracking-[0.08em] text-[#e9cd8c] md:text-[44px] lg:text-[60px] lg:tracking-[0.1em]">
              {t.title1}<br />{t.title2}
            </h1>
            <p style={{ writingMode: 'vertical-rl' }} className="m-0 hidden font-serif leading-[1.6] tracking-[0.12em] md:block md:text-base lg:pt-24 lg:text-xl lg:tracking-[0.15em]">
              {t.sub}
            </p>
          </div>
        )}

        {/* 縦書きタイトルと重ならないよう、日本語では右側に余白をとる */}
        <div className={`flex flex-col gap-4 lg:gap-6 ${isJa ? 'md:pr-[230px] lg:pr-[360px] lg:max-w-[1120px]' : 'lg:max-w-[760px]'}`}>
          {!isJa && (
            <div>
              <h1 className="m-0 font-serif text-3xl leading-tight text-[#e9cd8c] lg:text-5xl">{t.title1}<br />{t.title2}</h1>
              <p className="mt-2 font-serif text-sm lg:text-lg">{t.sub}</p>
            </div>
          )}
          {isJa && <p className="m-0 font-serif text-[13px] tracking-[0.12em] text-[#e2c27e] md:hidden">{t.sub}</p>}
          <h2 className="m-0 font-serif text-[26px] font-bold leading-[1.4] text-white lg:text-[42px] lg:tracking-[0.04em]">
            {t.lead}
          </h2>
          <p className="m-0 text-sm leading-[1.8] text-[#ede4d3] lg:text-lg lg:leading-[1.9]">
            {t.body1}<br className="hidden lg:block" />{t.body2}{isJa && <br className="hidden lg:block" />}{t.body3}
          </p>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0 lg:gap-3">
            {t.benefits.map(b => (
              <li key={b} className="border border-[rgba(226,194,126,0.6)] px-3 py-1 font-serif text-sm text-[#e2c27e] lg:px-4 lg:py-1.5 lg:text-base lg:tracking-[0.1em]">{b}</li>
            ))}
          </ul>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:gap-4">
            <Link href={APPLY_HREF[mode]} className="btn-gold text-center">{t.cta[mode]}</Link>
            <Link href="/prayer/daikokuten-goma" className="btn-outline bg-white/10 text-center">{t.about}</Link>
          </div>
        </div>
      </div>

      {/* 下端の青海波 */}
      <svg aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 h-9 w-full opacity-[0.35] lg:h-16">
        <defs>
          <pattern id="goma-seigaiha" width="48" height="24" patternUnits="userSpaceOnUse">
            <g fill="none" stroke="#C9A45C" strokeWidth="1">
              <circle cx="24" cy="24" r="22" /><circle cx="24" cy="24" r="15" /><circle cx="24" cy="24" r="8" />
              <circle cx="0" cy="12" r="22" /><circle cx="48" cy="12" r="22" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#goma-seigaiha)" />
      </svg>
    </section>
  )
}
