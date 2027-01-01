import type { ReservationType } from '@/types'

// 予約の色分け。管理画面とGoogleカレンダー「ご予約」で、同じ分け方・同じ色を使う。
// 名前はカレンダーの「イベントラベル」と同じにすること（名前で探してラベルを付けるため）。
// カレンダー側（ご予約の設定 > イベントラベル）で色を変えたときは、ここの色も合わせる。
export const RESERVATION_LABELS = {
  '一般祈祷':             { background: '#33b679', text: '#ffffff' }, // セージ
  '一般念珠':             { background: '#f09300', text: '#ffffff' }, // マンゴー
  '写経写仏体験':         { background: '#7986cb', text: '#ffffff' }, // ラベンダー
  '坐禅':                 { background: '#ad1457', text: '#ffffff' }, // ワイン
  'リッツ':               { background: '#d50000', text: '#ffffff' }, // トマト
  'サンクチュアリコート': { background: '#f6bf26', text: '#ffffff' }, // バナナ
  '団体予約':             { background: '#616161', text: '#ffffff' }, // グラファイト
  '業者アクティビティー': { background: '#9e69af', text: '#ffffff' }, // アメジスト
} as const

// 予約ではない、カレンダーに手で入れる予定のラベル
export const OTHER_EVENT_LABELS: Record<string, { background: string; text: string }> = {
  '行事関係': { background: '#795548', text: '#ffffff' }, // ココア
  '会議':     { background: '#8e24aa', text: '#ffffff' }, // ブドウ（グレープ）
  'その他':   { background: '#039be5', text: '#ffffff' }, // ピーコック
}

// 体験・祈祷を伴わない、参拝だけの予定に使うラベル（色は予約と共通）
export const VISIT_LABELS: Record<string, { background: string; text: string }> = {
  '団体予約': RESERVATION_LABELS['団体予約'],
  'サンクチュアリコート': RESERVATION_LABELS['サンクチュアリコート'],
}

export type ReservationLabelName = keyof typeof RESERVATION_LABELS

const TYPE_LABEL_NAMES: Record<ReservationType, ReservationLabelName> = {
  prayer: '一般祈祷', jyuzu: '一般念珠', shakyou: '写経写仏体験', shabutu: '写経写仏体験', zazen: '坐禅',
}

export function reservationLabelName(
  r: { type: ReservationType; name: string }, categoryName: string | null | undefined,
): ReservationLabelName {
  const category = categoryName ?? ''
  // 誰からの予約かを、内容（護摩・念珠など）より優先する。
  // 「団体予約」は参拝だけの団体に使うため、体験・祈願をする団体は内容のラベルにする
  if (category.includes('リッツ') || r.name.includes('リッツ')) return 'リッツ'
  if (category.includes('サンクチュアリ') || r.name.includes('サンクチュアリ')) return 'サンクチュアリコート'
  if (category.includes('JTB') || category.includes('業者')) return '業者アクティビティー'
  return TYPE_LABEL_NAMES[r.type]
}
