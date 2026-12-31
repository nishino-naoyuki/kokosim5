import { overall } from '../core/lineup';
import { codeOf } from '../core/nationTeam';
import { matchKey, tournamentRecords, type PlayerRecord } from '../core/tournamentSim';
import type { Player, Position } from '../core/types';
import { U18_FORMAT, type U18Kind, type U18Run } from '../core/u18Cup';

// U-18の国際大会の、年ごとに残す控え。1年分はおよそ4KB。
// 試合は国と得点だけ、順位表は国の並びだけを残し、勝敗と得失点は試合から数え直す。打席ごとの記録は残さない。

/** 1試合。国の記号（決まっていなければ ''）と、終わっていれば得点 */
export type KeptGame = [a: string, b: string, scoreA?: number, scoreB?: number];
export type KeptBat = [pa: number, ab: number, h: number, hr: number, rbi: number];
export type KeptPit = [outs: number, k: number, er: number, win: number, loss: number];
/** 代表の1人。own は自校の部員（1か0）。試合に出ていなければ成績は 0 */
export type KeptMan = [no: number, pos: Position, family: string, given: string, grade: number, school: string, own: number, overall: number, bat: KeptBat | 0, pit: KeptPit | 0];
export interface KeptCup {
  /** 節ごとの試合 */
  games: KeptGame[][];
  /** 各組の順位。上から国の記号 */
  groups: string[][];
  /** スーパーラウンドの順位。始まっていなければ空 */
  super: string[];
  /** 世界大会の、7位から下を決めるリーグ */
  lower: string[];
  men: KeptMan[];
}
export interface KeptStanding {
  code: string;
  w: number;
  l: number;
  rf: number;
  ra: number;
}

interface Team {
  roster: readonly Player[];
  jersey: Record<string, number>;
  from: Record<string, { schoolId: string; school: string }>;
}
const batOf = (r?: PlayerRecord): KeptBat | 0 => (r?.bat.pa ? [r.bat.pa, r.bat.ab, r.bat.h, r.bat.hr, r.bat.rbi] : 0);
const pitOf = (r?: PlayerRecord): KeptPit | 0 => (r?.pit ? [r.pit.outs, r.pit.k, r.pit.er, r.pit.win, r.pit.loss] : 0);

/** 大会の今の様子を、控えの形にする。大会の途中でも使える */
export function keptOf(run: U18Run, team: Team, ownId: string): KeptCup {
  const records = tournamentRecords(run);
  const codes = (rows: readonly { id: string }[]) => rows.map((r) => codeOf(r.id));
  return {
    games: run.bracket.matches.map((round) => round.map((m): KeptGame => {
      const g = run.results.get(matchKey(m));
      const [a, b] = [m.a, m.b].map((t) => (t ? codeOf(t.id) : ''));
      return g ? [a, b, g.scoreA, g.scoreB] : [a, b];
    })),
    groups: run.groups.map(codes),
    super: codes(run.super),
    lower: codes(run.lower),
    men: [...team.roster].sort((a, b) => team.jersey[a.id] - team.jersey[b.id]).map((p): KeptMan =>
      [team.jersey[p.id], p.position, p.name.family, p.name.given, p.grade, team.from[p.id].school, Number(team.from[p.id].schoolId === ownId), overall(p), batOf(records.get(p.id)), pitOf(records.get(p.id))]),
  };
}

const done = (g: KeptGame): g is [string, string, number, number] => g.length === 4;
/** 終わった節の数 */
export const roundsDone = (cup: KeptCup): number => cup.games.filter((r) => r.every(done)).length;

/** 並びはそのままで、その国どうしの試合の勝敗と得失点を数える。決勝の日は、どの順位表にも入らない */
function rowsOf(codes: readonly string[], rounds: readonly KeptGame[][]): KeptStanding[] {
  const games = rounds.flat().filter(done).filter(([a, b]) => codes.includes(a) && codes.includes(b));
  return codes.map((code) => {
    const row: KeptStanding = { code, w: 0, l: 0, rf: 0, ra: 0 };
    for (const [a, b, sa, sb] of games) {
      if (a !== code && b !== code) continue;
      const [mine, foe] = a === code ? [sa, sb] : [sb, sa];
      row.rf += mine;
      row.ra += foe;
      if (mine > foe) row.w++;
      else row.l++;
    }
    return row;
  });
}
export function keptTables(kind: U18Kind, cup: KeptCup): { groups: KeptStanding[][]; super: KeptStanding[]; lower: KeptStanding[] } {
  const opening = cup.games.slice(0, U18_FORMAT[kind].size - 1);
  const league = cup.games.slice(0, -1);
  return { groups: cup.groups.map((g) => rowsOf(g, opening)), super: rowsOf(cup.super, league), lower: rowsOf(cup.lower, league) };
}

/** 日本の勝敗。3位決定戦と決勝も数える */
export function japanScore(cup: KeptCup): { w: number; l: number } {
  const { w, l } = rowsOf([...new Set(cup.games.flat().flatMap(([a, b]) => [a, b]))], cup.games).find((r) => r.code === 'JPN')!;
  return { w, l };
}
