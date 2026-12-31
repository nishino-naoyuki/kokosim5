import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { createOpponentRoster } from '../src/core/opponents';
import { allSchools } from '../src/core/schools';
import { createLiveMatch } from '../src/match/engine';
import { GRAND_SHOWS, homeTagThrower, LOCAL_SHOW, messengerStyle, messengerStyles, rotate, showcaseCuts, showEventOf, type ShowEvent } from '../src/match/showcase';
import { tensionCuts, type TensionView } from '../src/match/tension';
import { playableCuts } from '../src/render/showcase/showcaseScene';
import { PRACTICE_STADIUMS, STADIUMS } from '../src/render/stadium';
import { makeCheerScene } from '../src/ui/cheerScenes';

const EVENTS: ShowEvent[] = ['SCORE', 'HOMERUN', 'TAG_OUT', 'VICTORY'];
const seeds = Array.from({ length: 30 }, (_, i) => `game${i}`);
const run = (event: ShowEvent, grand: boolean, seed: string, n: number) =>
  Array.from({ length: n }, (_, nth) => showcaseCuts({ event, grand, seed, nth, onBase: true }).join());

describe('プレーのあとの見せ方', () => {
  it('地方大会は、いつも同じ1通り', () => {
    for (const e of EVENTS) {
      const seen = new Set(seeds.flatMap((s) => run(e, false, s, 8)));
      expect([...seen]).toEqual([LOCAL_SHOW[e].join()]);
    }
    for (const kind of ['OFFENSE', 'DEFENSE'] as const) {
      expect(new Set(seeds.flatMap((s) => [0, 1, 2, 3].map((n) => messengerStyle(kind, false, s, n))))).toEqual(new Set(['BASIC']));
    }
  });
  it('全国大会は、ひと回りするまで同じものを出さず、続けて同じにもしない', () => {
    for (const e of EVENTS) {
      const kinds = GRAND_SHOWS[e].length;
      expect(kinds).toBeGreaterThanOrEqual(3);
      for (const s of seeds) {
        const list = run(e, true, s, kinds * 3);
        expect(new Set(list.slice(0, kinds)).size).toBe(kinds);
        for (let i = 1; i < list.length; i++) expect(list[i]).not.toBe(list[i - 1]);
      }
    }
    for (const kind of ['OFFENSE', 'DEFENSE'] as const) {
      const n = messengerStyles(kind, true).length;
      expect(n).toBeGreaterThanOrEqual(3);
      for (const s of seeds) expect(new Set(Array.from({ length: n }, (_, i) => messengerStyle(kind, true, s, i))).size).toBe(n);
    }
  });
  it('試合が変わると、出る順番も変わる', () => {
    expect(new Set(seeds.map((s) => rotate(6, s, 0))).size).toBeGreaterThan(3);
  });
  it('打者が塁にいなければ、塁上の打者は映さない', () => {
    for (let nth = 0; nth < 6; nth++) expect(showcaseCuts({ event: 'SCORE', grand: true, seed: 'a', nth, onBase: false })).not.toContain('BATTER_BASE');
  });
  it('学校のグラウンドには応援団がいないので、残りのカットだけを見せる', () => {
    expect(PRACTICE_STADIUMS.schoolGround.isSchoolGround).toBe(true);
    for (const e of EVENTS) {
      for (const cuts of GRAND_SHOWS[e]) {
        expect(playableCuts(cuts, STADIUMS.koshien)).toEqual(cuts);
        expect(playableCuts(cuts, PRACTICE_STADIUMS.schoolGround).some((c) => c.startsWith('STAND') || c === 'TAG_STAND')).toBe(false);
      }
    }
  });
});

describe('見せ方は、出た結果に従う', () => {
  const top = allSchools().slice().sort((a, b) => b.total - a.total);
  const uniform = { capColor: '#000', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#000' };
  const team = (id: string, i: number) => ({ id, name: top[i].name, prefecture: '', isPlayerTeam: false, uniform, roster: createOpponentRoster('show', top[i], 2026, 'SUMMER', id) });
  const match = createLiveMatch({ matchId: 'show', tournamentTitle: '', roundName: '', stadium: STADIUMS.koshien, teamA: team('A', new Rng('x').int(0, 20)), teamB: team('B', 25) });
  it('返球で刺したときだけ、本塁タッチアウトの場面になる', () => {
    const out = makeCheerScene(match, 'homeOut', '1')!;
    expect(showEventOf(out.outcome, false)).toBe(out.outcome.runsScored > 0 ? 'SCORE' : 'TAG_OUT');
    expect(homeTagThrower(out.outcome)).toBe(out.outcome.tracking.primaryFielderRole);
    const safe = makeCheerScene(match, 'homeSafe', '1')!;
    expect(showEventOf(safe.outcome, false)).toBe('SCORE');
    expect(homeTagThrower(safe.outcome)).toBeNull();
  });
  it('本塁打・凡打・試合が終わったプレー', () => {
    const hr = makeCheerScene(match, 'hr', '1')!.outcome;
    expect(showEventOf(hr, false)).toBe('HOMERUN');
    expect(showEventOf(hr, true)).toBeNull();
    expect(showEventOf(makeCheerScene(match, 'fly', '1')!.outcome, false)).toBeNull();
  });
});

describe('緊迫の場面の見せ方', () => {
  const view: TensionView = { inning: 9, isBottom: true, outs: 2, balls: 0, strikes: 0, scoreA: 3, scoreB: 3, bases: { b1: null, b2: {} as never, b3: null } };
  it('どの段階も4通り以上あり、続けて同じにならない', () => {
    for (const count of [{}, { strikes: 2 }, { strikes: 2, balls: 3 }]) {
      const list = Array.from({ length: 8 }, (_, nth) => tensionCuts({ ...view, ...count }, new Set(), true, nth)!.cuts.join());
      expect(new Set(list).size).toBeGreaterThanOrEqual(4);
      for (let i = 1; i < list.length; i++) expect(list[i]).not.toBe(list[i - 1]);
    }
  });
  it('地方大会では、祈る生徒と応援団を出さず、それでも何かは映す', () => {
    for (const count of [{}, { strikes: 2 }, { strikes: 2, balls: 3 }]) {
      for (let nth = 0; nth < 4; nth++) {
        const { cuts } = tensionCuts({ ...view, ...count }, new Set(), false, nth)!;
        expect(cuts.length).toBeGreaterThan(0);
        expect(cuts.some((c) => /^(PRAY|CHANT)/.test(c))).toBe(false);
      }
    }
  });
});
