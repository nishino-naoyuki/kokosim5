import { schoolYearOf } from '../core/opponents';
import { emptyBat, emptyPit, type BatLine, type PitLine } from '../core/matchSim';
import type { SchoolEntry } from '../core/schools';
import { addLines, type PlayerRecord } from '../core/tournamentSim';
import type { Player } from '../core/types';
import type { MatchLevel, PlayedMatch } from './history';
import { currentCup } from './qualifier';
import { schoolCups, sumBoxes } from './schoolCups';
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

/** 相手校の選手の成績の表と、その説明。どの画面から開いても同じになる */
export interface RivalStats {
  rows: (id: string) => StatRow[];
  note: (p: Player) => string;
}

/** 相手校：いちばん新しい大会（今大会）と、今年度の公式戦すべて。練習試合の記録はないので数えない */
export function rivalStats(s: GameState, school: SchoolEntry): RivalStats {
  const cups = schoolCups(s, school);
  const now = cups.at(-1);
  const boxes = cups.flatMap((c) => c.boxes);
  const [latest, year] = [now ? sumBoxes(now.boxes) : null, sumBoxes(boxes)];
  return {
    rows: (id) => [...(latest ? [{ label: '今大会', record: latest.get(id) }] : []), { label: '今年度', record: year.get(id) }],
    note: (p) => {
      if (!now) return '今年度の公式戦がまだないので、成績はありません。';
      if (!boxes.length) return `${now.title}の組み合わせは決まりましたが、まだ試合がないので、成績はありません。`;
      const about = `今大会＝${now.title}（${now.boxes.length}試合）　今年度＝公式戦${boxes.length}試合`;
      const r = year.get(p.id);
      if (r) return r.pit || p.position !== 'P' ? about : `${about}　まだ登板がありません。`;
      return `${about}　この選手は${p.position === 'P' ? '登板していない' : '出場していない'}ので、成績はありません。`;
    },
  };
}

/** 自校の選手の、成績の説明。成績があるときは空 */
export const ownStatNote = (s: GameState, id: string): string =>
  ownStatRows(s, id).some((r) => r.record) ? '' : (s.history ?? []).length ? 'まだ試合に出ていないので、成績はありません。' : 'まだ試合がないので、成績はありません。';
