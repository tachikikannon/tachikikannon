import Image from '@/components/SafeImage'
import { Link } from '@/i18n/navigation'
import { isOptimizableImage } from '@/lib/optimizableImage'

interface EventBanner {
  image: string
  href: string
  caption: string
  subcaption?: string
}

// トップページ「お知らせ」の上に表示する、期間限定のお知らせバナー一覧。
// 横長バナーに写真とキャプションを重ね、クリックでリンク先へ遷移する。
// 画像は横幅いっぱいに表示し、縦幅は画像本来の縦横比で自動的に決まる（切り抜かない）。
// 管理画面（/admin/chuzenji/events-banner）でバナーごとに公開・非公開を切り替えられる。
export default function EventBanners({ banners }: { banners: EventBanner[] }) {
  if (!banners.length) return null

  return (
    <div className="space-y-4">
      {banners.map((banner, i) => (
        <Link
          key={i}
          href={banner.href}
          className="relative block rounded-lg overflow-hidden shadow-sm group"
        >
          {isOptimizableImage(banner.image) ? (
            // 管理画面でどんな比率の画像が登録されても切れないよう、width/heightは0にして
            // CSSで横幅100%・縦幅autoにする（読み込み後に画像本来の比率で高さが決まる）。
            <Image
              src={banner.image}
              alt={banner.caption}
              width={0}
              height={0}
              sizes="(min-width: 1024px) 1024px, 100vw"
              className="block w-full h-auto group-hover:scale-105 transition-transform duration-500"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={banner.image}
              alt={banner.caption}
              className="block w-full h-auto group-hover:scale-105 transition-transform duration-500"
            />
          )}
          {/* 見出し・日付が空のとき（文字入りのバナー画像そのものを見せたいとき）は、
              画像を暗くするグラデーションも重ねず、画像をそのまま表示する。 */}
          {(banner.caption || banner.subcaption) && (
            <>
              <div className="absolute inset-0 bg-gradient-to-t from-navy/80 via-navy/20 to-transparent" />
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                {banner.caption && (
                  <p className="font-serif text-lg sm:text-2xl text-white tracking-wide" style={{ textShadow: '0 2px 8px rgba(0,0,0,0.4)' }}>
                    {banner.caption}
                  </p>
                )}
                {banner.subcaption && (
                  <p className="text-sm sm:text-base text-gold-light mt-1.5" style={{ textShadow: '0 2px 8px rgba(0,0,0,0.4)' }}>
                    {banner.subcaption}
                  </p>
                )}
              </div>
            </>
          )}
        </Link>
      ))}
    </div>
  )
}
