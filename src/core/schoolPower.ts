import { clamp } from './rng';

/** 学校の戦力。4項目を1〜20でつけ、合計（4〜80）を総合とする */
export interface SchoolPowers {
  batting: number;
  defense: number;
  pitching: number;
  running: number;
}

export type PowerRank = 'S' | 'A' | 'B' | 'C' | 'D' | 'E';

export const POWER_LABELS: readonly [keyof SchoolPowers, string][] = [
  ['batting', '打力'],
  ['defense', '守備力'],
  ['pitching', '投手力'],
  ['running', '走力'],
];

/** 総合の下限。S は全国優勝を狙える強さ、A は全国で勝てる、B は県の上位、C が普通 */
export const RANK_FLOOR: readonly [PowerRank, number][] = [['S', 71], ['A', 62], ['B', 48], ['C', 34], ['D', 25], ['E', 0]];

export const powerTotal = (p: SchoolPowers): number => p.batting + p.defense + p.pitching + p.running;

export function powerRank(total: number): PowerRank {
  return RANK_FLOOR.find(([, min]) => total >= min)![0];
}

/** 総合（4〜80）を、新入生の質などに使う基準戦力（0〜100）へ */
export function ratingFromTotal(total: number): number {
  return Math.round(clamp(total * 1.2, 5, 96));
}

/** 安定度（1〜5）を、新入生のばらつきに使う値（0〜100）へ */
export const stabilityFromSteadiness = (steady: number): number => 26 + steady * 11;
/** その逆。0〜100の値しかないときに使う */
export const steadinessFromStability = (stability: number): number => clamp((stability - 26) / 11, 1, 5);
