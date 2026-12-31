'use client'
import { useEffect, useState } from 'react'
import { Link } from '@/i18n/navigation'
import Image from '@/components/SafeImage'
import styles from './NewYearHero.module.css'

// 除夜・正月元旦特別護摩祈願の期間限定トップヒーロー（毎年使うので削除しないこと）。
// 公開期間・開門時刻などは管理画面「トップページ編集」の「除夜・元旦ヒーロー」で変更する。
// 背景は4枚の写真をゆっくり動かしながら切り替え、その上に護摩の火の粉を舞わせる。
// 「動きを減らす」設定の端末では、1枚目の写真だけを静止して表示する。

interface NewYearHeroProps {
  locale: string
  date: string
  open: string
  close: string
  /** 「除夜」を題名に含むお知らせのリンク。まだ無いときはボタンを出さない */
  newsHref?: string
}

const DIR = '/images/chuzenji/hero/newyear/'
const SLIDES = [
  { src: `${DIR}hondo-night.jpg`,    pos: styles.posHondo,  move: styles.moveIn },
  { src: `${DIR}goma-fire.jpg`,      pos: styles.posGoma,   move: styles.moveOut },
  { src: `${DIR}tachiki-kannon.jpg`, pos: styles.posKannon, move: styles.moveIn, slide: styles.slideKannon },
  { src: `${DIR}hondo-eaves.jpg`,    pos: styles.posEaves,  move: styles.moveOut },
]
const SLIDE_MS = 6500

// 火の粉（左からの位置%・大きさpx・上がりきるまでの秒数・始まりの秒数・横の流れpx）。
// サーバーと端末で表示がずれないよう、乱数を使わず固定にしている
const SPARKS: [number, number, number, number, number][] = [
  [4, 3, 9, 0.5, 40], [11, 2, 12, 4, -30], [18, 4, 10, 7, 60], [25, 2, 8, 2, 30],
  [33, 3, 13, 9, -50], [41, 2, 9, 5, 45], [48, 3, 11, 1.2, -35], [56, 2, 10, 8, 55],
  [63, 4, 12, 3, -45], [70, 2, 8, 6, 30], [78, 3, 11, 0, -60], [85, 2, 13, 5.5, 40],
  [91, 3, 9, 2.6, -30], [97, 2, 10, 9.4, -50],
]

const TEXT = {
  ja: {
    title1: '除夜・正月元旦', title2: '特別護摩祈願',
    lead: '新しき年の祈りを、立木観音で。',
    gate: '開門',
    info: [
      { label: '参拝料', value: '無料' },
      { label: '本堂', value: '開放しております。ご自由にお参りください。' },
      { label: '元旦護摩', value: '特別元旦護摩札を受けた方は、大黒天堂でご参列いただけます。' },
    ],
    news: '詳しいご案内', goma: '元旦特別護摩について',
    alt: '夜の中禅寺 立木観音 本堂',
  },
  en: {
    title1: "New Year's Eve & Day", title2: 'Special Goma Fire Prayer',
    lead: 'Welcome the new year in prayer at Tachiki Kannon.',
    gate: 'Gates open',
    info: [
      { label: 'Admission', value: 'Free' },
      { label: 'Main Hall', value: 'Open to all. Please come in and pray freely.' },
      { label: 'Goma', value: "Those who receive a special New Year's goma talisman may attend the rite in Daikokuten Hall." },
    ],
    news: 'Details', goma: "About the New Year's Goma",
    alt: 'The main hall of Chuzenji Tachiki Kannon at night',
  },
}

export default function NewYearHero({ locale, date, open, close, newsHref }: NewYearHeroProps) {
  const isJa = locale !== 'en'
  const t = isJa ? TEXT.ja : TEXT.en
  const [{ current, previous }, setSlide] = useState<{ current: number; previous: number | null }>({ current: 0, previous: null })

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    let timer: ReturnType<typeof setInterval> | undefined
    const update = () => {
      clearInterval(timer)
      if (mq.matches) { setSlide({ current: 0, previous: null }); return }
      timer = setInterval(() => {
        setSlide(s => ({ current: (s.current + 1) % SLIDES.length, previous: s.current }))
      }, SLIDE_MS)
    }
    update()
    mq.addEventListener('change', update)
    return () => { clearInterval(timer); mq.removeEventListener('change', update) }
  }, [])

  return (
    <section className="relative min-h-[100svh] overflow-hidden bg-[#0b0706] text-[#f5efe3]">
      {SLIDES.map((s, i) => {
        // 次に出る写真は先に読み込んでおき、切り替わりで一瞬黒くなるのを防ぐ
        const near = i === current || i === previous || i === (current + 1) % SLIDES.length
        if (!near) return null
        return (
          <div key={s.src} className={`${styles.slide} ${s.slide ?? ""} ${i === current ? styles.shown : ''}`}>
            <Image src={s.src} alt={i === 0 ? t.alt : ''} fill sizes="100vw"
              priority={i === 0} loading={i === 0 ? undefined : 'eager'}
              className={`pointer-events-none object-cover ${s.pos} ${i === current || i === previous ? s.move : ''}`} />
          </div>
        )
      })}

      {/* 文字を読みやすくするための暗い重ね */}
      <div className={`${styles.shade} pointer-events-none absolute inset-0`} />

      <div aria-hidden="true" className={`${styles.sparks} pointer-events-none absolute inset-0 overflow-hidden`}>
        {SPARKS.map(([left, size, dur, delay, drift], i) => (
          <span key={i} className={styles.spark} style={{
            left: `${left}%`, width: size, height: size,
            animationDuration: `${dur}s`, animationDelay: `${delay}s`,
            ['--drift' as string]: `${drift}px`,
          }} />
        ))}
      </div>

      <div className={`relative z-10 mx-auto flex min-h-[100svh] max-w-[1440px] flex-col justify-end px-6 pb-10 md:px-16 lg:px-24 lg:pb-16 ${isJa ? 'pt-[340px] md:pt-[440px] lg:pt-[120px]' : 'pt-[120px]'}`}>
        {isJa && (
          <h1 style={{ writingMode: 'vertical-rl' }}
            className={`${styles.title} absolute right-5 top-[88px] m-0 whitespace-nowrap font-serif text-[32px] font-bold leading-[1.35] tracking-[0.08em] text-[#f0d592] md:right-16 md:text-[44px] lg:right-24 lg:top-[116px] lg:text-[60px]`}>
            <span className={styles.line1}>{t.title1}</span><br />
            <span className={styles.line2}>{t.title2}</span>
          </h1>
        )}

        <div className={`flex flex-col gap-4 lg:gap-6 ${isJa ? 'lg:max-w-[720px]' : 'lg:max-w-[760px]'}`}>
          {!isJa && (
            <h1 className={`${styles.rise} ${styles.title} m-0 font-serif text-3xl font-bold leading-tight text-[#f0d592] lg:text-5xl`}>
              {t.title1}<br />{t.title2}
            </h1>
          )}
          <p className={`${styles.rise} m-0 font-serif text-lg text-white lg:text-2xl`} style={{ animationDelay: '1.5s' }}>{t.lead}</p>

          <div className={styles.rise} style={{ animationDelay: '1.8s' }}>
            <p className="m-0 flex flex-wrap items-baseline gap-x-3 font-serif text-white lg:gap-x-5">
              <span className="w-full text-xl sm:w-auto lg:text-3xl">{date}</span>
              {!isJa && <span className="text-xl lg:text-3xl">{t.gate}</span>}
              <span className="text-[52px] font-bold leading-none tabular-nums text-[#f0d592] lg:text-[88px]">{open}</span>
              {isJa && <span className="text-2xl font-bold lg:text-4xl">{t.gate}</span>}
            </p>
            {close && <p className="m-0 mt-2 text-[13px] text-[#ede4d3] lg:text-base">{close}</p>}
          </div>

          <dl className={`${styles.rise} m-0 border-t border-[rgba(226,194,126,0.5)] text-sm leading-relaxed lg:text-base`} style={{ animationDelay: '2.1s' }}>
            {t.info.map(({ label, value }) => (
              <div key={label} className="flex gap-4 border-b border-[rgba(226,194,126,0.25)] py-2 lg:py-2.5">
                <dt className="w-[5em] shrink-0 font-serif font-bold text-[#f0d592]">{label}</dt>
                <dd className="m-0">{value}</dd>
              </div>
            ))}
          </dl>

          <div className={`${styles.rise} flex flex-wrap gap-2.5 lg:gap-4`} style={{ animationDelay: '2.4s' }}>
            {newsHref && <Link href={newsHref} className="btn-gold flex-1 whitespace-nowrap text-center !px-4 sm:flex-none sm:!px-6">{t.news}</Link>}
            <Link href="/annual-events/shogatsu" className="btn-outline flex-1 whitespace-nowrap bg-black/30 text-center !px-4 sm:flex-none sm:!px-6">{t.goma}</Link>
          </div>
        </div>
      </div>
    </section>
  )
}
