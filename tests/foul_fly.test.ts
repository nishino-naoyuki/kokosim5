import { describe, expect, it } from 'vitest';
import { resolveFoulFly, type ResolvePhysicalBattedBallInput } from '../src/core/fieldingPhysics';
import { buildDhLineup } from '../src/core/lineup';
import { simulateGame, type TeamProfile } from '../src/core/matchSim';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { allSchools } from '../src/core/schools';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import { paNote } from '../src/match/paNote';
import type { LiveMatchState } from '../src/match/types';
import { STADIUMS } from '../src/render/stadium';

const legs = (v: number) => ({ speed: v, accel: v, reaction: v, judgment: v, fielding: v, arm: 50, control: 50, guts: 50 });
const team = (v: number) => Object.fromEntries(['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'].map((r) => [r, legs(v)]));
const ball = (exitVelocityKmh: number, launchAngleDeg: number, sprayAngleDeg: number, skill = 50, stadium = STADIUMS.koshien): ResolvePhysicalBattedBallInput => ({
  exitVelocityKmh, launchAngleDeg, sprayAngleDeg, stadium, defenseAttrs: team(skill),
  batterSpeed: 50, batterAccel: 50, batterReaction: 50, batterBats: 'R', outs: 0, bases: { b1: false, b2: false, b3: false },
});
const order = [...allSchools()].sort((a, b) => b.total - a.total);
const rosterOf = (at: number, id: string) => createOpponentRoster('foul', order[at], 2026, 'SUMMER', id, 3);
function match(seed: string, at = 800): LiveMatchState {
  const side = (id: string, i: number) => {
    const roster = rosterOf(at + i, id);
    return { id, name: id, prefecture: '福岡県', isPlayerTeam: false, uniform: order[0].uniform, roster, starters: buildDhLineup(roster) };
  };
  return createLiveMatch({ matchId: seed, tournamentTitle: '', roundName: '', stadium: { ...STADIUMS.koshien }, teamA: side('A', 0), teamB: side('B', 7) });
}

describe('ファウルフライ', () => {
  it('高く上がった近くの球は、捕手や一・三塁手が捕る。スタンドへ入る球や低い球は捕れない', () => {
    expect(resolveFoulFly(ball(80, 80, 150))?.primaryFielderRole).toBe('C');
    expect(resolveFoulFly(ball(90, 62, 52))?.primaryFielderRole).toBe('1B');
    expect(resolveFoulFly(ball(90, 62, -52))?.primaryFielderRole).toBe('3B');
    expect(resolveFoulFly(ball(120, 40, 150))).toBeNull();
    expect(resolveFoulFly(ball(130, 5, 50))).toBeNull();
  });

  it('捕れるかは野手の能力で変わる', () => {
    const caught = (skill: number) => {
      let n = 0;
      for (let ev = 85; ev <= 120; ev += 5) for (let la = 30; la <= 78; la += 6) for (const sp of [50, 60, 75, 100, 140]) n += Number(resolveFoulFly(ball(ev, la, sp, skill)) !== null);
      return n;
    };
    const [low, high] = [caught(15), caught(90)];
    expect(low).toBeGreaterThan(0);
    expect(high).toBeGreaterThan(low * 1.1);
  });

  it('試合では、打者がアウトになって次の打者へ移る。1試合に1〜2.2回ほど起きる', () => {
    const games = 40;
    let n = 0;
    for (let g = 0; g < games; g++) {
      const m = match(`f${g}`, 400 + g * 40);
      const rng = new Rng(`f${g}`);
      for (let i = 0; i < 1200 && !m.isGameOver; i++) {
        const [side, bat] = [m.isBottom, m.isBottom ? m.teamB : m.teamA];
        const [at, outs, strikes] = [bat.currentBatterIndex, m.outs, m.strikes];
        const o = stepPitch(m, rng);
        if (o.ballResult === 'FOUL') {
          expect(o.outsAdded).toBe(0);
          expect(m.strikes).toBe(Math.min(2, strikes + 1));
        }
        if (!o.tracking.foulFly) continue;
        n++;
        expect(Math.abs(o.tracking.sprayAngleDeg!)).toBeGreaterThan(45);
        expect(o.outsAdded).toBeGreaterThan(0);
        expect(bat.currentBatterIndex).toBe((at + 1) % bat.lineup.length);
        expect(m.balls + m.strikes).toBe(0);
        if (outs + o.outsAdded >= 3 && !m.isGameOver) expect(m.isBottom).not.toBe(side);
        expect(o.description).toContain('ファウルフライ');
      }
    }
    expect(n / games).toBeGreaterThan(1);
    expect(n / games).toBeLessThan(2.2);
  }, 60_000);

  it('打席の記録は「捕邪」のように書く', () => {
    expect(paNote('FLYOUT', { primaryFielderRole: 'C', foulFly: true })).toBe('捕邪');
    expect(paNote('FLYOUT', { primaryFielderRole: 'C' })).toBe('捕飛');
  });
});

describe('甲子園の本塁打', () => {
  it('他校どうしの計算でも、広い甲子園球場では各地の球場より減り、強豪どうしで1試合0.5本に届かない', () => {
    const profile = (at: number, id: string): TeamProfile => {
      const r = rosterOf(at, id);
      return { id, name: id, lineup: r.filter((p) => p.position !== 'P').sort((a, b) => b.abilities.contact - a.abilities.contact).slice(0, 9), pitchers: r.filter((p) => p.position === 'P') };
    };
    const pairs = Array.from({ length: 12 }, (_, i) => [profile(i * 4, 'A'), profile(i * 4 + 2, 'B')] as const);
    const homers = (koshien: boolean) => {
      let n = 0;
      for (let i = 0; i < 6000; i++) {
        const g = simulateGame(...pairs[i % 12], new Rng(`k${i}`), false, koshien);
        for (const b of [g.boxA, g.boxB]) for (const [, l] of b.bat) n += l.hr;
      }
      return n / 6000;
    };
    const [wide, plain] = [homers(true), homers(false)];
    expect(wide).toBeLessThan(plain * 0.8);
    expect(wide).toBeLessThan(0.5);
    expect(wide).toBeGreaterThan(0.08);
  }, 60_000);
});
