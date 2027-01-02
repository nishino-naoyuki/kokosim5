import { describe, expect, it } from 'vitest';
import { battersOf, buildDhLineup, overall } from '../src/core/lineup';
import { simulateGame, type TeamProfile } from '../src/core/matchSim';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { chooseReliever, tiredDrop } from '../src/core/pitcherRest';
import { allSchools } from '../src/core/schools';
import type { Player } from '../src/core/types';
import { manageCpuTeams } from '../src/match/cpuManager';
import { sendCpuMessengers } from '../src/match/cpuMessenger';
import { manageCpuTactics } from '../src/match/cpuTactics';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import { STADIUMS } from '../src/render/stadium';

const order = [...allSchools()].sort((a, b) => b.total - a.total);
const uniform = order[0].uniform;
const rosterOf = (at: number, id: string) => createOpponentRoster('same', order[at], 2026, 'SUMMER', id, 3);
const aceOf = (r: Player[]) => r.filter((p) => p.position === 'P').sort((a, b) => overall(b) - overall(a))[0];
/** エースだけを、決めた能力の投手に入れ替える */
const withAce = (r: Player[], level: number): Player[] => {
  const ace = aceOf(r);
  return r.map((p) => (p === ace ? { ...p, abilities: { ...p.abilities, arm: level, form: level, control: level, breaking: level, stamina: level } } : p));
};
function profile(id: string, r: Player[]): TeamProfile {
  const slots = buildDhLineup(r);
  const man = (x: string) => r.find((p) => p.id === x)!;
  const bats = battersOf(slots);
  const ace = man(slots.find((l) => l.pos === 'P')!.playerId);
  return { id, name: id, lineup: bats.map((l) => man(l.playerId)), pitchers: [ace, ...r.filter((p) => p.position === 'P' && p !== ace).sort((a, b) => overall(b) - overall(a)).slice(0, 4)], dh: bats.findIndex((l) => l.pos === 'DH') };
}
interface Tally { k: number; bb: number; h: number; outs: number; runs: number; wins: number; games: number }
const none = (): Tally => ({ k: 0, bb: 0, h: 0, outs: 0, runs: 0, wins: 0, games: 0 });
/** 後攻の投手陣の成績を足す */
function sim(a: Player[], b: Player[], seed: string, t: Tally): void {
  const g = simulateGame(profile('A', a), profile('B', b), new Rng(seed));
  t.games++;
  t.runs += g.scoreA;
  t.wins += Number(g.winnerId === 'B');
  for (const [, l] of g.boxB.pit) for (const k of ['k', 'bb', 'h', 'outs'] as const) t[k] += l[k];
}
function live(a: Player[], b: Player[], seed: string, t: Tally): void {
  const team = (id: string, roster: Player[]) => ({ id, name: id, prefecture: '福岡県', isPlayerTeam: false, uniform, roster, starters: buildDhLineup(roster) });
  const m = createLiveMatch({ matchId: seed, tournamentTitle: '', roundName: '', stadium: { ...STADIUMS.koshien }, teamA: team('A', a), teamB: team('B', b) });
  const rng = new Rng(seed);
  for (let i = 0; i < 1500 && !m.isGameOver; i++) {
    manageCpuTeams(m);
    sendCpuMessengers(m);
    manageCpuTactics(m, rng);
    stepPitch(m, rng);
  }
  t.games++;
  t.runs += m.scoreA;
  t.wins += Number(m.scoreB > m.scoreA);
  for (const { line } of m.book.B) for (const k of ['k', 'bb', 'h', 'outs'] as const) t[k] += line[k];
}
const per9 = (t: Tally, k: 'k' | 'bb' | 'h') => (t[k] * 27) / t.outs;

describe('他校どうしの計算と、自校の試合の計算は、同じ選手なら同じくらいの結果になる', () => {
  it.each([45, 65, 85])('エースの能力が%iのときの、9回あたりの三振・四球・被安打', (level) => {
    const [s, l] = [none(), none()];
    for (let i = 0; i < 600; i++) sim(rosterOf(1200 + (i % 12) * 3, 'A'), withAce(rosterOf(1201 + (i % 12) * 3, 'B'), level), `s${i}`, s);
    for (let i = 0; i < 120; i++) live(rosterOf(1200 + (i % 12) * 3, 'A'), withAce(rosterOf(1201 + (i % 12) * 3, 'B'), level), `l${i}`, l); // 48試合では、偶然だけで被安打が1.5ずれることがある
    expect(Math.abs(per9(s, 'k') - per9(l, 'k'))).toBeLessThan(1.4);
    expect(Math.abs(per9(s, 'bb') - per9(l, 'bb'))).toBeLessThan(1.2);
    expect(Math.abs(per9(s, 'h') - per9(l, 'h'))).toBeLessThan(1.5);
  }, 150_000);

  it('打者も守備も同じまま、エースだけがよくなると、失点が減り、三振と勝ちが増える。それでも負けることはある', () => {
    const rows = [45, 60, 75, 90].map((level) => {
      const t = none();
      for (let i = 0; i < 1200; i++) sim(rosterOf(1200 + (i % 12) * 3, 'A'), withAce(rosterOf(1201 + (i % 12) * 3, 'B'), level), `w${i}`, t);
      return { runs: t.runs / t.games, k: per9(t, 'k'), win: t.wins / t.games };
    });
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i].runs).toBeLessThan(rows[i - 1].runs - 0.4);
      expect(rows[i].k).toBeGreaterThan(rows[i - 1].k + 1);
      expect(rows[i].win).toBeGreaterThan(rows[i - 1].win + 0.03);
    }
    expect(rows[3].win).toBeLessThan(0.97);
  });
});

describe('投手の疲れと交代', () => {
  const r = rosterOf(900, 'R');
  const ace = { ...aceOf(withAce(r, 80)) };
  const now = { player: aceOf(withAce(r, 50)), pitches: 60, left: 0.5, runs: 1, runsThisInning: 0, starter: true };

  it('球の力は、残りの体力が4分の1を切ってから落ちる', () => {
    expect([1, 0.5, 0.25].map(tiredDrop)).toEqual([0, 0, 0]);
    expect(tiredDrop(0.1)).toBeGreaterThan(0);
    expect(tiredDrop(0)).toBe(12);
  });

  it('休ませていたエースは、接戦の終盤に出る。序盤や、点差の開いた試合、疲れの残る日には出ない', () => {
    const pick = (inning: number, lead: number, tired = 0) => chooseReliever(now, () => [ace], { [ace.id]: tired }, { inning, lead });
    expect(pick(8, 1)).toBe(ace);
    expect(pick(4, 1)).toBeNull();
    expect(pick(8, 6)).toBeNull();
    expect(pick(8, 1, 0.8)).toBeNull();
  });
});
