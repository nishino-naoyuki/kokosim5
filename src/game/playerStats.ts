import { schoolYearOf } from '../core/opponents';
import { emptyBat, emptyPit, type BatLine, type PitLine } from '../core/matchSim';
import { addLines, tournamentRecords, type PlayerRecord } from '../core/tournamentSim';
import type { MatchLevel, PlayedMatch } from './history';
import { currentCup, ownCups } from './qualifier';
import type { GameState } from './state';

/** 自校の選手の成績を、試合の記録から数える */
export function ownRecord(history: readonly PlayedMatch[], id: string, counts: (m: PlayedMatch) => boolean): PlayerRecord | undefined {
  const bat = emptyBat();
  const pit = emptyPit();
  for (const m of history) {
    if (!counts(m)) continue;
    const b = m.bat.find((x) => x[0] === id);
    const p = m.pit.find((x) => x[0] === id);
    if (b) addLines(bat, { games: 1, pa: b[2], ab: b[3], h: b[4], d2: b[5], hr: b[6], rbi: b[7], bb: b[8], k: b[9] } satisfies BatLine);
    if (p) addLines(pit, { games: 1, outs: p[2], h: p[3], hr: 0, bb: p[4], k: p[5], r: p[6], er: p[7], pitches: p[11] ?? 0, win: p[8], loss: p[9] } satisfies PitLine);
  }
  return bat.games || pit.games ? { bat, ...(pit.games ? { pit } : {}) } : undefined;
}

export interface StatRow {
  label: string;
  record: PlayerRecord | undefined;
}

/** 自校の選手：今大会・今年度の公式戦・通算（公式戦）・練習試合 */
export function ownStatRows(s: GameState, id: string): StatRow[] {
  const history = s.history ?? [];
  const cup = currentCup(s);
  const from = `${cup?.year ?? schoolYearOf(s.date)}-04-01`;
  const official = (m: PlayedMatch) => m.level !== 'PRACTICE';
  return [
    ...(cup ? [{ label: '今大会', record: ownRecord(history, id, (m) => m.level === (cup.kind as MatchLevel) && m.date >= from) }] : []),
    { label: '今年度', record: ownRecord(history, id, (m) => official(m) && m.date >= from) },
    { label: '通算', record: ownRecord(history, id, official) },
    { label: '練習試合', record: ownRecord(history, id, (m) => !official(m)) },
  ];
}

/** 相手校の選手：今大会と、今年度に自校と同じ大会で残した成績 */
export function rivalStatRows(s: GameState, id: string, now: ReadonlyMap<string, PlayerRecord> | undefined): StatRow[] {
  const all: PlayerRecord = { bat: emptyBat(), pit: emptyPit() };
  for (const cup of ownCups(s)) {
    const r = tournamentRecords(cup.sim).get(id);
    if (r) addLines(all.bat, r.bat);
    if (r?.pit) addLines(all.pit!, r.pit);
  }
  const year = all.bat.games || all.pit!.games ? { bat: all.bat, ...(all.pit!.games ? { pit: all.pit } : {}) } : undefined;
  return [...(now ? [{ label: '今大会', record: now.get(id) }] : []), { label: '今年度', record: year }];
}
