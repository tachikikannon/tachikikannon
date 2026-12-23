'use client'
import Image from '@/components/SafeImage'
import { useState, useEffect } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Link, usePathname, useRouter } from '@/i18n/navigation'

export default function Header() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const locale = useLocale()
  const pathname = usePathname()
  const router = useRouter()
  const t = useTranslations('header')
  const tc = useTranslations('common')

  const navLinks = [
    { href: '/about',          label: t('about') },
    { href: '/#access',        label: t('access') },
    { href: '/prayer',         label: t('prayer') },
    { href: '/#experience',    label: t('experience') },
    { href: '/goshuin',        label: t('goshuin') },
    { href: 'https://chuzenji.official.ec/', label: t('goods'), external: true },
    { href: '/annual-events',  label: t('annualEvents') },
    { href: '/reserve',        label: t('reserve') },
    { href: '/apply',          label: t('apply') },
    { href: '/faq',            label: t('faq') },
    { href: '/contact',        label: t('contact') },
  ]

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10)
    window.addEventListener('scroll', onScroll)
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const otherLocale = locale === 'ja' ? 'en' : 'ja'
  // 英語は項目名が長く、1行に収めるためPCナビの文字と間隔を少し詰める
  const navTextSize = locale === 'en' ? 'text-[13px]' : 'text-sm'
  const switchLocale = () => router.replace(pathname, { locale: otherLocale })

  return (
    <header className={`fixed top-0 inset-x-0 z-50 transition-shadow duration-300 bg-navy ${scrolled ? 'shadow-lg' : ''}`}>
      <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
        {/* ロゴ・寺切替 */}
        <div className="flex items-center gap-1">
          <Link href="/" className="flex items-center gap-2.5">
            <Image src="/images/common/logo-emblem.png" alt="寺紋" width={34} height={34}
              className="opacity-90 brightness-0 invert sepia saturate-200 hue-rotate-10" />
            <div className="leading-tight">
              <span className="block text-gold text-[9px] tracking-widest">日光山</span>
              <span className="block text-white text-[13px] font-serif tracking-wider">中禅寺 立木観音</span>
            </div>
          </Link>

          {/* 区切り */}
          <span className="mx-3 h-8 w-px bg-white/20" />

          {/* 温泉寺リンク */}
          <Link href="/onsenji" className="flex items-center gap-2 group">
            <div className="leading-tight">
              <span className="block text-[9px] tracking-widest text-white/40 group-hover:text-[#a0c8b8] transition-colors">日光山</span>
              <span className="block text-white/60 text-[13px] font-serif tracking-wider group-hover:text-[#7ec8a4] transition-colors">温泉寺</span>
            </div>
          </Link>
        </div>

        {/* PC ナビ */}
        <nav className={`hidden xl:flex items-center whitespace-nowrap ${locale === 'en' ? 'gap-3' : 'gap-4'}`}>
          {navLinks.map(({ href, label, external }) => (
            external
              ? <a key={href} href={href} target="_blank" rel="noopener"
                  className={`text-white/80 hover:text-gold tracking-wide transition-colors ${navTextSize}`}>{label}</a>
              : <Link key={href} href={href}
                  className={`text-white/80 hover:text-gold tracking-wide transition-colors ${navTextSize}`}>{label}</Link>
          ))}
          <button onClick={switchLocale}
            className="text-white/60 hover:text-gold text-xs tracking-wide border border-white/30 rounded px-2 py-1 transition-colors">
            {tc('langSwitch')}
          </button>
        </nav>

        {/* ハンバーガー */}
        <button onClick={() => setMenuOpen(!menuOpen)}
          className="xl:hidden flex flex-col gap-1.5 p-2"
          aria-label="メニュー" aria-expanded={menuOpen}>
          <span className={`block w-6 h-0.5 bg-white transition-transform ${menuOpen ? 'rotate-45 translate-y-2' : ''}`} />
          <span className={`block w-6 h-0.5 bg-white transition-opacity ${menuOpen ? 'opacity-0' : ''}`} />
          <span className={`block w-6 h-0.5 bg-white transition-transform ${menuOpen ? '-rotate-45 -translate-y-2' : ''}`} />
        </button>
      </div>

      {/* モバイルメニュー */}
      {menuOpen && (
        <div className="xl:hidden bg-navy border-t border-white/10">
          {navLinks.map(({ href, label, external }) => (
            external
              ? <a key={href} href={href} target="_blank" rel="noopener"
                  className="block px-6 py-3 text-white/80 hover:text-gold border-b border-white/10 text-sm">{label}</a>
              : <Link key={href} href={href} onClick={() => setMenuOpen(false)}
                  className="block px-6 py-3 text-white/80 hover:text-gold border-b border-white/10 text-sm">{label}</Link>
          ))}
          <Link href="/onsenji" onClick={() => setMenuOpen(false)}
            className="block px-6 py-3 text-[#7ec8a4]/80 hover:text-[#7ec8a4] border-b border-white/10 text-sm">
            {t('onsenjiLink')}
          </Link>
          <button onClick={() => { switchLocale(); setMenuOpen(false) }}
            className="block w-full text-left px-6 py-3 text-white/60 hover:text-gold text-sm">
            {tc('langSwitch')}
          </button>
        </div>
      )}
    </header>
  )
}
