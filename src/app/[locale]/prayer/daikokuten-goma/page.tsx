export const revalidate = 3600

import type { Metadata } from 'next'
import { buildAlternates } from '@/lib/seo'
import Image from '@/components/SafeImage'
import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import Header from '@/components/Header'
import Footer from '@/components/Footer'

// 大黒天護摩祈願の詳しい案内ページ（/prayer/daikokuten-goma）。
// トップの「大黒天護摩ヒーロー」の「大黒天護摩について」ボタンと、御祈願ページの護摩の欄からリンクしている。

const PATH = '/prayer/daikokuten-goma'

const T = {
  ja: {
    metaTitle: '波之利大黒天護摩祈願',
    metaDesc: '中禅寺 立木観音では、秘仏「波之利大黒天」の御宝前にて大黒天護摩祈願を厳修しております。栃木県内でも数少ない大黒天の護摩で、商売繁盛・開運招福・厄除開運・家内安全などの諸願成就を祈念いたします。',
    breadcrumbPrayer: '御祈願',
    eyebrow: 'Hashiri Daikokuten Goma',
    title1: '波之利大黒天',
    title2: '護摩祈願',
    heroSub: '福徳を授かり、諸願成就を祈る密教の秘法',
    introLead: 'ここ中禅寺でしか、授かれない祈りがあります。',
    intro: [
      '護摩祈祷の御本尊といえば、不動明王が一般的です。',
      'けれども日光山中禅寺では、湖畔にお祀りする秘仏「波之利大黒天（はしりだいこくてん）」の御宝前で護摩を焚きます。',
      '大黒天に祈る護摩は、栃木県内でも数少ない、大変めずらしい御祈祷です。',
    ],
    threeHeading: '中禅寺の大黒天護摩、三つの特別',
    three: [
      {
        num: '一',
        title: '不動明王ではなく、大黒天に祈る護摩',
        text: '多くの寺院で護摩の御本尊とされる不動明王に対し、当山では福徳の尊天・大黒天に祈ります。財福や商売繁盛、開運招福といった「福を増す」願いにふさわしい御祈祷です。',
      },
      {
        num: '二',
        title: '日光開山・勝道上人ゆかりの秘仏',
        text: '御本尊の波之利大黒天は、日光を開いた勝道上人が男体山登拝の折に感得されたと伝わる尊天です。その秘仏の御宝前で、御祈願いたします。',
      },
      {
        num: '三',
        title: '中禅寺湖の波の上に現れた福の神',
        text: '大黒天が中禅寺湖の波の上にお姿を現し、上人の願いを叶えたことから「波之利」の御名が生まれたと伝えられます。その湖のほとりで祈ることができるのは、この場所だけです。',
      },
    ],
    aboutGomaHeading: '大黒天護摩とは',
    aboutGoma: [
      '護摩祈祷とは、密教に古くから伝わる修法の一つです。',
      '護摩壇に火を焚き、さまざまな供物を捧げることで、皆様の厄難や災難を払い、願いの成就を祈念いたします。',
      '護摩の炎は仏様の智慧を象徴し、人々の迷いや煩悩を焼き清めるという意味が込められています。',
      '一般的な護摩祈祷では不動明王を御本尊とすることが多くありますが、当山では秘仏「波之利大黒天」の御宝前にて護摩祈祷を厳修しております。',
    ],
    fireCaption: '護摩壇に燃え上がる智慧の炎',
    aboutDaikokuHeading: '大黒天とは',
    aboutDaikoku: [
      '大黒天は、古代インドのマハーカーラ（摩訶迦羅）を起源とし、仏教においては仏法を守護する天部の一尊として信仰されてきました。',
      '日本では大国主命の信仰と結びつき、五穀豊穣や財福を司る福の神として、広く親しまれるようになりました。',
      '今日では七福神の一尊として知られ、商売繁盛や開運招福など、さまざまな願いを託されています。',
    ],
    hiddenHeading: '中禅寺に伝わる秘仏「波之利大黒天」',
    hidden: [
      '当山にお祀りする波之利大黒天は、日光開山・勝道上人が男体山登拝の際に感得されたと伝えられる尊天です。',
      '中禅寺湖の波の上にそのお姿を現し、勝道上人の願いを叶えたことが、その御名の由来とされています。',
      '当山では、この波之利大黒天の御宝前にて、開運招福や商売繁盛、厄除け、家内安全、湖上安全など、皆様の諸願成就を祈念しております。',
    ],
    lakeCaption: '男体山と中禅寺湖。波之利大黒天は、この湖の波の上に現れたと伝わります',
    benefitsHeading: '大黒天護摩のご利益',
    benefitsLead: '大黒天は、財福のみならず、人々の暮らしに安寧と福徳をもたらす尊天として信仰されています。',
    benefits: ['商売繁盛', '財福招来', '開運招福', '五穀豊穣', '家内安全', '厄除開運', '身体健全', '心願成就'],
    zoyakuHeading: '福徳を増す「増益法（ぞうやくほう）」',
    zoyaku: [
      '密教には、幸福や福徳が増すことを祈る「増益法」という修法が伝えられています。',
      '大黒天への祈りを通じて、心豊かで健やかな日々を過ごせるよう、さまざまな願いの成就を祈念いたします。',
    ],
    closing: ['皆様の日々が安らかで、福徳に満ちたものとなりますよう、', '心を込めて御祈願申し上げます。'],
    applyHeading: 'お申し込み',
    applyText: '御祈願は予約制です。御祈願時間・御祈願料（御札の大きさ）は御祈願ページをご覧ください。ご参列いただけない場合は、御祈願後に御札を郵送することもできます。',
    ctaGanjitsu: '元旦特別護摩を申し込む',
    ctaGanjitsuNote: '1月1日の元旦特別護摩祈祷',
    ctaNormal: '波之利大黒天護摩を申し込む',
    ctaNormalNote: '通年の御祈願（予約制）',
    toPrayer: '御祈願時間・御祈願料を見る',
  },
  en: {
    metaTitle: 'Hashiri Daikokuten Goma Fire Prayer',
    metaDesc: 'At Chuzenji Tachiki Kannon, the goma fire prayer is performed before the hidden Buddha Hashiri Daikokuten — a Daikokuten goma rare even in Tochigi — for business prosperity, good fortune, protection from misfortune, family safety and more.',
    breadcrumbPrayer: 'Prayer Services',
    eyebrow: 'Hashiri Daikokuten Goma',
    title1: 'Hashiri Daikokuten',
    title2: 'Goma Fire Prayer',
    heroSub: 'An esoteric Buddhist rite for blessings and the fulfillment of wishes',
    introLead: 'A prayer you can receive only here at Chuzenji.',
    intro: [
      'Most goma fire rituals are dedicated to Fudo Myoo.',
      'At Nikkozan Chuzenji, however, the goma fire is kindled before the hidden Buddha Hashiri Daikokuten, enshrined on the shore of the lake.',
      'A goma dedicated to Daikokuten is a rare prayer, found at only a few temples even in Tochigi.',
    ],
    threeHeading: 'Three things that make this goma special',
    three: [
      {
        num: '1',
        title: 'A goma offered to Daikokuten, not Fudo Myoo',
        text: 'Where most temples offer the goma to Fudo Myoo, here we pray to Daikokuten, the deity of blessings and fortune — a prayer especially suited to wishes for prosperity, business success and good fortune.',
      },
      {
        num: '2',
        title: 'A hidden Buddha linked to the founder of Nikko',
        text: 'Hashiri Daikokuten is said to have appeared to Shodo Shonin, the founder of Nikko, during his ascent of Mt. Nantai. The prayer is offered before this hidden Buddha.',
      },
      {
        num: '3',
        title: 'The deity who appeared on the waves of Lake Chuzenji',
        text: 'Daikokuten is said to have appeared on the waves of Lake Chuzenji and granted Shodo Shonin\'s wish — the origin of the name "Hashiri." Only here can you pray on the shore of that very lake.',
      },
    ],
    aboutGomaHeading: 'What is the Daikokuten Goma?',
    aboutGoma: [
      'The goma fire prayer is one of the oldest rites handed down in esoteric Buddhism.',
      'A fire is kindled on the goma altar and various offerings are made to it, to dispel misfortune and calamity and pray for the fulfillment of your wishes.',
      'The flames symbolize the wisdom of the Buddha, burning away delusion and worldly desires.',
      'While goma prayers are usually dedicated to Fudo Myoo, at Chuzenji the goma is solemnly performed before the hidden Buddha Hashiri Daikokuten.',
    ],
    fireCaption: 'The flames of wisdom rising from the goma altar',
    aboutDaikokuHeading: 'Who is Daikokuten?',
    aboutDaikoku: [
      'Daikokuten originates from Mahakala of ancient India and has long been revered in Buddhism as one of the heavenly guardians of the Dharma.',
      'In Japan, Daikokuten became associated with the deity Okuninushi and came to be widely loved as a god of good fortune, presiding over abundant harvests and prosperity.',
      'Today Daikokuten is known as one of the Seven Lucky Gods and is entrusted with many wishes, from business prosperity to good fortune.',
    ],
    hiddenHeading: 'Hashiri Daikokuten, the hidden Buddha of Chuzenji',
    hidden: [
      'Hashiri Daikokuten, enshrined at Chuzenji, is said to have appeared to Shodo Shonin, the founder of Nikko, during his ascent of Mt. Nantai.',
      'Daikokuten is said to have appeared on the waves of Lake Chuzenji and granted his wish, which is the origin of the name.',
      'Before Hashiri Daikokuten, we pray for good fortune, business prosperity, protection from misfortune, family safety, safety on the lake, and the fulfillment of every wish.',
    ],
    lakeCaption: 'Mt. Nantai and Lake Chuzenji, where Hashiri Daikokuten is said to have appeared on the waves',
    benefitsHeading: 'Blessings of the Daikokuten Goma',
    benefitsLead: 'Daikokuten is revered not only for wealth, but as a deity who brings peace and blessings to daily life.',
    benefits: ['Business prosperity', 'Wealth and fortune', 'Good luck', 'Abundant harvests', 'Family safety', 'Protection from misfortune', 'Good health', 'Fulfillment of wishes'],
    zoyakuHeading: 'Zoyaku-ho: the rite for increasing blessings',
    zoyaku: [
      'Esoteric Buddhism hands down a rite called zoyaku-ho, performed to increase happiness and blessings.',
      'Through prayer to Daikokuten, we pray for the fulfillment of your wishes, so that your days may be rich in spirit and good health.',
    ],
    closing: ['We offer our prayers with all our hearts that your days may be peaceful and full of blessings.'],
    applyHeading: 'How to Apply',
    applyText: 'Prayer services are by reservation. Please see the Prayer Services page for times and offerings (ofuda sizes). If you cannot attend, the ofuda can be mailed to you after the prayer.',
    ctaGanjitsu: "Apply for the New Year's Day Goma",
    ctaGanjitsuNote: "Special goma on January 1",
    ctaNormal: 'Apply for the Daikokuten Goma',
    ctaNormalNote: 'Year-round prayer service (by reservation)',
    toPrayer: 'See prayer times and offerings',
  },
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  const t = locale === 'en' ? T.en : T.ja
  return {
    title: t.metaTitle,
    description: t.metaDesc,
    alternates: buildAlternates(locale, PATH),
  }
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="text-xl md:text-2xl font-serif text-navy mb-5 pl-3 border-l-4 border-gold">{children}</h2>
}

export default async function DaikokutenGomaPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = locale === 'en' ? T.en : T.ja
  const isJa = locale !== 'en'
  const tc = await getTranslations('common')

  return (
    <>
      <Header />
      <main className="pt-16 bg-cream">
        <div className="bg-cream-alt px-4 py-2 text-xs text-gray-400">
          <div className="max-w-4xl mx-auto">
            <Link href="/">{tc('breadcrumbHome')}</Link> &gt; <Link href="/prayer">{t.breadcrumbPrayer}</Link> &gt; {t.metaTitle}
          </div>
        </div>

        {/* ヒーロー */}
        <section className="relative h-[60vh] min-h-[420px] max-h-[640px] overflow-hidden bg-[#0e0b09]">
          <Image src="/images/chuzenji/hero/goma/goma-fire-poster.jpg" alt={t.fireCaption} fill priority sizes="100vw"
            className="object-cover object-[40%_center]" />
          <div className="absolute inset-0 bg-[rgba(10,8,8,0.55)]" />
          <div className="relative z-10 h-full flex flex-col items-center justify-center text-center px-4">
            <p className="text-gold text-xs tracking-[0.3em] mb-4">{t.eyebrow}</p>
            <h1 className="font-serif text-[#e9cd8c] text-4xl md:text-6xl leading-tight tracking-widest">
              {t.title1}<br />{t.title2}
            </h1>
            <p className="text-white/80 text-sm md:text-base mt-5 font-serif tracking-wider">{t.heroSub}</p>
          </div>
        </section>

        {/* 導入 */}
        <section className="max-w-3xl mx-auto px-4 pt-16 pb-12 text-center">
          <p className="font-serif text-2xl md:text-3xl text-navy leading-relaxed tracking-wide">{t.introLead}</p>
          <div className="w-12 h-0.5 bg-gold mx-auto my-8" />
          <div className="space-y-3 text-gray-700 leading-loose">
            {t.intro.map(p => <p key={p}>{p}</p>)}
          </div>
        </section>

        {/* 三つの特別 */}
        <section className="bg-navy text-white py-16">
          <div className="max-w-5xl mx-auto px-4">
            <h2 className="font-serif text-2xl md:text-3xl text-center tracking-widest text-[#e9cd8c] mb-10">{t.threeHeading}</h2>
            <div className="grid gap-6 md:grid-cols-3">
              {t.three.map(item => (
                <div key={item.num} className="border border-gold/40 rounded-lg p-6 bg-white/5">
                  <p className="font-serif text-3xl text-gold mb-3">{isJa ? `其の${item.num}` : item.num}</p>
                  <h3 className="font-serif text-lg leading-snug mb-3">{item.title}</h3>
                  <p className="text-sm text-white/80 leading-loose">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="max-w-3xl mx-auto px-4 py-16 space-y-16">
          {/* 大黒天護摩とは */}
          <section>
            <SectionHeading>{t.aboutGomaHeading}</SectionHeading>
            <figure className="mb-6">
              <div className="relative aspect-[16/9] rounded-xl overflow-hidden shadow-sm">
                <Image src="/images/chuzenji/hero/goma/goma-fire-poster.jpg" alt={t.fireCaption} fill sizes="(min-width: 768px) 768px, 100vw" className="object-cover" />
              </div>
              <figcaption className="text-xs text-gray-500 mt-2 text-center">{t.fireCaption}</figcaption>
            </figure>
            <div className="bg-white rounded-xl p-6 shadow-sm space-y-3 text-gray-700 leading-loose">
              {t.aboutGoma.map(p => <p key={p}>{p}</p>)}
            </div>
          </section>

          {/* 大黒天とは */}
          <section>
            <SectionHeading>{t.aboutDaikokuHeading}</SectionHeading>
            <div className="bg-white rounded-xl p-6 shadow-sm space-y-3 text-gray-700 leading-loose">
              {t.aboutDaikoku.map(p => <p key={p}>{p}</p>)}
            </div>
          </section>

          {/* 秘仏 波之利大黒天 */}
          <section>
            <SectionHeading>{t.hiddenHeading}</SectionHeading>
            <figure className="mb-6">
              <div className="relative aspect-[16/9] rounded-xl overflow-hidden shadow-sm">
                <Image src="/images/chuzenji/hero/goma/lake-winter.jpg" alt={t.lakeCaption} fill sizes="(min-width: 768px) 768px, 100vw" className="object-cover" />
              </div>
              <figcaption className="text-xs text-gray-500 mt-2 text-center">{t.lakeCaption}</figcaption>
            </figure>
            <div className="bg-white rounded-xl p-6 shadow-sm border-l-4 border-gold space-y-3 text-gray-700 leading-loose">
              {t.hidden.map(p => <p key={p}>{p}</p>)}
            </div>
          </section>

          {/* ご利益 */}
          <section>
            <SectionHeading>{t.benefitsHeading}</SectionHeading>
            <p className="text-gray-700 leading-loose mb-6">{t.benefitsLead}</p>
            <ul className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {t.benefits.map(b => (
                <li key={b} className="bg-white border border-gold/50 rounded-lg py-4 px-2 text-center font-serif text-navy tracking-wider shadow-sm">{b}</li>
              ))}
            </ul>
            <div className="mt-8 bg-white rounded-xl p-6 shadow-sm">
              <h3 className="font-serif text-lg text-navy mb-3">{t.zoyakuHeading}</h3>
              <div className="space-y-3 text-gray-700 leading-loose">
                {t.zoyaku.map(p => <p key={p}>{p}</p>)}
              </div>
            </div>
            <p className="font-serif text-navy text-center leading-loose mt-10 text-lg">{t.closing.map((line, i) => <span key={line}>{i > 0 && <br />}{line}</span>)}</p>
          </section>

          {/* お申し込み */}
          <section className="bg-navy text-white rounded-2xl p-8 text-center">
            <h2 className="font-serif text-2xl tracking-widest text-[#e9cd8c] mb-4">{t.applyHeading}</h2>
            <p className="text-sm text-white/80 leading-loose mb-8 text-left sm:text-center">{t.applyText}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Link href="/annual-events/shogatsu/apply" className="btn-gold block">{t.ctaGanjitsu}</Link>
                <p className="text-xs text-white/60 mt-2">{t.ctaGanjitsuNote}</p>
              </div>
              <div>
                <Link href="/reserve?type=prayer&purpose=gokigan" className="btn-gold block">{t.ctaNormal}</Link>
                <p className="text-xs text-white/60 mt-2">{t.ctaNormalNote}</p>
              </div>
            </div>
            <Link href="/prayer" className="inline-block mt-6 text-sm text-gold underline underline-offset-4 hover:text-gold-light">{t.toPrayer}</Link>
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
