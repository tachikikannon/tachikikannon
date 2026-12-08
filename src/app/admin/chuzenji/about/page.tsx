'use client'
import SectionEditor from '@/components/admin/SectionEditor'

const FIELDS = [
  { key: 'about_subtitle',   label: '見出し（ヒーロー・本文共通）', defaultValue: '拝観時間・拝観料', translatable: true },
  { key: 'about_hours_note', label: '「拝観時間」欄の表示文', defaultValue: '季節により異なります（下記参照）', translatable: true },
  { key: 'about_holiday',    label: '定休日', defaultValue: '年中無休', translatable: true },
  { key: 'about_fee_adult',      label: '大人 拝観料',      defaultValue: '500円', translatable: true },
  { key: 'about_fee_child',      label: '子供 拝観料',      defaultValue: '200円', translatable: true },
  { key: 'about_fee_group_adult', label: '大人 団体料金（20名様以上）', defaultValue: '450円', translatable: true },
  { key: 'about_fee_group_child', label: '子供 団体料金（20名様以上）', defaultValue: '180円', translatable: true },
  { key: 'about_parking', label: '駐車場', multiline: true, defaultValue: '無料駐車場有（予約不可）\n※満車の時はお近くに有料駐車場をご利用ください。', translatable: true },
  { key: 'about_hours_peak',     label: '4月〜10月 拝観時間', hint: 'この時間に合わせて、お問い合わせの受付時間・御朱印・写経/写仏・よくある質問・自動返信メールも月ごとに自動で切り替わります。「午前8時〜午後5時」または「8:00〜17:00」の形で入力してください。', defaultValue: '午前8時〜午後5時', translatable: true },
  { key: 'about_hours_shoulder', label: '11月・3月 拝観時間', defaultValue: '午前8時〜午後4時', translatable: true },
  { key: 'about_hours_winter',   label: '12月〜2月 拝観時間', defaultValue: '午前8時30分〜午後3時30分', translatable: true },
  { key: 'about_grounds_teaser_title', label: '「境内のご案内」誘導カード見出し', defaultValue: '境内のご案内', translatable: true },
  { key: 'about_grounds_teaser_desc',  label: '「境内のご案内」誘導カード説明文', multiline: true, defaultValue: '山門・観音堂・鐘楼・札所・天堂・愛染堂・延命水など、境内各所の見どころをご紹介しています。', translatable: true, defaultValueEn: 'Discover highlights throughout the grounds, including the Sanmon Gate, Kannon Hall, bell tower, pilgrimage hall, Tendo Hall, Aizen Hall, and the Enmei-sui spring water.' },
] as const

export default function AdminChuzenjAbout() {
  return <SectionEditor title="拝観案内（拝観時間・拝観料）" href="/about" fields={FIELDS as never} />
}
