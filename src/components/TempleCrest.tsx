// 寺紋だけを1色で表示する（背景は透明）。色は className の bg-* 、大きさは w-* h-* で指定する。
// 元画像は紋が中央の約46%にあるため、マスクを拡大して枠いっぱいに紋が収まるようにしている。
const CREST_SRC = '/images/chuzenji/common/jimon-navy-mask.png'

export default function TempleCrest({ className = '' }: { className?: string }) {
  const mask = { image: `url(${CREST_SRC})`, size: '216%' }
  return (
    <div
      role="img"
      aria-label="寺紋"
      className={className}
      style={{
        WebkitMaskImage: mask.image, maskImage: mask.image,
        WebkitMaskSize: mask.size, maskSize: mask.size,
        WebkitMaskPosition: 'center', maskPosition: 'center',
        WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
      }}
    />
  )
}
