import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { overall } from '../src/core/lineup';
import { generateFreshmen } from '../src/core/newcomers';
import { allSchools, findSchool, schoolsOf } from '../src/core/schools';
import { bringRecruits, fameLabel, FAME_STAGES, invitesOn, rollInvites } from '../src/game/famePower';
import { startSeason } from '../src/game/season';
import { createNewGame, type GameState } from '../src/game/state';
import { nationalEventText } from './helpers/nationalText';

beforeEach(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }));
afterEach(() => vi.unstubAllGlobals());

/** 名声度が points の監督 */
function known(points: number, seed = 'known'): GameState {
  const s = createNewGame(schoolsOf('福岡県')[0], null, seed);
  s.season = startSeason(s.date);
  s.season.fame = { carry: { year: s.date.year, points: { [s.school.id]: points } }, years: {} };
  return s;
}

describe('名声度で起きること', () => {
  it('無名のうちは何も来ない。有名になるほど、強い県外の学校から、依頼が多く来る', () => {
    const top = new Map(allSchools().slice().sort((a, b) => b.total - a.total || (a.id < b.id ? -1 : 1)).map((x, i) => [x.id, i]));
    const counts = [0, 30, 120].map((points) => {
      const s = known(points);
      let n = 0;
      for (let year = 2026; year < 2036; year++) for (const month of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
        s.season!.fame!.carry!.year = month >= 9 ? year + 1 : year;
        const got = rollInvites(s, { year, month, day: 1 });
        if (month === 7 || month === 8) expect(got).toEqual([]);
        for (const x of got) {
          expect(x.prefecture).not.toBe('福岡県');
          expect(top.get(x.id)!).toBeLessThan(points === 30 ? 400 : 80);
        }
        n += got.length;
        s.date = { year, month, day: 28 };
        for (const x of got) expect(invitesOn(s)).toContain(findSchool(x.id));
      }
      return n;
    });
    expect(counts[0]).toBe(0);
    expect(counts[1]).toBeGreaterThan(20);
    expect(counts[2]).toBeGreaterThan(counts[1] * 2);
  });

  it('依頼は、次の月には残らない', () => {
    const s = known(500);
    expect(rollInvites(s, { year: 2026, month: 5, day: 1 })).toHaveLength(2);
    s.date = { year: 2026, month: 5, day: 31 };
    expect(invitesOn(s)).toHaveLength(2);
    s.date = { year: 2026, month: 6, day: 1 };
    expect(invitesOn(s)).toHaveLength(0);
  });

  it('有名な監督の所へは、県外から、ほかより力のある1年生が来る', () => {
    for (const [points, n] of [[0, 0], [30, 1], [500, 3]]) {
      const s = known(points);
      const make = () => generateFreshmen(s.school, 2026, s.worldSeed, { teamTotal: 40 });
      const [list, plain] = [make(), make()];
      const men = bringRecruits(s, list);
      expect(men).toHaveLength(n);
      expect(list.filter((p) => p.from)).toHaveLength(n);
      list.forEach((p, i) => (p.from ? expect(overall(p)).toBeGreaterThan(overall(plain[i]) + 3) : expect(p).toEqual(plain[i])));
    }
  });

  it('段階の言葉は、点の順に変わる', () => {
    expect(FAME_STAGES.map((x) => fameLabel(x.from))).toEqual(FAME_STAGES.map((x) => x.label));
    expect(fameLabel(29)).toBe('地元で評判');
  });

  it('日本代表の監督の選ばれ方と、名声度の点は、画面の言葉に出さない', () => {
    for (const text of nationalEventText()) expect(text).not.toMatch(/8強|いちばん高い|\dpt/);
  });
});
