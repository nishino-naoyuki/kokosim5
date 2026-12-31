import { describe, expect, it } from 'vitest';
import { aptitude } from '../src/core/aptitude';
import { Rng } from '../src/core/rng';
import type { Player, Position } from '../src/core/types';
import { buildLineup, POS_ALL } from '../src/game/lineup';
import { changePitcher, createLiveMatch, pinchHit, stepPitch } from '../src/match/engine';
import { PRACTICE_STADIUMS } from '../src/render/stadium';

const ROSTER_POS: Position[] = ['P', 'P', 'P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'C', '1B', 'SS', 'CF'];
const roster = (tag: string): Player[] =>
  ROSTER_POS.map((position, i) => ({
    id: `${tag}${i}`, name: { family: tag, given: `${i}` }, faceSeed: '0', grade: 2, position, throws: 'R', bats: 'R',
    personality: 'COOL', growthType: 'NORMAL', condition: 0, fatigue: 0, injury: null, traits: [],
    abilities: { power: 50 + i, contact: 55, eye: 50, speed: 50, accel: 50, fielding: 55, arm: 60, reaction: 50, judgment: 50, control: 55, stamina: 60, breaking: 50, form: 50, guts: 50, bunt: 50, lead: 50 },
  })) as Player[];

const uniform = { capColor: '#000', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#000' };
function newMatch() {
  const [a, b] = [roster('A'), roster('B')];
  const [sa, sb] = [buildLineup(a), buildLineup(b)];
  const team = (id: string, r: Player[], starters: typeof sa) => ({ id, name: id, prefecture: '福岡県', isPlayerTeam: id === 'A', roster: r, starters, uniform });
  const match = createLiveMatch({ matchId: 'm', tournamentTitle: '練習試合', roundName: '練習試合', stadium: PRACTICE_STADIUMS.practiceA, teamA: team('A', a, sa), teamB: team('B', b, sb) });
  return { match, sa };
}

describe('スタメン', () => {
  it('9つの守備位置に1人ずつ、本職の選手が入る', () => {
    const r = roster('A');
    const l = buildLineup(r);
    expect(l.map((x) => x.pos).sort()).toEqual([...POS_ALL].sort());
    expect(new Set(l.map((x) => x.playerId)).size).toBe(9);
    for (const x of l) expect(aptitude(r.find((p) => p.id === x.playerId)!, x.pos)).toBe('◎');
  });

  it('画面で組んだ打順・守備位置・先発投手が、そのまま試合に使われる', () => {
    const { match, sa } = newMatch();
    expect(match.teamA.lineup.map((p) => p.id)).toEqual(sa.map((x) => x.playerId));
    expect(match.teamA.lineupPositions).toEqual(sa.map((x) => x.pos));
    expect(match.teamA.pitcher.player.id).toBe(sa.find((x) => x.pos === 'P')!.playerId);
    const starters = new Set(sa.map((x) => x.playerId));
    expect([...match.teamA.bench, ...match.teamA.bullpen].some((p) => starters.has(p.id))).toBe(false);
  });

  it('投手を代えると、新しい投手が投手の打順に入る', () => {
    const { match } = newMatch();
    const slot = match.teamA.lineupPositions.indexOf('P');
    const next = match.teamA.bullpen[0].id;
    expect(changePitcher(match, 'A', next)).toBe(true);
    expect(match.teamA.lineup[slot].id).toBe(next);
    expect(match.boxScoreA[next]).toBeDefined();
  });

  it('投手に代打を出すと、次の投手が決まるまで待ち、決めないまま投げれば控え投手が登板する', () => {
    const { match } = newMatch();
    const slot = match.teamA.lineupPositions.indexOf('P');
    const old = match.teamA.pitcher.player.id;
    expect(pinchHit(match, 'A', slot, match.teamA.bench.find((p) => p.position !== 'P')!.id)).toBe(true);
    const rng = new Rng('relief');
    for (let i = 0; i < 400 && !match.isBottom; i++) stepPitch(match, rng);
    expect(match.isBottom).toBe(true);
    expect([match.teamA.needsPitcher, match.teamA.pitcher.player.id]).toEqual([true, old]);
    stepPitch(match, rng);
    expect(match.teamA.pitcher.player.id).not.toBe(old);
    expect(match.teamA.lineup[slot].id).toBe(match.teamA.pitcher.player.id);
    expect(match.teamA.bench.some((p) => p.id === old)).toBe(false);
  });

  it('最後まで進めても、9人が重複せず試合が終わる', () => {
    const { match } = newMatch();
    const rng = new Rng('full');
    for (let i = 0; i < 6000 && !match.isGameOver; i++) stepPitch(match, rng);
    expect(match.isGameOver).toBe(true);
    for (const t of [match.teamA, match.teamB]) expect(new Set(t.lineup.map((p) => p.id)).size).toBe(9);
  });
});
