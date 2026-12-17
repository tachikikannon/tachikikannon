// 大黒天護摩祈願ページ（/prayer/daikokuten-goma）の文章の既定値と、管理画面の編集項目。
// 公開ページと管理画面（/admin/chuzenji/daikokuten-goma）の両方から使う。
// 管理画面で保存した内容は site_content に入り、保存していない項目はここの既定値が表示される。

const J = (v: unknown) => JSON.stringify(v)

type TextDef = { key: string; label: string; hint?: string; multiline?: boolean; defaultValue: string; defaultValueEn: string; translatable: true }
type ListDef = {
  key: string; label: string; hint?: string; type: 'list'; listFields: { key: string; label: string; multiline?: boolean }[]
  defaultValue: string; defaultValueEn: string; translatable: true
}
export type DgomaField = TextDef | ListDef

const LINES_HINT = '1行ごとに1つの段落として表示されます（Enterで改行）。'

export const DGOMA_FIELDS: DgomaField[] = [
  { key: 'dgoma_title1', label: 'タイトル（1行目）', defaultValue: '波之利大黒天', defaultValueEn: 'Hashiri Daikokuten', translatable: true },
  { key: 'dgoma_title2', label: 'タイトル（2行目）', defaultValue: '護摩祈願', defaultValueEn: 'Goma Fire Prayer', translatable: true },
  { key: 'dgoma_hero_sub', label: 'タイトル下の一文', defaultValue: '福徳を授かり、諸願成就を祈る密教の秘法', defaultValueEn: 'An esoteric Buddhist rite for blessings and the fulfillment of wishes', translatable: true },
  {
    key: 'dgoma_meta_desc', label: '検索結果に表示される説明文', multiline: true, hint: 'Googleなどの検索結果でページ名の下に表示される文章です。',
    defaultValue: '中禅寺 立木観音では、秘仏「波之利大黒天」の御宝前にて大黒天護摩祈願を厳修しております。栃木県内でも数少ない大黒天の護摩で、商売繁盛・開運招福・厄除開運・家内安全などの諸願成就を祈念いたします。',
    defaultValueEn: 'At Chuzenji Tachiki Kannon, the goma fire prayer is performed before the hidden Buddha Hashiri Daikokuten — a Daikokuten goma rare even in Tochigi — for business prosperity, good fortune, protection from misfortune, family safety and more.',
    translatable: true,
  },
  { key: 'dgoma_intro_lead', label: '導入の大きな一文', defaultValue: 'ここ中禅寺でしか、授かれない祈りがあります。', defaultValueEn: 'A prayer you can receive only here at Chuzenji.', translatable: true },
  {
    key: 'dgoma_intro', label: '導入の文章', multiline: true, hint: LINES_HINT,
    defaultValue: [
      '護摩祈祷の御本尊といえば、不動明王が一般的です。',
      'けれども日光山中禅寺では、お祀りする秘仏「波之利大黒天（はしりだいこくてん）」の御宝前で護摩を焚きます。',
      '大黒天に祈る護摩は、栃木県内でも数少ない、大変めずらしい御祈祷です。',
    ].join('\n'),
    defaultValueEn: [
      'Most goma fire rituals are dedicated to Fudo Myoo.',
      'At Nikkozan Chuzenji, however, the goma fire is kindled before the hidden Buddha Hashiri Daikokuten.',
      'A goma dedicated to Daikokuten is a rare prayer, found at only a few temples even in Tochigi.',
    ].join('\n'),
    translatable: true,
  },
  { key: 'dgoma_three_heading', label: '「三つの特別」の見出し', defaultValue: '中禅寺の大黒天護摩、三つの特別', defaultValueEn: 'Three things that make this goma special', translatable: true },
  {
    key: 'dgoma_three', label: '「三つの特別」のカード', type: 'list', hint: '紺色の帯に並ぶカードです。番号の欄に「其の一」などを入れてください。',
    listFields: [{ key: 'num', label: '番号' }, { key: 'title', label: 'タイトル' }, { key: 'text', label: '説明文', multiline: true }],
    defaultValue: J([
      { num: '其の一', title: '不動明王ではなく、大黒天に祈る護摩', text: '多くの寺院で護摩の御本尊とされる不動明王に対し、当山では福徳の尊天・大黒天に祈ります。財福や商売繁盛、開運招福といった「福を増す」願いにふさわしい御祈祷です。' },
      { num: '其の二', title: '日光開山・勝道上人ゆかりの秘仏', text: '御本尊の波之利大黒天は、日光を開いた勝道上人が男体山登拝の折に感得されたと伝わる尊天です。その秘仏の御宝前で、御祈願いたします。' },
      { num: '其の三', title: '中禅寺湖の波の上に現れた福の神', text: '大黒天が中禅寺湖の波の上にお姿を現し、上人の願いを叶えたことから「波之利」の御名が生まれたと伝えられます。その湖のほとりで祈ることができるのは、この場所だけです。' },
    ]),
    defaultValueEn: J([
      { num: '1', title: 'A goma offered to Daikokuten, not Fudo Myoo', text: 'Where most temples offer the goma to Fudo Myoo, here we pray to Daikokuten, the deity of blessings and fortune — a prayer especially suited to wishes for prosperity, business success and good fortune.' },
      { num: '2', title: 'A hidden Buddha linked to the founder of Nikko', text: 'Hashiri Daikokuten is said to have appeared to Shodo Shonin, the founder of Nikko, during his ascent of Mt. Nantai. The prayer is offered before this hidden Buddha.' },
      { num: '3', title: 'The deity who appeared on the waves of Lake Chuzenji', text: 'Daikokuten is said to have appeared on the waves of Lake Chuzenji and granted Shodo Shonin\'s wish — the origin of the name "Hashiri." Only here can you pray on the shore of that very lake.' },
    ]),
    translatable: true,
  },
  { key: 'dgoma_about_goma_heading', label: '「大黒天護摩とは」の見出し', defaultValue: '大黒天護摩とは', defaultValueEn: 'What is the Daikokuten Goma?', translatable: true },
  {
    key: 'dgoma_about_goma', label: '「大黒天護摩とは」の文章', multiline: true, hint: LINES_HINT,
    defaultValue: [
      '護摩祈祷とは、密教に古くから伝わる修法の一つです。',
      '護摩壇に火を焚き、さまざまな供物を捧げることで、皆様の厄難や災難を払い、願いの成就を祈念いたします。',
      '護摩の炎は仏様の智慧を象徴し、人々の迷いや煩悩を焼き清めるという意味が込められています。',
      '一般的な護摩祈祷では不動明王を御本尊とすることが多くありますが、当山では秘仏「波之利大黒天」の御宝前にて護摩祈祷を厳修しております。',
    ].join('\n'),
    defaultValueEn: [
      'The goma fire prayer is one of the oldest rites handed down in esoteric Buddhism.',
      'A fire is kindled on the goma altar and various offerings are made to it, to dispel misfortune and calamity and pray for the fulfillment of your wishes.',
      'The flames symbolize the wisdom of the Buddha, burning away delusion and worldly desires.',
      'While goma prayers are usually dedicated to Fudo Myoo, at Chuzenji the goma is solemnly performed before the hidden Buddha Hashiri Daikokuten.',
    ].join('\n'),
    translatable: true,
  },
  { key: 'dgoma_fire_caption', label: '護摩の写真の説明（写真の下）', defaultValue: '護摩壇に燃え上がる智慧の炎', defaultValueEn: 'The flames of wisdom rising from the goma altar', translatable: true },
  { key: 'dgoma_about_daikoku_heading', label: '「大黒天とは」の見出し', defaultValue: '大黒天とは', defaultValueEn: 'Who is Daikokuten?', translatable: true },
  {
    key: 'dgoma_about_daikoku', label: '「大黒天とは」の文章', multiline: true, hint: LINES_HINT,
    defaultValue: [
      '大黒天は、古代インドのマハーカーラ（摩訶迦羅）を起源とし、仏教においては仏法を守護する天部の一尊として信仰されてきました。',
      '日本では大国主命の信仰と結びつき、五穀豊穣や財福を司る福の神として、広く親しまれるようになりました。',
      '今日では七福神の一尊として知られ、商売繁盛や開運招福など、さまざまな願いを託されています。',
    ].join('\n'),
    defaultValueEn: [
      'Daikokuten originates from Mahakala of ancient India and has long been revered in Buddhism as one of the heavenly guardians of the Dharma.',
      'In Japan, Daikokuten became associated with the deity Okuninushi and came to be widely loved as a god of good fortune, presiding over abundant harvests and prosperity.',
      'Today Daikokuten is known as one of the Seven Lucky Gods and is entrusted with many wishes, from business prosperity to good fortune.',
    ].join('\n'),
    translatable: true,
  },
  { key: 'dgoma_hidden_heading', label: '「秘仏 波之利大黒天」の見出し', defaultValue: '中禅寺に伝わる秘仏「波之利大黒天」', defaultValueEn: 'Hashiri Daikokuten, the hidden Buddha of Chuzenji', translatable: true },
  {
    key: 'dgoma_hidden', label: '「秘仏 波之利大黒天」の文章', multiline: true, hint: LINES_HINT,
    defaultValue: [
      '当山にお祀りする波之利大黒天は、日光開山・勝道上人が男体山登拝の際に感得されたと伝えられる尊天です。',
      '中禅寺湖の波の上にそのお姿を現し、勝道上人の願いを叶えたことが、その御名の由来とされています。',
      '当山では、この波之利大黒天の御宝前にて、開運招福や商売繁盛、厄除け、家内安全、湖上安全など、皆様の諸願成就を祈念しております。',
    ].join('\n'),
    defaultValueEn: [
      'Hashiri Daikokuten, enshrined at Chuzenji, is said to have appeared to Shodo Shonin, the founder of Nikko, during his ascent of Mt. Nantai.',
      'Daikokuten is said to have appeared on the waves of Lake Chuzenji and granted his wish, which is the origin of the name.',
      'Before Hashiri Daikokuten, we pray for good fortune, business prosperity, protection from misfortune, family safety, safety on the lake, and the fulfillment of every wish.',
    ].join('\n'),
    translatable: true,
  },
  { key: 'dgoma_lake_caption', label: '湖の写真の説明（写真の下）', defaultValue: '男体山と中禅寺湖。波之利大黒天は、この湖の波の上に現れたと伝わります', defaultValueEn: 'Mt. Nantai and Lake Chuzenji, where Hashiri Daikokuten is said to have appeared on the waves', translatable: true },
  { key: 'dgoma_benefits_heading', label: '「ご利益」の見出し', defaultValue: '大黒天護摩のご利益', defaultValueEn: 'Blessings of the Daikokuten Goma', translatable: true },
  { key: 'dgoma_benefits_lead', label: '「ご利益」の説明文', multiline: true, defaultValue: '大黒天は、財福のみならず、人々の暮らしに安寧と福徳をもたらす尊天として信仰されています。', defaultValueEn: 'Daikokuten is revered not only for wealth, but as a deity who brings peace and blessings to daily life.', translatable: true },
  {
    key: 'dgoma_benefits', label: 'ご利益の一覧', type: 'list', hint: 'パソコンでは、8つなら4つずつ、9つなら3つずつ並びます。',
    listFields: [{ key: 'label', label: 'ご利益' }],
    defaultValue: J(['足止', '商売繁盛', '財福招来', '開運招福', '五穀豊穣', '家内安全', '厄除開運', '身体健全', '心願成就'].map(label => ({ label }))),
    defaultValueEn: J(['Ashidome (stopping misfortune, keeping fortune)', 'Business prosperity', 'Wealth and fortune', 'Good luck', 'Abundant harvests', 'Family safety', 'Protection from misfortune', 'Good health', 'Fulfillment of wishes'].map(label => ({ label }))),
    translatable: true,
  },
  { key: 'dgoma_ashidome_heading', label: '「足止」のご利益の見出し', defaultValue: '大黒天ならではのご利益「足止（あしどめ）」', defaultValueEn: 'Ashidome: a blessing unique to Daikokuten', translatable: true },
  {
    key: 'dgoma_ashidome', label: '「足止」のご利益の説明', multiline: true, hint: LINES_HINT,
    defaultValue: [
      '波之利大黒天は、「足止（あしどめ）」の守護天として篤く信仰されています。足止には、二つのご利益があります。',
      'ひとつは、悪いものの足を止めるご利益。病気や過ち事（あやまちごと）の足を止め、忍び寄る病や、暮らしのつまずきとなる過ちを、その手前で食い止めてくださいます。',
      'もうひとつは、良いものの足を留めるご利益。商いではお客様の足を留めて商売繁盛へ、ご家庭や人とのお付き合いでは、大切なご縁が離れていかないよう繋ぎ留めてくださいます。',
      '悪いものは寄せつけず、良いものは逃さない。福を招くだけでなく、授かった福とご縁を守り留める。それが、大黒天ならではのご利益です。',
      'そのお姿を拝した者はいないと伝わる秘仏でありながら、霊験を慕って参拝される崇敬者が今も絶えません。',
    ].join('\n'),
    defaultValueEn: [
      'Hashiri Daikokuten is deeply revered as a guardian of ashidome, literally "stopping the feet." Ashidome brings two kinds of blessing.',
      'The first stops what is bad in its tracks: illness and missteps are halted before they reach you, keeping creeping sickness and life\'s stumbles at bay.',
      'The second keeps what is good from slipping away: in business, it keeps customers coming; in the home and in relationships, it holds precious bonds close.',
      'Keeping misfortune away and good fortune close. Not only inviting blessings, but protecting the blessings and bonds you have received: this is a blessing unique to Daikokuten.',
      'Though it is said that no one has ever seen this hidden Buddha, worshippers devoted to its blessings never cease to visit.',
    ].join('\n'),
    translatable: true,
  },
  { key: 'dgoma_zoyaku_heading', label: '「増益法」の見出し', defaultValue: '福徳を増す「増益法（ぞうやくほう）」', defaultValueEn: 'Zoyaku-ho: the rite for increasing blessings', translatable: true },
  {
    key: 'dgoma_zoyaku', label: '「増益法」の文章', multiline: true, hint: LINES_HINT,
    defaultValue: [
      '密教には、幸福や福徳が増すことを祈る「増益法」という修法が伝えられています。',
      '大黒天への祈りを通じて、心豊かで健やかな日々を過ごせるよう、さまざまな願いの成就を祈念いたします。',
    ].join('\n'),
    defaultValueEn: [
      'Esoteric Buddhism hands down a rite called zoyaku-ho, performed to increase happiness and blessings.',
      'Through prayer to Daikokuten, we pray for the fulfillment of your wishes, so that your days may be rich in spirit and good health.',
    ].join('\n'),
    translatable: true,
  },
  {
    key: 'dgoma_closing', label: '結びの文', multiline: true, hint: '改行した位置で、そのまま改行して表示されます。',
    defaultValue: '皆様の日々が安らかで、福徳に満ちたものとなりますよう、\n心を込めて御祈願申し上げます。',
    defaultValueEn: 'We offer our prayers with all our hearts that your days may be peaceful and full of blessings.',
    translatable: true,
  },
  { key: 'dgoma_apply_heading', label: '「お申し込み」の見出し', defaultValue: 'お申し込み', defaultValueEn: 'How to Apply', translatable: true },
  {
    key: 'dgoma_apply_text', label: '「お申し込み」の説明文', multiline: true,
    defaultValue: '御祈願は予約制です。御祈願時間・御祈願料（御札の大きさ）は御祈願ページをご覧ください。ご参列いただけない場合は、御祈願後に御札を郵送することもできます。',
    defaultValueEn: 'Prayer services are by reservation. Please see the Prayer Services page for times and offerings (ofuda sizes). If you cannot attend, the ofuda can be mailed to you after the prayer.',
    translatable: true,
  },
  { key: 'dgoma_cta_ganjitsu', label: '申込ボタン①の文字（元旦特別護摩の申込フォームへ）', defaultValue: '元旦特別護摩を申し込む', defaultValueEn: "Apply for the New Year's Day Goma", translatable: true },
  { key: 'dgoma_cta_ganjitsu_note', label: '申込ボタン①の下の補足', defaultValue: '1月1日の元旦特別護摩祈祷', defaultValueEn: 'Special goma on January 1', translatable: true },
  { key: 'dgoma_cta_normal', label: '申込ボタン②の文字（御祈願の予約フォームへ）', defaultValue: '波之利大黒天護摩を申し込む', defaultValueEn: 'Apply for the Daikokuten Goma', translatable: true },
  { key: 'dgoma_cta_normal_note', label: '申込ボタン②の下の補足', defaultValue: '通年の御祈願（予約制）', defaultValueEn: 'Year-round prayer service (by reservation)', translatable: true },
  { key: 'dgoma_to_prayer', label: '御祈願ページへのリンクの文字', defaultValue: '御祈願時間・御祈願料を見る', defaultValueEn: 'See prayer times and offerings', translatable: true },
]

// 公開ページ用：日本語と英語（キー_en）の既定値をまとめたもの
export const DGOMA_DEFAULTS: Record<string, string> = Object.fromEntries(
  DGOMA_FIELDS.flatMap(f => [[f.key, f.defaultValue], [`${f.key}_en`, f.defaultValueEn]]),
)
