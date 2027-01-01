import { schoolYearOf } from '../core/opponents';
import { Rng } from '../core/rng';
import type { Player } from '../core/types';
import type { Play } from '../match/highlights';
import type { PaResultTile } from '../match/types';
import { fireById } from './happenings/engine';
import { changeOf, type DeedId } from './happenings/traitNews';
import type { GameState } from './state';

type Who = Pick<Player, 'id' | 'name'>;
/** 試合の活躍を記録から見つけて、特性が付く・消えるできごとを起こす。試合の結果には触らない */
export interface DeedGame {
  key: string;
  practice: boolean;
  /** 成績表の行（ui/boxScore.ts）のうち、ここで使うところ。pos は「(捕)」「打左」など */
  bat: readonly { player: Who; pos: string; line: { h: number; rbi: number; k: number; hr: number }; steals: number; turns: readonly { inning: number }[] }[];
  pit: readonly { player: Who; line: { outs: number; k: number } }[];
  plays: readonly Play[];
  /** 自校が後攻 */
  bottom: boolean;
  tilesOf: (id: string) => readonly PaResultTile[];
}
export interface Found { id: DeedId; player: string; rate: number }

const HITS: readonly (PaResultTile | undefined)[] = ['HIT', '2B', '3B', 'HR'];
const LONG: readonly (PaResultTile | undefined)[] = ['2B', '3B', 'HR'];
/** 練習試合では、公式戦より起きにくい */
export const PRACTICE_RATE = 0.3;
/** 特性のできごとは、めったに起きない（1年度に多くて1度）。弱点は、活躍すれば少し消えやすい */
const CHANGE_RATE = { on: 0.12, off: 0.4 } as const;
/** 今の年度に、もう活躍で特性が変わった */
const doneThisYear = (s: GameState): boolean => Object.entries(s.happen?.last ?? {}).some(([id, year]) => id.startsWith('DEED_') && year === schoolYearOf(s.date));

/** その試合にあった活躍と、特性につながる割合 */
export function deedsIn(g: DeedGame): Found[] {
  const out: Found[] = [];
  const add = (id: DeedId, player: string, rate: number) => out.push({ id, player, rate });
  const [mine, theirs] = [g.plays.filter((p) => p.bottom === g.bottom), g.plays.filter((p) => p.bottom !== g.bottom)];
  for (const b of g.bat) {
    const { id, name } = b.player;
    const tiles = g.tilesOf(id);
    // プレーの記録は名字だけなので、同じ回に同じ結果の打席がある選手だけを数える
    const own = mine.filter((p) => p.batter === name.family && b.turns.some((t, i) => t.inning === p.inning && tiles[i] === p.tile));
    const hits = own.filter((p) => HITS.includes(p.tile));
    const chances = hits.filter((p) => (p.on[1] || p.on[2]) && p.runs > 0);
    if (hits.some((p) => p.on.every(Boolean) && p.runs > 0)) add('DEED_LOADED', id, 0.2);
    if (chances.length >= 2 || chances.some((p) => p.over || (p.inning >= 7 && p.lead <= 0 && p.lead + p.runs > 0))) add('DEED_CLUTCH', id, 0.2);
    if (hits.some((p) => p.inning >= 7 && p.lead < 0 && p.lead + p.runs >= 0)) add('DEED_COMEBACK', id, 0.25);
    if (b.pos.startsWith('打') && tiles.length > 0 && HITS.includes(tiles[0]) && b.line.rbi > 0) add('DEED_PINCH', id, 0.3);
    if (b.line.hr >= 2) add('DEED_SLUGGER', id, 0.3);
    if (tiles.length >= 4 && b.line.k === 0 && b.line.h >= 3) add('DEED_CONTACT', id, 0.12);
    if (b.steals >= 1) add('DEED_STEAL', id, b.steals >= 2 ? 0.2 : 0.06);
  }
  const zero = theirs.every((p) => p.runs === 0) && g.pit.reduce((n, p) => n + p.line.outs, 0) >= 15;
  if (zero) {
    const c = g.bat.find((b) => b.pos.startsWith('(捕)'));
    if (c) add('DEED_CATCHER', c.player.id, 0.12);
  }
  g.pit.forEach((row, i) => {
    const { id, name } = row.player;
    const faced = theirs.filter((p) => p.pitcher === name.family);
    if (zero && g.pit.length === 1) add('DEED_SHUTOUT', id, 0.25);
    if (row.line.k >= 10) add('DEED_STRIKEOUT', id, 0.25);
    const jams = faced.filter((p) => p.tile && (p.on[1] || p.on[2]));
    if (jams.length >= 5 && jams.every((p) => p.runs === 0)) add('DEED_JAM', id, 0.25);
    const early = faced.filter((p) => p.inning <= 3);
    if (i === 0 && row.line.outs >= 9 && early.every((p) => p.runs === 0 && !HITS.includes(p.tile))) add('DEED_START', id, 0.2);
    if (row.line.outs >= 21 && !faced.some((p) => LONG.includes(p.tile))) add('DEED_WEIGHT', id, 0.15);
  });
  return out;
}

/** 試合のあとに1度だけ呼ぶ。1試合で起きるのは1つまで。同じ試合なら、読み直しても同じになる */
export function traitsAfterMatch(s: GameState, g: DeedGame): DeedId | null {
  if (doneThisYear(s)) return null;
  const rng = new Rng(`${s.worldSeed}/deed/${g.key}`);
  for (const d of rng.shuffle(deedsIn(g))) {
    const p = s.roster.find((x) => x.id === d.player);
    const change = p && changeOf(p, d.id);
    if (!p || !change || !rng.chance(d.rate * CHANGE_RATE[change.on ? 'on' : 'off'] * (g.practice ? PRACTICE_RATE : 1))) continue;
    if (fireById(s, d.id, s.date, `deed/${g.key}`, { who: [p.id] })) return d.id;
  }
  return null;
}
