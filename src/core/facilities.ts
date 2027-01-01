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
    name: '由子園黒土ブレンド（補充）',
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
];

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
      what: `${abilities ? abilities.map((a) => ABILITY_LABELS[a]).join('・') : '全能力'}の伸び`,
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
      if (g.abilities && !g.abilities.includes(a)) continue;
      const before = growthBonus(owned, menu, a, at);
      const after = growthBonus([...owned, it.id], menu, a, at);
      const old = out.get(a);
      if (!old || before > old.before) out.set(a, { label: ABILITY_LABELS[a], before, after });
    }
  }
  return [...out.values()];
}
