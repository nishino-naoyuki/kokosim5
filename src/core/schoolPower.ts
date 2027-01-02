import { clamp } from './rng';

/** 学校の戦力。4項目を1〜20でつけ、合計（4〜80）を総合とする */
export interface SchoolPowers {
  batting: number;
  defense: number;
  pitching: number;
  running: number;
}

export type PowerRank = 'SS' | 'S' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

export const POWER_LABELS: readonly [keyof SchoolPowers, string][] = [
  ['batting', '打力'],
  ['defense', '守備力'],
  ['pitching', '投手力'],
  ['running', '走力'],
];

/**
 * 総合の下限。C を真ん中にした釣り鐘の形で、D 以下がやや多めになるように区切る（全国の約5割弱がC、B以上が約21%、D以下が約31%）。
 * 相手校の新入生は当たりより外れの幅が大きい（newcomers.ts の YEAR_LUCK）ので、B と C の境目は、その分だけ低い
 * SS は満点だけで、出ない年のほうが多い。S は全国優勝を狙える強さ、A は全国で勝てる、B は県の上位、C が普通
 */
export const RANK_FLOOR: readonly [PowerRank, number][] = [['SS', 80], ['S', 69], ['A', 57], ['B', 43], ['C', 31], ['D', 24], ['E', 16], ['F', 9], ['G', 0]];

export const powerTotal = (p: SchoolPowers): number => p.batting + p.defense + p.pitching + p.running;

export function powerRank(total: number): PowerRank {
  return RANK_FLOOR.find(([, min]) => total >= min)![0];
}

/** rank が least と同じか、それより上か */
export const rankAtLeast = (rank: PowerRank, least: PowerRank): boolean =>
  RANK_FLOOR.findIndex(([r]) => r === rank) <= RANK_FLOOR.findIndex(([r]) => r === least);

/** 総合（4〜80）を、新入生の質などに使う基準戦力（0〜100）へ */
export function ratingFromTotal(total: number): number {
  return Math.round(clamp(total * 1.2, 5, 96));
}

/** 安定度（1〜5）を、新入生のばらつきに使う値（0〜100）へ */
export const stabilityFromSteadiness = (steady: number): number => 26 + steady * 11;
/** その逆。0〜100の値しかないときに使う */
export const steadinessFromStability = (stability: number): number => clamp((stability - 26) / 11, 1, 5);
