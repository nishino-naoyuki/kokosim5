import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pitchVelocity } from '../src/core/abilities';
import { overall } from '../src/core/lineup';
import { createOpponentRoster, opponentCores, seasonOf } from '../src/core/opponents';
import { allSchools, schoolsOf } from '../src/core/schools';
import { playerRanking, prepareRanking, RANK_KEYS, type RankRole } from '../src/game/playerRanking';
import { createFixture } from '../src/game/fixture';
import { strengthOf as liveStrength } from '../src/game/strength';
import { createNewGame, type GameState } from '../src/game/state';
import { PREFECTURE_STADIUMS } from '../src/render/stadium';

let s: GameState;
beforeEach(() => { s = createNewGame(schoolsOf('福岡県')[0], null, 'player-ranking'); });
const PREF = '福岡県';

describe('選手のランキング', () => {
  it('名前と顔のない部員は、対戦する名簿と、並びも能力も同じ', () => {
    for (const x of schoolsOf(PREF).slice(1, 30)) for (const term of ['SUMMER', 'AUTUMN'] as const) {
      const full = createOpponentRoster(s.worldSeed, x, 2027, term);
      expect(opponentCores(s.worldSeed, x, { schoolYear: 2027, term }).map((p) => [p.position, p.abilities])).toEqual(full.map((p) => [p.position, p.abilities]));
    }
  });

  it('県の全員を1人ずつ調べた順位と、どの基準でも同じになる', () => {
    expect(prepareRanking(s, PREF, 0)).toBeLessThan(1);
    expect(prepareRanking(s, PREF, 60_000)).toBe(1);
    s.date = { year: 2026, month: 7, day: 1 };
    prepareRanking(s, PREF, 60_000);
    const { schoolYear, term, months } = seasonOf(s.date);
    const all = [...s.roster, ...schoolsOf(PREF).filter((x) => x.id !== s.school.id).flatMap((x) => createOpponentRoster(s.worldSeed, x, schoolYear, term, undefined, months))];
    for (const role of ['P', 'F'] as RankRole[]) for (const k of RANK_KEYS[role]) {
      const men = all.filter((p) => (p.position === 'P') === (role === 'P'));
      const of = (p: (typeof men)[number]) => k.id === 'total' ? overall(p) : k.id === 'velocity' ? pitchVelocity(p.abilities.arm, p.abilities.form, p.traits) : p.abilities[k.id as 'control'];
      const r = playerRanking(s, role, k.id, PREF, 100);
      expect(r.count).toBe(men.length);
      expect(r.top).toHaveLength(100);
      const at = RANK_KEYS[role].indexOf(k);
      const shown = (v: number) => (k.id === 'total' ? Math.round(Math.fround(v) * 100) : Math.round(v));
      const values = men.map((p) => shown(of(p))).sort((a, b) => b - a);
      expect(r.top.map((m) => shown(of(m.player)))).toEqual(values.slice(0, 100));
      for (const m of [...r.top, r.best!]) {
        expect(m.values[at]).toBeCloseTo(of(m.player), 3);
        expect(m.place).toBe(values.indexOf(shown(of(m.player))) + 1);
        expect(m.player.position === 'P').toBe(role === 'P');
      }
      expect(s.roster).toContain(r.best!.player);
    }
  });

  it('順位に出る選手は、練習試合で当たる選手と同じ', () => {
    prepareRanking(s, PREF, 60_000);
    for (const m of playerRanking(s, 'P', 'velocity', PREF, 12).top.filter((x) => !x.mine)) {
      const foe = createFixture(s, m.school, PREFECTURE_STADIUMS[PREF].main).roster.find((p) => p.id === m.player.id)!;
      expect([foe.name, foe.faceSeed, foe.grade, foe.abilities]).toEqual([m.player.name, m.player.faceSeed, m.player.grade, m.player.abilities]);
    }
  });

  it('ほかの県と全国には、その県の自校の選手を正しく入れる。自校が育てば順位に出る', () => {
    prepareRanking(s, '沖縄県', 60_000);
    expect(playerRanking(s, 'F', 'total', '沖縄県', 10).best).toBeNull();
    prepareRanking(s, PREF, 60_000);
    const p = s.roster.find((x) => x.position === 'SS')!;
    p.abilities.power = 100;
    const { top } = playerRanking(s, 'F', 'power', PREF, 3);
    expect([top[0].player.id, top[0].place, top[0].mine]).toEqual([p.id, 1, true]);
    // 月が変わったら、数え直す
    s.date = { year: s.date.year, month: 4, day: 30 };
    expect(prepareRanking(s, PREF, 0)).toBe(1);
    s.date = { year: s.date.year, month: 5, day: 1 };
    expect(prepareRanking(s, PREF, 0)).toBeLessThan(1);
  });

  it('全国表は、端末に残したものを読んでも同じ。月が変わったものや、中身の合わないものは使わない', async () => {
    const box = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v), removeItem: (k: string) => box.delete(k) });
    try {
      // 選手の作り方が違う、前の版の表が残っていても使わず、片付ける
      box.set('kokosim5.ranking.v1', '{}');
      s.date = { year: 2026, month: 10, day: 3 };
      expect(prepareRanking(s, null, 5)).toBeLessThan(1);
      while (prepareRanking(s, null, 200) < 1);
      const look = (r: typeof playerRanking, g: GameState) => (['P', 'F'] as const).flatMap((role) => RANK_KEYS[role].map((k) => {
        const { count, top, best } = r(g, role, k.id, null, 100);
        return [count, [...top, best!].map((m) => [m.place, m.player.id, ...m.values])];
      }));
      const before = look(playerRanking, s);
      expect(box.has('kokosim5.ranking.v1')).toBe(false);
      const [, raw] = [...box].find(([k]) => k.includes('ranking'))!;
      expect(raw.length).toBeLessThan(150_000);

      vi.resetModules();
      const again = await import('../src/game/playerRanking');
      const { strengthOf } = await import('../src/game/strength');
      expect(again.prepareRanking(s, null, 0)).toBe(1);
      expect(look(again.playerRanking, s)).toEqual(before);
      for (const x of allSchools().filter((_, i) => i % 97 === 0)) expect(strengthOf(s, x)).toEqual(liveStrength(s, x));

      vi.resetModules();
      expect((await import('../src/game/playerRanking')).prepareRanking({ ...s, date: { year: 2026, month: 11, day: 1 } }, null, 0)).toBeLessThan(1);
      vi.resetModules();
      const key = [...box.keys()].find((k) => k.includes('ranking'))!;
      const data = JSON.parse(raw);
      data.boards.P[0].top[0][2] += 50;
      box.set(key, JSON.stringify(data));
      expect((await import('../src/game/playerRanking')).prepareRanking(s, null, 0)).toBeLessThan(1);
    } finally {
      vi.unstubAllGlobals();
    }
  }, 60_000);
});
