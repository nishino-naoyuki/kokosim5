import { createAbilities } from './abilities';
import { clamp, Rng } from './rng';
import { ABILITY_KEYS, type AbilityKey, type Grade, type Player } from './types';

/**
 * 自校の部員の、能力の限界（ポテンシャル）と成長の速さ。どちらも選手ごとに決まっていて、卒業まで変わらない。
 * 相手校の部員は練習をしないので持たない（1年ごとに決まった分だけ伸びる。opponents.ts の grow）。
 */

/** 成長の速さ（5段階）。weight は出る割合（%） */
export const PACES = [
  { label: 'とてもゆっくり', rate: 0.75, weight: 10 },
  { label: 'ゆっくり', rate: 0.88, weight: 20 },
  { label: 'ふつう', rate: 1, weight: 40 },
  { label: '速い', rate: 1.12, weight: 20 },
  { label: 'とても速い', rate: 1.3, weight: 10 },
] as const;
const NORMAL_PACE = 2;
export const paceOf = (p: Pick<Player, 'pace'>): (typeof PACES)[number] => PACES[p.pace ?? NORMAL_PACE] ?? PACES[NORMAL_PACE];

/** 限界に対する今の能力の割合 → 伸びの倍率。間は直線でつなぐ。8割までは落ちず、そこから急に伸びにくくなる */
const NEAR_LIMIT: readonly (readonly [number, number])[] = [[0.8, 1], [0.85, 0.95], [0.9, 0.85], [0.95, 0.7], [0.98, 0.45], [0.99, 0.35], [1, 0.3]];
export function limitMultiplier(now: number, limit: number): number {
  const r = limit > 0 ? now / limit : 1;
  if (r <= NEAR_LIMIT[0][0]) return 1;
  for (let i = 1; i < NEAR_LIMIT.length; i++) {
    const [[x0, y0], [x1, y1]] = [NEAR_LIMIT[i - 1], NEAR_LIMIT[i]];
    if (r <= x1) return y0 + ((y1 - y0) * (r - x0)) / (x1 - x0);
  }
  return NEAR_LIMIT[NEAR_LIMIT.length - 1][1];
}

/** 入部したときの能力から見た、ふつうの選手の伸びしろ。もとが高いほど小さい */
export const usualRoom = (ability: number): number => clamp(30 - (ability - 30) * 0.45, 6, 36);
/** 学年ごとの、残っている伸びしろの割合。途中の学年で決めるとき（就任した時の上級生・前からのセーブ）に使う */
const ROOM_LEFT: Record<Grade, number> = { 1: 1, 2: 0.6, 3: 0.3 };
const LIMIT_MAX = 99;

/** 捕手でない選手のリードの上限。能力も、練習で伸びる限界も、これを超えない */
export const OTHER_LEAD_MAX = 30;
/** 捕手でない選手のリードを上限に収める。上限がなかったころのセーブの部員にも使う */
export function capLead(p: Pick<Player, 'position' | 'abilities' | 'potential'>): void {
  if (p.position === 'C') return;
  p.abilities.lead = Math.min(OTHER_LEAD_MAX, p.abilities.lead);
  // 限界がまだないセーブでは、givePotential が決めたあとに、もう一度ここを通る
  if (p.potential?.lead !== undefined) p.potential.lead = Math.min(OTHER_LEAD_MAX, p.potential.lead);
}

/** 限界と成長の速さを決める。もう決まっている選手は変えない。同じ選手とゲームの種からは、いつも同じになる */
export function givePotential(p: Player, worldSeed: string | number): void {
  if (p.potential) {
    // リードができる前のセーブの部員
    p.potential.lead ??= Math.round(Math.min(LIMIT_MAX, p.abilities.lead + usualRoom(p.abilities.lead) * ROOM_LEFT[p.grade]));
    capLead(p);
    return;
  }
  const rng = new Rng(`${worldSeed}/potential/${p.id}`);
  // 1人ずつの大きさ。小さい選手は早く頭打ちになり、大きい選手は大化けする
  const size = p.monster ? 1.5 : clamp(rng.normal(p.personality === 'GENIUS' ? 1.2 : 1, 0.24), 0.45, 1.7);
  const potential = createAbilities(0);
  const limit = (k: AbilityKey, luck: number) => {
    const room = Math.max(2, usualRoom(p.abilities[k]) * size + luck) * ROOM_LEFT[p.grade];
    potential[k] = Math.round(Math.max(p.abilities[k], Math.min(LIMIT_MAX, p.abilities[k] + room)));
  };
  // リードはあとから足した能力なので、ほかの限界や成長の速さが変わらないように、別の乱数で決める
  for (const k of ABILITY_KEYS) if (k !== 'lead') limit(k, rng.normal(0, 4));
  p.potential = potential;
  p.pace = rng.weighted(PACES.map((x, i) => [i, x.weight] as const));
  limit('lead', rng.fork('lead').normal(0, 4));
  capLead(p);
}
