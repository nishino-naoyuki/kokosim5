import type { GameResult, PitLine, SimTile, TeamBox } from '../core/matchSim';
import { Rng } from '../core/rng';
import type { PlayerRecord, TournamentSquad } from '../core/tournamentSim';
import type { Player, Position } from '../core/types';
import type { PlayedMatch, SavedBox } from '../game/history';
import { paNote } from '../match/paNote';
import type { PaResultTile } from '../match/types';
import { boxPos, type BoxBatter, type BoxPitcher } from './boxScore';

type Role = Exclude<Position, 'DH'>;
type Weights = readonly (readonly [Role, number])[];
/** 打球を処理した守備位置の割合（右打者）。左打者は、左右を入れかえる */
const GROUND: Weights = [['SS', 29], ['3B', 23], ['2B', 21], ['1B', 14], ['P', 10], ['C', 3]];
const FLY: Weights = [['CF', 34], ['LF', 29], ['RF', 24], ['SS', 4], ['2B', 4], ['3B', 3], ['1B', 2]];
const LINER: Weights = [['LF', 22], ['CF', 22], ['RF', 16], ['SS', 14], ['3B', 11], ['2B', 9], ['1B', 4], ['P', 2]];
const SINGLE: Weights = [['LF', 37], ['CF', 33], ['RF', 24], ['SS', 3], ['3B', 3]];
const DEEP: Weights = [['CF', 42], ['LF', 32], ['RF', 26]];
const TWO: Weights = [['SS', 38], ['2B', 30], ['3B', 22], ['P', 7], ['1B', 3]];
const BUNT: Weights = [['P', 45], ['3B', 24], ['1B', 21], ['C', 10]];
/** ファウルフライ。凡退に占める割合と捕った野手は、1球ずつの試合で数えたもの */
const FOUL_FLY = 0.045;
const FOUL: Weights = [['C', 37], ['1B', 22], ['3B', 29], ['LF', 7], ['RF', 5]];
/** 投手の失策は、だれが投げていたかが残らないので、ほかの野手につける */
const MISS: Weights = [['SS', 30], ['3B', 26], ['2B', 20], ['1B', 11], ['LF', 5], ['CF', 4], ['RF', 4]];
const MIRROR: Record<Role, Role> = { P: 'P', C: 'C', '1B': '3B', '2B': 'SS', '3B': '1B', SS: '2B', LF: 'RF', CF: 'CF', RF: 'LF' } as Record<Role, Role>;
/** 長打の方向（度）。左が負 */
const SPRAY: Partial<Record<Role, number>> = { LF: -30, CF: 0, RF: 30 };

/** 結果を、打球の種類と処理した守備位置に分ける。計算した試合は結果だけを持つので、方向は打者の打席と長打力から決める */
function hitTo(tile: SimTile, batter: Player, rng: Rng): { tile: PaResultTile; role?: Role; foulFly?: boolean } {
  const left = batter.bats === 'L' || (batter.bats !== 'R' && rng.chance(0.6));
  const at = (w: Weights): Role => {
    const role = rng.weighted(w);
    return left ? MIRROR[role] : role;
  };
  switch (tile) {
    case 'OUT': {
      const fly = 0.4 + (batter.abilities.power - 50) * 0.003;
      const r = rng.next();
      if (r > 1 - FOUL_FLY) return { tile: 'FLYOUT', role: at(FOUL), foulFly: true };
      return r < fly ? { tile: 'FLYOUT', role: at(FLY) } : r < fly + 0.08 ? { tile: 'LINEOUT', role: at(LINER) } : { tile: 'GROUNDOUT', role: at(GROUND) };
    }
    case 'BUNT_OUT': return { tile: 'GROUNDOUT', role: rng.weighted(BUNT) };
    case 'SAC_BUNT': return { tile, role: rng.weighted(BUNT) };
    case 'SAC_FLY': return { tile, role: at(DEEP) };
    case 'DOUBLE_PLAY': return { tile, role: at(TWO) };
    case 'ERR': return { tile, role: at(MISS) };
    case 'HIT': return { tile, role: at(SINGLE) };
    case '2B':
    case 'HR': return { tile, role: at(DEEP) };
    default: return { tile };
  }
}

export interface BoxRows { bat: BoxBatter[]; pit: BoxPitcher[] }

/**
 * 計算した試合を、試合直後と同じ成績表の行にする（A、B の順）。打席ごとの記録がない試合は null。
 * records は、この試合までの大会の合計。seed が同じなら、いつ開いても同じ表になる
 */
export function simBoxRows(g: GameResult, squads: readonly [TournamentSquad, TournamentSquad], records: ReadonlyMap<string, PlayerRecord>, seed: string): [BoxRows, BoxRows] | null {
  const boxes = [g.boxA, g.boxB] as const;
  if (boxes.some((b) => !b.turns || !b.runs || !b.faced)) return null;
  const rng = new Rng(`box/${seed}`);
  const errors = boxes.map(() => new Map<Role, number>());
  const total = <K extends 'bat' | 'pit'>(id: string, kind: K, line: NonNullable<PlayerRecord[K]>) => records.get(id)?.[kind] ?? line;
  const sides = boxes.map((box: TeamBox, k): BoxRows => {
    const { roster, starters } = squads[k];
    const man = (id: string) => roster.find((p) => p.id === id)!;
    return {
      bat: box.bat.map(([id, line], i): BoxBatter => {
        const player = man(id);
        const raw = box.turns![i] ? box.turns![i].split(';').map((t) => t.split(':')) : [];
        const turns = raw.map(([inning, result, rbi]) => {
          const { tile, role, foulFly } = hitTo(result as SimTile, player, rng);
          if (tile === 'ERR') errors[1 - k].set(role!, (errors[1 - k].get(role!) ?? 0) + 1);
          return { inning: Number(inning), label: paNote(tile, role && { primaryFielderRole: role, sprayAngleDeg: SPRAY[role] ?? 0, foulFly }), rbi: Number(rbi), hit: tile === 'HIT' || tile === '2B' || tile === 'HR' };
        });
        return {
          player, line, turns, sub: false, pos: boxPos(starters[i].pos, undefined, false), total: total(id, 'bat', line),
          runs: box.runs![i], hbp: 0, sac: raw.filter(([, r]) => r === 'SAC_BUNT' || r === 'SAC_FLY').length, steals: box.steals?.[i] ?? 0, errors: 0,
        };
      }),
      pit: box.pit.map(([id, line]: [string, PitLine], i): BoxPitcher => ({ player: man(id), line, faced: box.faced![i], hbp: 0, total: total(id, 'pit', line) })),
    };
  });
  sides.forEach(({ bat }, k) => bat.forEach((r, i) => (r.errors = errors[k].get(squads[k].starters[i].pos as Role) ?? 0)));
  return sides as [BoxRows, BoxRows];
}

/** 自校が実際に戦った大会の試合の、戦績に残した成績表（A、B の順）。mineIsA は、自校が A の側か */
export function playedBox(history: readonly PlayedMatch[], g: GameResult, mineIsA: boolean): [SavedBox, SavedBox] | null {
  const [me, foe] = mineIsA ? [g.lineScoreA, g.lineScoreB] : [g.lineScoreB, g.lineScoreA];
  const [hits, foeHits] = mineIsA ? [g.hitsA, g.hitsB] : [g.hitsB, g.hitsA];
  const same = (a: readonly number[], b: readonly number[]) => a.join() === b.join();
  const found = history.filter((m) => m.level !== 'PRACTICE' && m.box && m.me.hits === hits && m.foe.hits === foeHits && same(m.me.line, me) && same(m.foe.line, foe)).at(-1)?.box;
  return found ? (mineIsA ? [found.me, found.foe] : [found.foe, found.me]) : null;
}
