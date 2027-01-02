import { MENU_LABELS, MENU_TARGETS } from './constants';
import { ABILITY_KEYS, ABILITY_LABELS, type AbilityKey, type TrainingMenu } from './types';

/**
 * 部費で買う道具・設備と、その効果。
 * 成長・疲労の計算も、画面の説明文も、ここの effect だけから作る（表示と中身を必ず一致させる）。
 */
export interface FacilityEffect {
  /** 能力の伸び。menus / abilities / months を省くと「すべて」 */
  growth?: { menus?: TrainingMenu[]; abilities?: AbilityKey[]; months?: number[]; bonus: number };
  /** 練習でたまる疲労の増減率（-0.25 = 25%減） */
  fatigueGain?: number;
  /** ケガの起こりやすさの増減率 */
  injuryRate?: number;
  /** 投手の疲労回復（休養・日曜）の増加率 */
  pitcherRecovery?: number;
}

export type FacilityCategory = 'ALL' | 'PHYSICAL' | 'TECH' | 'GROUND' | 'CARE' | 'OTHER';

export interface FacilityItem {
  id: string;
  name: string;
  kana: string;
  category: Exclude<FacilityCategory, 'ALL'>;
  price: number;
  monthly?: boolean;
  /** 効果。null はまだゲームに反映できないもの（購入不可） */
  effect: FacilityEffect | null;
  detail: string;
  icon: string;
}

export const FACILITY_ITEMS: readonly FacilityItem[] = [
  {
    id: 'icing',
    name: 'アイシングセット（肩・肘用）',
    kana: 'あいしんぐせっと',
    category: 'CARE',
    price: 45_000,
    effect: { pitcherRecovery: 0.2 },
    detail: '投球練習後および試合登板後のアイシングケアを徹底し、投手の肩・肘の故障リスクを抑えます。',
    icon: '🧊',
  },
  {
    id: 'ladder',
    name: 'アジリティラダー（瞬発力）',
    kana: 'あじりてぃらだー',
    category: 'PHYSICAL',
    price: 30_000,
    effect: { growth: { menus: ['OUTFIELD'], abilities: ['reaction', 'accel'], bonus: 0.15 } },
    detail: '俊敏なフットワークを養い、守備の一歩目の反応速度と盗塁スタートの加速力を高めます。',
    icon: '🪜',
  },
  {
    id: 'dome',
    name: '雨天練習用簡易ドームハウス',
    kana: 'うてんれんしゅうようかんいどーむはうす',
    category: 'GROUND',
    price: 3_200_000,
    effect: { growth: { months: [6, 12, 1, 2], bonus: 0.2 } },
    detail: '全天候型の室内練習スペースを確保し、梅雨や冬場の練習の質を高めます。',
    icon: '🏟️',
  },
  {
    id: 'weight_rack',
    name: 'ウエイトトレーニングラックセット',
    kana: 'うえいととれーにんぐらっくせっと',
    category: 'PHYSICAL',
    price: 850_000,
    effect: { growth: { menus: ['PHYSICAL'], abilities: ['power', 'arm'], bonus: 0.35 } },
    detail: '本格的なフリーウエイト設備を導入し、高校球児の飛距離と強肩を支える筋力を鍛え上げます。',
    icon: '🏋️',
  },
  {
    id: 'black_soil',
    name: '甲陽園黒土ブレンド（補充）',
    kana: 'こうしえんくろつちぶれんど',
    category: 'GROUND',
    price: 600_000,
    effect: { growth: { menus: ['INFIELD'], bonus: 0.2 } },
    detail: '水はけとバウンド安定性に優れた黒土を内野に敷き詰め、実戦さながらのノック環境を作ります。',
    icon: '⛰️',
  },
  {
    id: 'o2_capsule',
    name: '酸素カプセル（高気圧キャビン）',
    kana: 'さんそかぷせる',
    category: 'CARE',
    price: 1_200_000,
    effect: { fatigueGain: -0.25, injuryRate: -0.3 },
    detail: '部室棟に高気圧酸素カプセルを設置し、ハードな練習後の疲労回復を劇的に早めます。',
    icon: '🫧',
  },
  {
    id: 'speed_gun',
    name: 'スピードガン（高精度モデル）',
    kana: 'すぴーどがん',
    category: 'TECH',
    price: 180_000,
    effect: { growth: { menus: ['PITCHING'], bonus: 0.15 } },
    detail: 'ブルペンでの球速と回転感覚を即座にフィードバックし、投球フォーム改善を促します。',
    icon: '🔫',
  },
  {
    id: 'new_bat',
    name: '低反発新基準バット（10本）',
    kana: 'ていはんぱつしんきじゅんばっと',
    category: 'TECH',
    price: 350_000,
    effect: { growth: { menus: ['BATTING'], abilities: ['contact', 'eye'], bonus: 0.25 } },
    detail: '高校野球公式戦の新基準金属バットを揃え、木製に近い芯でのミート技術を徹底的に磨きます。',
    icon: '🏏',
  },
  {
    id: 'night_light',
    name: 'ナイター夜間照明設備',
    kana: 'ないたーやかんしょうめいせつび',
    category: 'GROUND',
    price: 2_500_000,
    effect: { growth: { bonus: 0.2 } },
    detail: '日が短い秋・冬でも夕暮れ後の練習時間を確保し、年間を通じた総合的な成長速度を引き上げます。',
    icon: '💡',
  },
  {
    id: 'protein',
    name: 'プロテイン定期便（ホエイ）',
    kana: 'ぷろていんていきびん',
    category: 'CARE',
    price: 80_000,
    monthly: true,
    effect: { growth: { abilities: ['power', 'speed'], bonus: 0.15 } },
    detail: '練習直後のゴールデンタイムにホエイプロテインを支給し、効率的な体づくりを支えます。',
    icon: '🥤',
  },
  {
    id: 'safety_net',
    name: '防球ネット増設（特大フェンス）',
    kana: 'ぼうきゅうねっとぞうせつ',
    category: 'GROUND',
    price: 450_000,
    effect: { growth: { menus: ['BATTING'], bonus: 0.15 } },
    detail: '校舎や近隣への飛び出しを防ぎ、強打者が思い切り長打を狙える環境を整えます。',
    icon: '🕸️',
  },
  {
    id: 'rotor_machine',
    name: '3ローター変化球マシン',
    kana: 'さんろーたーへんかきゅうましん',
    category: 'TECH',
    price: 1_500_000,
    effect: { growth: { menus: ['BATTING'], abilities: ['power', 'contact'], bonus: 0.3 } },
    detail: '150km/hの剛速球から鋭いスライダー・フォークまで再現する最新鋭マシンを導入します。',
    icon: '⚙️',
  },
  {
    id: 'micro_bus',
    name: '遠征用マイクロバス（中古）',
    kana: 'えんせいようまいくろばす',
    category: 'OTHER',
    price: 1_800_000,
    effect: null,
    detail: '専用マイクロバスを所有し、週末の練習試合や合宿への移動負担と遠征費を大幅に抑えます。',
    icon: '🚌',
  },

  // --- 小さな道具。1つの効き目は小さく、そろえても1つの能力につき +15% まで（tests/facilities.test.ts で確かめる） ---
  {
    id: 'tee_stand',
    name: '置きティースタンド',
    kana: 'おきてぃーすたんど',
    category: 'TECH',
    price: 12_000,
    effect: { growth: { menus: ['BATTING'], abilities: ['contact'], bonus: 0.04 } },
    detail: '止まった球を、ねらった高さで打ちます。スイングの通り道を、1球ずつ確かめられます。',
    icon: '⚾',
  },
  {
    id: 'toss_machine',
    name: '自動トスマシン',
    kana: 'じどうとすましん',
    category: 'TECH',
    price: 68_000,
    effect: { growth: { menus: ['BATTING'], abilities: ['contact', 'eye'], bonus: 0.05 } },
    detail: '球を一定の間隔で上げてくれるので、ひとりでもトス打撃ができます。',
    icon: '🔁',
  },
  {
    id: 'hole_ball',
    name: '穴あき練習ボール（100球）',
    kana: 'あなあきれんしゅうぼーる',
    category: 'TECH',
    price: 15_000,
    effect: { growth: { menus: ['BATTING'], abilities: ['eye'], bonus: 0.04 } },
    detail: '飛びすぎないので、せまい場所でも思いきり打てます。小さくゆれる球で、目も鍛えられます。',
    icon: '🟡',
  },
  {
    id: 'shuttle',
    name: 'シャトル打ちセット',
    kana: 'しゃとるうちせっと',
    category: 'TECH',
    price: 8_000,
    effect: { growth: { menus: ['BATTING'], abilities: ['contact'], bonus: 0.03 } },
    detail: '手もとで失速する羽根を打ちます。体が前に突っこむくせを直すのに向いています。',
    icon: '🏸',
  },
  {
    id: 'mascot_bat',
    name: 'マスコットバット（3本）',
    kana: 'ますこっとばっと',
    category: 'TECH',
    price: 24_000,
    effect: { growth: { menus: ['BATTING'], abilities: ['power'], bonus: 0.05 } },
    detail: '重いバットを全身で振り、打球を遠くへ運ぶ力をつけます。',
    icon: '🏏',
  },
  {
    id: 'tire',
    name: 'タイヤ打ち用タイヤ',
    kana: 'たいやうちようたいや',
    category: 'TECH',
    price: 10_000,
    effect: { growth: { menus: ['BATTING'], abilities: ['power'], bonus: 0.03 } },
    detail: '近くの工場からゆずってもらった古タイヤ。打ちこんで、当たり負けしない手首を作ります。',
    icon: '🛞',
  },
  {
    id: 'swing_meter',
    name: 'スイング測定器',
    kana: 'すいんぐそくていき',
    category: 'TECH',
    price: 38_000,
    effect: { growth: { menus: ['BATTING'], abilities: ['power'], bonus: 0.05 } },
    detail: '素振りの速さが数字で出ます。昨日の自分と競えるので、1本ずつに力が入ります。',
    icon: '📟',
  },
  {
    id: 'bunt_bat',
    name: 'バント練習用バット',
    kana: 'ばんとれんしゅうようばっと',
    category: 'TECH',
    price: 14_000,
    effect: { growth: { menus: ['BUNT', 'BATTING'], abilities: ['bunt'], bonus: 0.12 } },
    detail: '当てる所だけが平らなバット。正しい所に当てないと、球が前に転がりません。',
    icon: '🪵',
  },
  {
    id: 'target_panel',
    name: '制球練習用の的',
    kana: 'せいきゅうれんしゅうようのまと',
    category: 'TECH',
    price: 42_000,
    effect: { growth: { menus: ['PITCHING'], abilities: ['control'], bonus: 0.06 } },
    detail: '9つに分けた的をねらって投げます。低めの角に当たると、いい音がします。',
    icon: '🎯',
  },
  {
    id: 'shadow_stick',
    name: 'シャドーピッチング用スティック',
    kana: 'しゃどーぴっちんぐようすてぃっく',
    category: 'TECH',
    price: 9_000,
    effect: { growth: { menus: ['PITCHING'], abilities: ['form'], bonus: 0.05 } },
    detail: '球を投げずに腕の振りを確かめます。体の順番どおりに振れると、先がきれいにしなります。',
    icon: '🪄',
  },
  {
    id: 'spin_ball',
    name: '回転チェックボール',
    kana: 'かいてんちぇっくぼーる',
    category: 'TECH',
    price: 12_000,
    effect: { growth: { menus: ['PITCHING'], abilities: ['breaking'], bonus: 0.05 } },
    detail: '2色に塗り分けた球で、回転の向きが目で見て分かります。変化球の握りを探すときに役立ちます。',
    icon: '🔵',
  },
  {
    id: 'weight_ball',
    name: '重い練習球（6球）',
    kana: 'おもいれんしゅうきゅう',
    category: 'TECH',
    price: 18_000,
    effect: { growth: { menus: ['PITCHING', 'OUTFIELD'], abilities: ['arm'], bonus: 0.04 } },
    detail: 'ふつうより重い球で、手首の使い方と肩のまわりを鍛えます。投げすぎには注意します。',
    icon: '⚫',
  },
  {
    id: 'portable_mound',
    name: '移動式マウンド',
    kana: 'いどうしきまうんど',
    category: 'GROUND',
    price: 280_000,
    effect: { growth: { menus: ['PITCHING'], abilities: ['control', 'form'], bonus: 0.06 } },
    detail: '雨の日も体育館や軒下で、傾斜のついた所から投げられます。',
    icon: '⛰️',
  },
  {
    id: 'odd_ball',
    name: 'イレギュラーボール',
    kana: 'いれぎゅらーぼーる',
    category: 'TECH',
    price: 6_000,
    effect: { growth: { menus: ['INFIELD'], abilities: ['reaction'], bonus: 0.05 } },
    detail: 'どちらへ跳ねるか分からない、でこぼこの球。最後まで目を離さないくせがつきます。',
    icon: '🟢',
  },
  {
    id: 'flat_glove',
    name: '捕球練習用の板グラブ',
    kana: 'ほきゅうれんしゅうよういたぐらぶ',
    category: 'TECH',
    price: 16_000,
    effect: { growth: { menus: ['INFIELD'], abilities: ['fielding'], bonus: 0.05 } },
    detail: '平らで小さなグラブ。両手で正しく捕らないと、球がこぼれます。',
    icon: '🧤',
  },
  {
    id: 'rebound_net',
    name: 'はね返りネット',
    kana: 'はねかえりねっと',
    category: 'GROUND',
    price: 36_000,
    effect: { growth: { menus: ['INFIELD'], abilities: ['fielding', 'reaction'], bonus: 0.05 } },
    detail: '投げた球が、ゴロになって返ってきます。ひとりでも、捕ってから投げるまでをくり返せます。',
    icon: '🥅',
  },
  {
    id: 'knock_bat',
    name: 'ノックバット',
    kana: 'のっくばっと',
    category: 'TECH',
    price: 15_000,
    effect: { growth: { menus: ['INFIELD', 'OUTFIELD'], abilities: ['judgment'], bonus: 0.04 } },
    detail: '細くて軽い、ノック専用のバット。監督のねらいどおりの打球で、判断の練習ができます。',
    icon: '🏑',
  },
  {
    id: 'catcher_gear',
    name: '捕手用防具（新調）',
    kana: 'ほしゅようぼうぐ',
    category: 'TECH',
    price: 60_000,
    effect: { growth: { menus: ['INFIELD'], abilities: ['lead'], bonus: 0.08 } },
    detail: '体に合ったマスクとプロテクターで、捕手がこわがらずに投手を助けられます。',
    icon: '🛡️',
  },
  {
    id: 'base_set',
    name: '走塁練習用ベースと計測時計',
    kana: 'そうるいれんしゅうようべーす',
    category: 'GROUND',
    price: 22_000,
    effect: { growth: { menus: ['OUTFIELD'], abilities: ['speed', 'accel'], bonus: 0.05 } },
    detail: '塁間のタイムを毎日はかります。ベースの踏み方ひとつで、コンマ1秒ちぢみます。',
    icon: '⏱️',
  },
  {
    id: 'medicine_ball',
    name: 'メディシンボール',
    kana: 'めでぃしんぼーる',
    category: 'PHYSICAL',
    price: 26_000,
    effect: { growth: { menus: ['PHYSICAL'], abilities: ['power'], bonus: 0.05 } },
    detail: '重い球を全身で投げ合います。腰のひねりと、体の芯の強さがつきます。',
    icon: '🏐',
  },
  {
    id: 'rubber_band',
    name: 'ゴムチューブ（人数分）',
    kana: 'ごむちゅーぶ',
    category: 'PHYSICAL',
    price: 18_000,
    effect: { growth: { menus: ['PHYSICAL'], abilities: ['arm'], bonus: 0.03 }, injuryRate: -0.05 },
    detail: '肩とひじの奥の、小さな筋肉を鍛えます。投げる前の準備運動にも使います。',
    icon: '➰',
  },
  {
    id: 'hand_grip',
    name: 'ハンドグリップ（人数分）',
    kana: 'はんどぐりっぷ',
    category: 'PHYSICAL',
    price: 12_000,
    effect: { growth: { menus: ['PHYSICAL'], abilities: ['power'], bonus: 0.03 } },
    detail: '通学の電車でも握れます。握る力がつくと、詰まった当たりにも伸びが出ます。',
    icon: '✊',
  },
  {
    id: 'sled',
    name: 'ダッシュ用そり',
    kana: 'だっしゅようそり',
    category: 'PHYSICAL',
    price: 34_000,
    effect: { growth: { menus: ['OUTFIELD', 'PHYSICAL'], abilities: ['speed', 'accel'], bonus: 0.05 } },
    detail: 'おもりを載せたそりを引いて走ります。外したあとの体の軽さに、みんな驚きます。',
    icon: '🛷',
  },
  {
    id: 'jump_rope',
    name: 'なわとび（人数分）',
    kana: 'なわとび',
    category: 'PHYSICAL',
    price: 9_000,
    effect: { growth: { menus: ['PHYSICAL'], abilities: ['stamina'], bonus: 0.05 } },
    detail: 'せまい場所でも、体力と足首のばねがつきます。二重とびの大会も開かれます。',
    icon: '🪢',
  },
  {
    id: 'foam_roller',
    name: 'ストレッチ用ローラー',
    kana: 'すとれっちようろーらー',
    category: 'CARE',
    price: 16_000,
    effect: { fatigueGain: -0.03 },
    detail: '張った太ももや背中を、自分の体の重みでほぐします。',
    icon: '🧻',
  },
  {
    id: 'massage_gun',
    name: '電動マッサージ器',
    kana: 'でんどうまっさーじき',
    category: 'CARE',
    price: 48_000,
    effect: { fatigueGain: -0.04 },
    detail: '細かいふるえで筋肉をほぐします。練習のあとは、いつも順番待ちです。',
    icon: '🔌',
  },
  {
    id: 'sports_drink',
    name: 'スポーツドリンク定期便',
    kana: 'すぽーつどりんくていきびん',
    category: 'CARE',
    price: 20_000,
    monthly: true,
    effect: { fatigueGain: -0.05 },
    detail: '粉のスポーツドリンクと大きなタンクを用意します。こまめな水分で、ばてにくくなります。',
    icon: '🧃',
  },
  {
    id: 'first_aid',
    name: '救急箱とテーピング',
    kana: 'きゅうきゅうばことてーぴんぐ',
    category: 'CARE',
    price: 15_000,
    effect: { injuryRate: -0.08 },
    detail: '小さな痛みを放っておかないための一式。足首のテーピングは、マネージャーが巻きます。',
    icon: '🩹',
  },
  {
    id: 'rice_cooker',
    name: '大きな炊飯器（補食用）',
    kana: 'おおきなすいはんき',
    category: 'CARE',
    price: 45_000,
    effect: { growth: { menus: ['PHYSICAL'], abilities: ['power', 'stamina'], bonus: 0.04 } },
    detail: '練習の合間に、炊きたてのおにぎりを食べます。体づくりは、食べることからです。',
    icon: '🍙',
  },
  {
    id: 'roller',
    name: '整地ローラー',
    kana: 'せいちろーらー',
    category: 'GROUND',
    price: 120_000,
    effect: { growth: { menus: ['INFIELD'], abilities: ['fielding'], bonus: 0.04 }, injuryRate: -0.05 },
    detail: 'でこぼこの内野を平らにならします。打球のはね方がそろい、足も取られにくくなります。',
    icon: '🛞',
  },
  {
    id: 'video_camera',
    name: '撮影用カメラと大画面',
    kana: 'さつえいようかめら',
    category: 'OTHER',
    price: 90_000,
    effect: { growth: { menus: ['PITCHING', 'BATTING'], abilities: ['form', 'judgment'], bonus: 0.04 } },
    detail: '自分の動きをその場で見直せます。思っていた形と違って、たいてい1度はだまりこみます。',
    icon: '📹',
  },
  {
    id: 'tactic_board',
    name: '作戦ボード',
    kana: 'さくせんぼーど',
    category: 'OTHER',
    price: 12_000,
    effect: { growth: { menus: ['INFIELD', 'OUTFIELD'], abilities: ['judgment'], bonus: 0.04 } },
    detail: '磁石の選手を動かして、守りの位置や走者の動きを話し合います。',
    icon: '📋',
  },
];

/** 校庭に3Dで置いてあり、「グラウンドで見る」で映せる道具（render/practiceScene.ts の buildItems） */
export const ON_GROUND: ReadonlySet<string> = new Set(['icing', 'ladder', 'dome', 'weight_rack', 'black_soil', 'o2_capsule', 'speed_gun', 'new_bat', 'night_light', 'protein', 'safety_net', 'rotor_machine']);

/** 伸びの上乗せの上限。仕様 4.1 の「機材 1.35」＋「グラウンド整備 +0.10」 */
export const MAX_GROWTH_BONUS = 0.45;

/** 持っている道具による、その練習・能力の伸びの上乗せ（足し算、上限つき） */
export function growthBonus(owned: readonly string[], menu: TrainingMenu, ability: AbilityKey, month: number): number {
  let sum = 0;
  for (const it of FACILITY_ITEMS) {
    const g = it.effect?.growth;
    if (!g || !owned.includes(it.id)) continue;
    if (g.menus && !g.menus.includes(menu)) continue;
    if (g.abilities && !g.abilities.includes(ability)) continue;
    if (g.months && !g.months.includes(month)) continue;
    sum += g.bonus;
  }
  return Math.min(MAX_GROWTH_BONUS, sum);
}

/** 練習1種類ぶんの設備倍率（growth.ts の M_facility） */
export function facilityGrowth(owned: readonly string[], menu: TrainingMenu, month: number): Partial<Record<AbilityKey, number>> {
  const out: Partial<Record<AbilityKey, number>> = {};
  for (const k of ABILITY_KEYS) {
    const b = growthBonus(owned, menu, k, month);
    if (b > 0) out[k] = 1 + b;
  }
  return out;
}

/** 疲労・ケガの倍率 */
export interface CareEffect {
  fatigueGain: number;
  injuryRate: number;
  pitcherRecovery: number;
  /** 選手ごとの、疲れの取れ方（特性）。道具では変わらない */
  recovery?: number;
}

export function facilityCare(owned: readonly string[]): CareEffect {
  const care: CareEffect = { fatigueGain: 1, injuryRate: 1, pitcherRecovery: 1 };
  for (const it of FACILITY_ITEMS) {
    if (!it.effect || !owned.includes(it.id)) continue;
    care.fatigueGain *= 1 + (it.effect.fatigueGain ?? 0);
    care.injuryRate *= 1 + (it.effect.injuryRate ?? 0);
    care.pitcherRecovery *= 1 + (it.effect.pitcherRecovery ?? 0);
  }
  return care;
}

const pct = (v: number): string => `${v > 0 ? '+' : '-'}${Math.round(Math.abs(v) * 100)}%`;

export interface EffectRow {
  /** だれに・いつ効くか */
  when: string;
  /** 何が変わるか */
  what: string;
  /** +30% など */
  value: string;
}

/** 効果を1つずつに分けたもの。画面の大きな表示と、下の説明文の両方に使う */
export function effectRows(it: FacilityItem): EffectRow[] {
  const e = it.effect;
  if (!e) return [];
  const out: EffectRow[] = [];
  if (e.growth) {
    const { menus, abilities, months, bonus } = e.growth;
    out.push({
      when: `${months ? `${months.join('・')}月の` : ''}${menus ? `「${menus.map((m) => MENU_LABELS[m]).join('・')}」の練習` : '全部の練習'}`,
      what: `${abilities ? abilities.filter((a) => a !== 'accel').map((a) => ABILITY_LABELS[a]).join('・') : '全能力'}の伸び`,
      value: pct(bonus),
    });
  }
  if (e.pitcherRecovery) out.push({ when: '投手の休養・日曜', what: '疲労の回復', value: pct(e.pitcherRecovery) });
  if (e.fatigueGain) out.push({ when: '全員の練習', what: 'たまる疲労', value: pct(e.fatigueGain) });
  if (e.injuryRate) out.push({ when: '全員の練習', what: 'ケガの起こりやすさ', value: pct(e.injuryRate) });
  return out;
}

/** 効果の説明文 */
export function effectText(it: FacilityItem): string {
  if (!it.effect) return '遠征がまだゲームにないため、準備中です';
  return effectRows(it).map((r) => `${r.when}で、${r.what} ${r.value}`).join(' / ');
}

/** 買う前と買った後の、伸びの上乗せ合計（関係する能力だけ） */
export function growthPreview(it: FacilityItem, owned: readonly string[], month: number): { label: string; before: number; after: number }[] {
  const g = it.effect?.growth;
  if (!g) return [];
  const at = g.months && !g.months.includes(month) ? g.months[0] : month;
  const out = new Map<string, { label: string; before: number; after: number }>();
  for (const menu of g.menus ?? (Object.keys(MENU_TARGETS) as TrainingMenu[])) {
    const t = MENU_TARGETS[menu];
    for (const a of [...t.main, ...t.sub]) {
      if (a === 'accel' || (g.abilities && !g.abilities.includes(a))) continue; // 加速は隠しの能力
      const before = growthBonus(owned, menu, a, at);
      const after = growthBonus([...owned, it.id], menu, a, at);
      const old = out.get(a);
      if (!old || before > old.before) out.set(a, { label: ABILITY_LABELS[a], before, after });
    }
  }
  return [...out.values()];
}
