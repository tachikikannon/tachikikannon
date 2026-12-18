export const revalidate = 60

import type { Metadata } from 'next'
import { buildAlternates } from '@/lib/seo'
import Image from '@/components/SafeImage'
import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import Header from '@/components/Header'
import Footer from '@/components/Footer'
import { getLocalizedContent } from '@/lib/site-content'
import type { Locale } from '@/i18n/routing'
import { DGOMA_DEFAULTS } from '@/lib/daikokuten-goma-content'

// 大黒天護摩祈願の詳しい案内ページ（/prayer/daikokuten-goma）。
// 文章は管理画面「大黒天護摩」（/admin/chuzenji/daikokuten-goma）で編集できる。
// 複数行の欄は、1行ごとに段落（結びの文は改行）として表示する。

const PATH = '/prayer/daikokuten-goma'

async function getContent() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  try {
    const keys = Object.keys(DGOMA_DEFAULTS).join(',')
    const res = await fetch(`${url}/rest/v1/site_content?key=in.(${keys})&select=key,value`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` }, next: { revalidate: 60 },
    })
    if (!res.ok) return DGOMA_DEFAULTS
    const rows: { key: string; value: string }[] = await res.json()
    const map = { ...DGOMA_DEFAULTS }
    rows.forEach(r => { if (r.value) map[r.key] = r.value })
    return map
  } catch { return DGOMA_DEFAULTS }
}

function pj<T>(s: string, fallback: T): T { try { return JSON.parse(s) } catch { return fallback } }
const lines = (s: string) => (s || '').split('\n').map(l => l.trim()).filter(Boolean)

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  const content = await getContent()
  const g = (k: string) => getLocalizedContent(content, k, locale as Locale)
  return {
    title: `${g('dgoma_title1')}${locale === 'en' ? ' ' : ''}${g('dgoma_title2')}`,
    description: g('dgoma_meta_desc'),
    alternates: buildAlternates(locale, PATH),
  }
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="text-xl md:text-2xl font-serif text-navy mb-5 pl-3 border-l-4 border-gold">{children}</h2>
}

function Paragraphs({ text }: { text: string }) {
  return <>{lines(text).map((p, i) => <p key={i}>{p}</p>)}</>
}

export default async function DaikokutenGomaPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const loc = locale as Locale
  const isJa = locale !== 'en'
  const tc = await getTranslations('common')
  const content = await getContent()
  const g = (k: string) => getLocalizedContent(content, k, loc)
  const title1 = g('dgoma_title1')
  const title2 = g('dgoma_title2')
  const three = pj<{ num: string; title: string; text: string }[]>(g('dgoma_three'), [])
  const benefits = pj<{ label: string }[]>(g('dgoma_benefits'), [])

  return (
    <>
      <Header />
      <main className="pt-16 bg-cream">
        <div className="bg-cream-alt px-4 py-2 text-xs text-gray-400">
          <div className="max-w-4xl mx-auto">
            <Link href="/">{tc('breadcrumbHome')}</Link> &gt; <Link href="/prayer">{isJa ? '御祈願' : 'Prayer Services'}</Link> &gt; {title1}{isJa ? '' : ' '}{title2}
          </div>
        </div>

        {/* ヒーロー */}
        <section className="relative h-[60vh] min-h-[420px] max-h-[640px] overflow-hidden bg-[#0e0b09]">
          <Image src="/images/chuzenji/hero/goma/goma-fire-poster.jpg" alt={g('dgoma_fire_caption')} fill priority sizes="100vw"
            className="object-cover object-[40%_center]" />
          <div className="absolute inset-0 bg-[rgba(10,8,8,0.55)]" />
          <div className="relative z-10 h-full flex flex-col items-center justify-center text-center px-4">
            <p className="text-gold text-xs tracking-[0.3em] mb-4">Hashiri Daikokuten Goma</p>
            <h1 className="font-serif text-[#e9cd8c] text-4xl md:text-6xl leading-tight tracking-widest">
              {title1}<br />{title2}
            </h1>
            <p className="text-white/80 text-sm md:text-base mt-5 font-serif tracking-wider">{g('dgoma_hero_sub')}</p>
          </div>
        </section>

        {/* 導入 */}
        <section className="max-w-3xl mx-auto px-4 pt-16 pb-12 text-center">
          <p className="font-serif text-2xl md:text-3xl text-navy leading-relaxed tracking-wide">{g('dgoma_intro_lead')}</p>
          <div className="w-12 h-0.5 bg-gold mx-auto my-8" />
          <div className="space-y-3 text-gray-700 leading-loose">
            <Paragraphs text={g('dgoma_intro')} />
          </div>
        </section>

        {/* 三つの特別 */}
        {three.length > 0 && (
          <section className="bg-navy text-white py-16">
            <div className="max-w-5xl mx-auto px-4">
              <h2 className="font-serif text-2xl md:text-3xl text-center tracking-widest text-[#e9cd8c] mb-10">{g('dgoma_three_heading')}</h2>
              <div className={`grid gap-6 ${three.length >= 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
                {three.map((item, i) => (
                  <div key={i} className="border border-gold/40 rounded-lg p-6 bg-white/5">
                    <p className="font-serif text-3xl text-gold mb-3">{item.num}</p>
                    <h3 className="font-serif text-lg leading-snug mb-3">{item.title}</h3>
                    <p className="text-sm text-white/80 leading-loose">{item.text}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        <div className="max-w-3xl mx-auto px-4 py-16 space-y-16">
          {/* 大黒天護摩とは */}
          <section>
            <SectionHeading>{g('dgoma_about_goma_heading')}</SectionHeading>
            <figure className="mb-6">
              <div className="relative aspect-[16/9] rounded-xl overflow-hidden shadow-sm">
                <Image src="/images/chuzenji/hero/goma/goma-fire-poster.jpg" alt={g('dgoma_fire_caption')} fill sizes="(min-width: 768px) 768px, 100vw" className="object-cover" />
              </div>
              <figcaption className="text-xs text-gray-500 mt-2 text-center">{g('dgoma_fire_caption')}</figcaption>
            </figure>
            <div className="bg-white rounded-xl p-6 shadow-sm space-y-3 text-gray-700 leading-loose">
              <Paragraphs text={g('dgoma_about_goma')} />
            </div>
          </section>

          {/* 大黒天とは */}
          <section>
            <SectionHeading>{g('dgoma_about_daikoku_heading')}</SectionHeading>
            <div className="bg-white rounded-xl p-6 shadow-sm space-y-3 text-gray-700 leading-loose">
              <Paragraphs text={g('dgoma_about_daikoku')} />
            </div>
          </section>

          {/* 秘仏 波之利大黒天 */}
          <section>
            <SectionHeading>{g('dgoma_hidden_heading')}</SectionHeading>
            <figure className="mb-6">
              <div className="relative aspect-[16/9] rounded-xl overflow-hidden shadow-sm">
                <Image src="/images/chuzenji/hero/goma/lake-winter.jpg" alt={g('dgoma_lake_caption')} fill sizes="(min-width: 768px) 768px, 100vw" className="object-cover" />
              </div>
              <figcaption className="text-xs text-gray-500 mt-2 text-center">{g('dgoma_lake_caption')}</figcaption>
            </figure>
            <div className="bg-white rounded-xl p-6 shadow-sm border-l-4 border-gold space-y-3 text-gray-700 leading-loose">
              <Paragraphs text={g('dgoma_hidden')} />
            </div>
          </section>

          {/* ご利益 */}
          <section>
            <SectionHeading>{g('dgoma_benefits_heading')}</SectionHeading>
            <p className="text-gray-700 leading-loose mb-6">{g('dgoma_benefits_lead')}</p>
            {/* パソコンでの列数：5つまでは横1列、それより多いときは3つずつ（3の倍数）か4つずつ。
                スマホは2列で、数が奇数のときは最後の1つを横いっぱいにして余りを作らない */}
            {(() => {
              const items = benefits.filter(b => b.label)
              const n = items.length
              const smCols = ['', 'sm:grid-cols-1', 'sm:grid-cols-2', 'sm:grid-cols-3', 'sm:grid-cols-4', 'sm:grid-cols-5'][n]
                ?? (n % 3 === 0 && n % 4 !== 0 ? 'sm:grid-cols-3' : 'sm:grid-cols-4')
              return (
                <ul className={`grid grid-cols-2 gap-3 ${smCols}`}>
                  {items.map((b, i) => (
                    <li key={i} className={`bg-white border border-gold/50 rounded-lg py-4 px-2 text-center font-serif text-navy tracking-wider shadow-sm ${n % 2 === 1 && i === n - 1 ? 'col-span-2 sm:col-span-1' : ''}`}>{b.label}</li>
                  ))}
                </ul>
              )
            })()}
            {lines(g('dgoma_ashidome')).length > 0 && (
              <div className="mt-8 rounded-xl p-6 shadow-sm bg-navy text-white border border-gold/40">
                <h3 className="font-serif text-lg text-[#e9cd8c] mb-3">{g('dgoma_ashidome_heading')}</h3>
                <div className="space-y-3 text-white/85 leading-loose">
                  <Paragraphs text={g('dgoma_ashidome')} />
                </div>
              </div>
            )}
            <div className="mt-8 bg-white rounded-xl p-6 shadow-sm">
              <h3 className="font-serif text-lg text-navy mb-3">{g('dgoma_zoyaku_heading')}</h3>
              <div className="space-y-3 text-gray-700 leading-loose">
                <Paragraphs text={g('dgoma_zoyaku')} />
              </div>
            </div>
            <p className="font-serif text-navy text-center leading-loose mt-10 text-lg">
              {lines(g('dgoma_closing')).map((line, i) => <span key={i}>{i > 0 && <br />}{line}</span>)}
            </p>
          </section>

          {/* お申し込み */}
          <section className="bg-navy text-white rounded-2xl p-8 text-center">
            <h2 className="font-serif text-2xl tracking-widest text-[#e9cd8c] mb-4">{g('dgoma_apply_heading')}</h2>
            <p className="text-sm text-white/80 leading-loose mb-8 text-left sm:text-center">{g('dgoma_apply_text')}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                {/* 2つの申込ボタンが同じ金色で見分けにくかったため、元旦特別護摩は朱色にして区別する */}
                <Link href="/annual-events/shogatsu/apply"
                  className="block px-6 py-3 rounded font-medium tracking-wider bg-[#b33a2b] text-white hover:bg-[#c94a3a] transition-colors duration-200">
                  {g('dgoma_cta_ganjitsu')}
                </Link>
                <p className="text-xs text-white/60 mt-2">{g('dgoma_cta_ganjitsu_note')}</p>
              </div>
              <div>
                <Link href="/reserve?type=prayer&purpose=gokigan" className="btn-gold block">{g('dgoma_cta_normal')}</Link>
                <p className="text-xs text-white/60 mt-2">{g('dgoma_cta_normal_note')}</p>
              </div>
            </div>
            <Link href="/prayer" className="inline-block mt-6 text-sm text-gold underline underline-offset-4 hover:text-gold-light">{g('dgoma_to_prayer')}</Link>
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
