// 護摩祈願のお願い事（願意）。通常の護摩（/reserve）・元旦特別護摩・船禅頂・観音講・御祈願の代金引換の申込フォームで共通。
// 値は日本語のまま保存し、英語フォームでは英訳を併記する。
export const GOMA_WISHES: [string, string][] = [
  ['身体健全', 'Good health'], ['家内安全', 'Family safety'], ['商売繫盛', 'Business prosperity'],
  ['心願成就', 'Fulfillment of wishes'], ['無病息災', 'Freedom from illness'], ['交通安全', 'Traffic safety'],
  ['病気平癒', 'Recovery from illness'], ['事業成就', 'Business success'], ['金運', 'Financial fortune'],
  ['諸魔退散', 'Warding off evil'], ['先祖供養', 'Memorial for ancestors'], ['開運', 'Good fortune'],
  ['厄除け', 'Protection from misfortune'], ['良縁成就', 'Good relationships / marriage'], ['災難除け', 'Protection from disaster'],
  ['方位除け', 'Protection from unlucky directions'], ['合格祈願', 'Passing exams'], ['従業員安全', 'Employee safety'],
  ['学業成就', 'Academic success'], ['星除け', 'Protection from unlucky stars'], ['就職成就', 'Finding employment'],
  ['安産', 'Safe childbirth'], ['足止', 'Keeping loved ones close'], ['子授け', 'Blessing of a child'],
  ['社内安全', 'Workplace safety'], ['家業繁栄', 'Family business prosperity'], ['子宝祈願', 'Prayer for children'],
  ['必勝祈願', 'Victory'], ['大学合格祈願', 'University admission'], ['御礼', 'Gratitude'],
  ['天下泰平', 'Peace in the world'], ['満願御礼', 'Gratitude for fulfilled wishes'], ['海上安全', 'Safety at sea'],
  ['大漁満足', 'Bountiful catch'],
]

export function gomaWishLabel(wish: string, locale: string): string {
  if (locale === 'ja') return wish
  const en = GOMA_WISHES.find(([w]) => w === wish)?.[1]
  return en ? `${en}（${wish}）` : wish
}
