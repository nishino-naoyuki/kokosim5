import type { LiveBases, LiveMatchState, LiveTeam, PitchOutcome } from './types';

/** 公式の成績表に要る、打席の回・得点・盗塁・失策・対戦した打者の数。試合の計算には影響しない */
export interface ExtraBook {
  /** 打者ごとの、打席の回とその打席の打点。batterHistory と同じ並び */
  turns: Record<string, { inning: number; rbi: number }[]>;
  runs: Record<string, number>;
  steals: Record<string, number>;
  errors: Record<string, number>;
  /** 投手が対戦した打者の数 */
  faced: Record<string, number>;
}

export const newExtra = (): ExtraBook => ({ turns: {}, runs: {}, steals: {}, errors: {}, faced: {} });

const add = (to: Record<string, number>, id: string | undefined, n = 1): void => {
  if (id) to[id] = (to[id] ?? 0) + n;
};

interface Before {
  bases: LiveBases;
  turns: number;
  rbi: number;
  pitcherId: string;
  batterId: string;
  inning: number;
}

export function keepExtra(x: ExtraBook, m: LiveMatchState, out: PitchOutcome, before: Before, side: { batting: LiveTeam; pitching: LiveTeam; bottom: boolean }, scored: readonly string[], errors: number): void {
  const { batting, pitching, bottom } = side;
  if ((batting.batterHistory[before.batterId]?.length ?? 0) > before.turns) {
    const rbi = (bottom ? m.boxScoreB : m.boxScoreA)[before.batterId]?.rbi ?? 0;
    (x.turns[before.batterId] ??= [])[before.turns] = { inning: before.inning, rbi: rbi - before.rbi };
    add(x.faced, before.pitcherId);
  }
  for (const id of scored) add(x.runs, id);
  const { steal, primaryFielderRole, loose } = out.tracking;
  if (steal?.success) add(x.steals, before.bases[`b${steal.from}`]?.id);
  // 失策は、はじめに打球を処理した野手（投球を逸らしたときは捕手）。二つ目からは、こぼれ球を追った野手
  for (let i = 0; i < errors; i++) {
    const role = i ? loose?.at(-1)?.chaser ?? primaryFielderRole : primaryFielderRole ?? 'C';
    const at = pitching.lineupPositions.indexOf(role ?? 'C');
    add(x.errors, role === 'P' ? before.pitcherId : pitching.lineup[at < 0 ? pitching.lineupPositions.indexOf('C') : at]?.id);
  }
}
