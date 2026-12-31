/** 能力を1つずつねらう、細かい練習メニューと、おまかせの練習 */
import { FATIGUE_DELTA } from './constants';
import type { AbilityKey, Player, TrainingMenu } from './types';

export const DRILL_IDS = [
  'CONTACT', 'POWER', 'EYE', 'CATCH', 'REACTION', 'JUDGE', 'SPRINT', 'ARM', 'CONTROL', 'VELOCITY', 'BREAKING', 'NEWPITCH', 'STAMINA', 'WEIGHT', 'GUTS',
  'POLISH', 'LEAD',
] as const;
export type DrillId = (typeof DRILL_IDS)[number];
/** おまかせの方針。その日の練習は、部員ごとに決まる */
export const AUTO_IDS = ['AUTO_GOOD', 'AUTO_WEAK', 'AUTO_EVEN'] as const;
export type AutoId = (typeof AUTO_IDS)[number];
/** 1日に実際に行う練習 */
export type Practice = TrainingMenu | DrillId;
/** 予定に入れられる練習 */
export type MenuId = Practice | AutoId;

interface Drill {
  /** 道具の効果・性格・練習風景では、この練習の仲間として扱う */
  base: TrainingMenu;
  /** 能力ごとの伸びの倍率（広い練習のメインが 1） */
  gain: Partial<Record<AbilityKey, number>>;
  /** 1日にたまる疲労（%） */
  fatigue: readonly [number, number];
}

/** 合計の伸びは広い練習よりやや少ないが、ねらった能力は約2倍伸びる */
export const DRILLS: Record<DrillId, Drill> = {
  CONTACT: { base: 'BATTING', gain: { contact: 2.2, eye: 0.4, bunt: 0.2 }, fatigue: [8, 10] },
  POWER: { base: 'BATTING', gain: { power: 2.2, contact: 0.4, stamina: 0.2 }, fatigue: [10, 12] },
  EYE: { base: 'BATTING', gain: { eye: 2.2, contact: 0.4, judgment: 0.2 }, fatigue: [6, 8] },
  CATCH: { base: 'INFIELD', gain: { fielding: 2.2, reaction: 0.4, guts: 0.2 }, fatigue: [8, 10] },
  REACTION: { base: 'INFIELD', gain: { reaction: 2.2, fielding: 0.4, accel: 0.2 }, fatigue: [8, 10] },
  JUDGE: { base: 'INFIELD', gain: { judgment: 2.2, fielding: 0.4, eye: 0.2 }, fatigue: [6, 8] },
  SPRINT: { base: 'OUTFIELD', gain: { speed: 1.8, accel: 1.2, stamina: 0.3 }, fatigue: [10, 12] },
  ARM: { base: 'OUTFIELD', gain: { arm: 2.2, control: 0.3, power: 0.2 }, fatigue: [9, 11] },
  CONTROL: { base: 'PITCHING', gain: { control: 2.2, form: 0.4, guts: 0.2 }, fatigue: [10, 13] },
  VELOCITY: { base: 'PITCHING', gain: { form: 1.5, arm: 1.4, stamina: 0.2 }, fatigue: [13, 16] },
  BREAKING: { base: 'PITCHING', gain: { breaking: 2.2, control: 0.4, form: 0.2 }, fatigue: [12, 15] },
  NEWPITCH: { base: 'PITCHING', gain: { breaking: 0.8, control: 0.3 }, fatigue: [12, 15] },
  // 選んだ1つの球種の制球とキレは、このほかに伸びる（pitchTypes.ts の polishPitch）
  POLISH: { base: 'PITCHING', gain: { breaking: 0.6, control: 0.2 }, fatigue: [11, 14] },
  LEAD: { base: 'INFIELD', gain: { lead: 2.4, judgment: 0.5, guts: 0.2 }, fatigue: [5, 7] },
  STAMINA: { base: 'PHYSICAL', gain: { stamina: 2.2, guts: 0.4, speed: 0.3 }, fatigue: [14, 18] },
  WEIGHT: { base: 'PHYSICAL', gain: { power: 1.4, arm: 1.2, stamina: 0.3 }, fatigue: [15, 19] },
  GUTS: { base: 'PHYSICAL', gain: { guts: 2.2, fielding: 0.5, stamina: 0.3 }, fatigue: [16, 20] },
};

const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
export const isDrill = (m: string): m is DrillId => has(DRILLS, m);
export const isAuto = (m: string): m is AutoId => (AUTO_IDS as readonly string[]).includes(m);
/** 広い練習の種類に直す */
export const baseMenu = (m: Practice): TrainingMenu => (isDrill(m) ? DRILLS[m].base : m);
export const fatigueRange = (m: Practice): readonly [number, number] => (isDrill(m) ? DRILLS[m].fatigue : FATIGUE_DELTA[m]);

/** おまかせで、能力ごとに選ぶ練習 */
const AUTO_FIELDER: readonly (readonly [AbilityKey, DrillId])[] = [
  ['contact', 'CONTACT'], ['fielding', 'CATCH'], ['power', 'POWER'], ['speed', 'SPRINT'], ['eye', 'EYE'], ['arm', 'ARM'], ['reaction', 'REACTION'], ['judgment', 'JUDGE'],
];
/** 捕手は、リードも練習する */
const AUTO_CATCHER: typeof AUTO_FIELDER = [...AUTO_FIELDER, ['lead', 'LEAD']];
const AUTO_PITCHER: readonly (readonly [AbilityKey, DrillId])[] = [
  ['control', 'CONTROL'], ['form', 'VELOCITY'], ['breaking', 'BREAKING'], ['stamina', 'STAMINA'], ['guts', 'GUTS'],
];
/** 長所・短所として、日替わりで練習する能力の数 */
const AUTO_PICKS = 3;

/** おまかせの、その日の練習。day は通し番号の日 */
export function autoDrill(policy: AutoId, p: Pick<Player, 'position' | 'abilities' | 'potential'>, day: number): DrillId {
  const all = p.position === 'P' ? AUTO_PITCHER : p.position === 'C' ? AUTO_CATCHER : AUTO_FIELDER;
  // 限界まで伸びた能力は、練習してもほとんど伸びないので外す
  const open = all.filter(([k]) => !p.potential || p.abilities[k] < p.potential[k] - 0.5);
  const pool = open.length ? open : all;
  // 日替わりにするので、選ぶ3つは能力の高い順（低い順）で決める
  const list = policy === 'AUTO_EVEN' ? pool : [...pool].sort((a, b) => (p.abilities[b[0]] - p.abilities[a[0]]) * (policy === 'AUTO_GOOD' ? 1 : -1)).slice(0, AUTO_PICKS);
  // 7つだと、いつも同じ曜日に同じ練習になるので、週ごとに1つずらす
  const at = list.length === 7 ? day + Math.floor(day / 7) : day;
  return list[at % list.length][1];
}
