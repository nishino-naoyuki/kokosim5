import type { Play } from '../match/highlights';
import type { PaResultTile } from '../match/types';
import { leaderOf } from './ceremony';
import type { ClosingNote, Film } from './films';
import { heroRanking, type HeroLine, type HeroRows } from './hero';
import type { Qualifier } from './qualifier';
import type { GameState } from './state';
import { featOf } from './titleCount';

/** 甲子園の決勝に勝ったあとの閉会式。インタビューのあとに流す。優勝でなければ null */
export function closingFilm(cup: Qualifier): Film | null {
  if (cup.kind !== 'KOSHIEN' && cup.kind !== 'SENBATSU') return null;
  const m = cup.path.filter((x) => x.score).at(-1);
  if (!m?.score?.won || !m.opponent || m.round !== cup.sim.bracket.rounds - 1) return null;
  const note: ClosingNote = { cup: cup.kind, year: cup.year, foeId: m.opponent.id, score: [m.score.mine, m.score.theirs] };
  return { kind: 'CLOSING', key: `CLOSING/${cup.year}/${cup.kind}`, note };
}

/**
 * 甲子園で戦い終えたあとに流す映像。勝てばヒーローインタビュー、敗れれば土を集める場面。
 * cup は、この試合の結果をつけたあとの大会
 */
export function filmAfterMatch(s: Pick<GameState, 'roster' | 'history' | 'champions' | 'date'>, cup: Qualifier, game: { rows: HeroRows; plays: readonly Play[]; /** 自校が後攻 */ bottom: boolean; tilesOf: (id: string) => readonly PaResultTile[] }): Film | null {
  if (cup.kind !== 'KOSHIEN' && cup.kind !== 'SENBATSU') return null;
  const m = cup.path.filter((x) => x.score).at(-1);
  if (!m?.score || !m.opponent) return null;
  const at = { cup: cup.kind, title: cup.title, round: m.name, final: m.round === cup.sim.bracket.rounds - 1, foe: m.opponent.name, score: [m.score.mine, m.score.theirs] as [number, number] };
  const key = (kind: string) => `${kind}/${cup.year}/${cup.kind}/${m.round}`;
  if (!m.score.won) return { kind: 'SAND', key: key('SAND'), note: at };
  const list = heroRanking(game.rows, game.plays, game.bottom, game.tilesOf);
  const hero = list[0];
  if (!hero) return null;
  const captain = leaderOf(s.roster);
  const second: HeroLine | undefined = !at.final ? undefined : hero.id === captain.id ? list[1] : list.find((x) => x.id === captain.id) ?? { id: captain.id, bat: { ab: 0, h: 0, hr: 0, rbi: 0, turns: [] } };
  const feat = at.final ? featOf(s, cup.kind) : '';
  return { kind: 'INTERVIEW', key: key('INTERVIEW'), note: { ...at, ...(cup.next ? { next: cup.next.name } : {}), ...(feat ? { feat } : {}), hero, ...(second ? { second } : {}) } };
}
