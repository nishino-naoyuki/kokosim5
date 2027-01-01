import { beforeEach, describe, expect, it } from 'vitest';
import { traitsOf, type TraitId } from '../src/core/traits';
import type { Play } from '../src/match/highlights';
import type { PaResultTile } from '../src/match/types';
import { answer, fireById, happenOn, yearPlan } from '../src/game/happenings/engine';
import { changeOf, DEEDS, TRAIT_MAX, type DeedId } from '../src/game/happenings/traitNews';
import { createNewGame, type GameState } from '../src/game/state';
import { deedsIn, traitsAfterMatch, type DeedGame } from '../src/game/traitDeeds';
import { schoolsOf } from '../src/core/schools';

beforeEach(() => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
});
const make = (seed = 'deed'): GameState => {
  const s = createNewGame(schoolsOf('福岡県')[0], null, seed);
  for (const p of s.roster) p.traits = [];
  return s;
};
const play = (over: Partial<Play>): Play => ({ inning: 1, bottom: true, outs: 0, on: [false, false, false], batter: '', pitcher: '', runs: 0, lead: 0, scoreA: 0, scoreB: 0, changed: false, over: false, ...over });
/** 1人の打者が、続けて打席に立った試合 */
function batGame(s: GameState, tiles: (Partial<Play> & { tile: PaResultTile })[], more: Partial<DeedGame['bat'][number]> = {}): DeedGame {
  const player = s.roster.find((p) => p.position === 'SS')!;
  const h = tiles.filter((t) => ['HIT', '2B', '3B', 'HR'].includes(t.tile)).length;
  return {
    key: 'g', practice: false, bottom: true, pit: [], tilesOf: () => tiles.map((t) => t.tile),
    plays: tiles.map((t, i) => play({ inning: i * 2 + 1, batter: player.name.family, ...t })),
    bat: [{ player, pos: '(遊)', steals: 0, turns: tiles.map((t, i) => ({ inning: t.inning ?? i * 2 + 1 })), line: { h, hr: tiles.filter((t) => t.tile === 'HR').length, k: tiles.filter((t) => t.tile === 'K').length, rbi: tiles.reduce((n, t) => n + (t.runs ?? 0), 0) }, ...more }],
  };
}
const ids = (g: DeedGame): DeedId[] => deedsIn(g).map((d) => d.id);
const FULL: Play['on'] = [true, true, true];
const SECOND: Play['on'] = [false, true, false];

describe('試合の活躍で、特性が付く・消える', () => {
  it('活躍がなければ何も起きず、あればその中身に合うものになる', () => {
    const s = make();
    expect(ids(batGame(s, [{ tile: 'HIT' }, { tile: 'GROUNDOUT' }, { tile: 'K' }]))).toEqual([]);
    expect(ids(batGame(s, [{ tile: '2B', on: FULL, runs: 2 }]))).toContain('DEED_LOADED');
    expect(ids(batGame(s, [{ tile: 'HIT', on: SECOND, runs: 1 }, { tile: 'HIT', on: SECOND, runs: 1 }]))).toContain('DEED_CLUTCH');
    expect(ids(batGame(s, [{ tile: 'HR', inning: 8, lead: -1, runs: 1 }]))).toContain('DEED_COMEBACK');
    expect(ids(batGame(s, [{ tile: 'HR', runs: 1 }, { tile: 'HR', runs: 1 }]))).toContain('DEED_SLUGGER');
    expect(ids(batGame(s, [{ tile: 'HIT', on: SECOND, runs: 1 }], { pos: '打左' }))).toContain('DEED_PINCH');
    expect(ids(batGame(s, [{ tile: 'K' }], { steals: 1 }))).toEqual(['DEED_STEAL']);
  });

  it('完封した投手と捕手、三振を多く取った投手', () => {
    const s = make();
    const [player, catcher] = [s.roster.find((p) => p.position === 'P')!, s.roster.find((p) => p.position === 'C')!];
    const plays = Array.from({ length: 27 }, (_, i) => play({ bottom: false, inning: Math.floor(i / 3) + 1, tile: i % 2 ? 'K' : 'FLYOUT', pitcher: player.name.family }));
    const g: DeedGame = { key: 'p', practice: false, bottom: true, plays, tilesOf: () => [], pit: [{ player, line: { outs: 27, k: 13 } }], bat: [{ player: catcher, pos: '(捕)', steals: 0, turns: [], line: { h: 0, hr: 0, k: 0, rbi: 0 } }] };
    expect(new Set(ids(g))).toEqual(new Set(['DEED_CATCHER', 'DEED_SHUTOUT', 'DEED_STRIKEOUT', 'DEED_START', 'DEED_WEIGHT']));
  });

  it('弱点があれば先に消え、3つ持つ選手・役の違う選手には付かない', () => {
    const p = make().roster.find((x) => x.position === 'SS')!;
    const has = (...traits: TraitId[]) => ({ ...p, traits });
    expect(changeOf(has('CHANCE_DOWN'), 'DEED_CLUTCH')).toEqual({ trait: 'CHANCE_DOWN', on: false });
    expect(changeOf(has(), 'DEED_CLUTCH')).toEqual({ trait: 'CHANCE_UP', on: true });
    expect(changeOf(has('CHANCE_UP'), 'DEED_CLUTCH')).toBeNull();
    expect(changeOf(has('PULL', 'OPPO', 'RICH'), 'DEED_CLUTCH')).toBeNull();
    expect(changeOf(has(), 'DEED_STRIKEOUT')).toBeNull();
    expect(changeOf(has(), 'DEED_CATCHER')).toBeNull();
    for (const d of Object.values(DEEDS)) expect(d.up).toBeTruthy();
  });

  it('同じ試合なら同じ結果で、毎回は付かない。練習試合では付きにくい', () => {
    const count = (practice: boolean, weak = false) => {
      let n = 0;
      for (let i = 0; i < 1200; i++) {
        const s = make(`d${i % 5}`);
        const p = s.roster.find((x) => x.position === 'SS')!;
        if (weak) p.traits = ['STEAL_DOWN'];
        const g = { ...(weak ? batGame(s, [{ tile: 'K' }], { steals: 2 }) : batGame(s, [{ tile: '2B', on: FULL, runs: 2 }])), key: `g${i}`, practice };
        const copy = structuredClone(s);
        // 起きやすさを見るので、1年度に1度の決まりは外しておく（毎回、新しいゲーム）
        const got = traitsAfterMatch(s, g);
        expect(traitsAfterMatch(copy, g)).toBe(got);
        expect(copy.roster).toEqual(s.roster);
        if (!got) continue;
        n++;
        expect(p.traits).toEqual(weak ? [] : ['LOADED']);
        expect(s.happen!.waiting.at(-1)!.open).toContain(p.name.family);
      }
      return n / 1200;
    };
    const [real, practice] = [count(false), count(true)];
    expect(real).toBeGreaterThan(0.01);
    expect(real).toBeLessThan(0.045);
    // 弱点は、活躍すれば消えやすい
    expect(count(false, true)).toBeGreaterThan(real * 2);
    expect(practice).toBeLessThan(real * 0.6);
    expect(practice).toBeGreaterThan(0);
  }, 60_000);

  it('活躍で特性が変わるのは、1年度に1度まで', () => {
    const s = make('once');
    let n = 0;
    for (let i = 0; i < 600; i++) n += Number(!!traitsAfterMatch(s, { ...batGame(s, [{ tile: '2B', on: FULL, runs: 2 }]), key: `o${i}` }));
    expect(n).toBe(1);
    s.date = { ...s.date, year: s.date.year + 1 };
    for (const p of s.roster) p.traits = [];
    for (let i = 0; i < 600; i++) n += Number(!!traitsAfterMatch(s, { ...batGame(s, [{ tile: '2B', on: FULL, runs: 2 }]), key: `p${i}` }));
    expect(n).toBe(2);
  });
});

describe('日程の中のできごと', () => {
  it('付きっきりで教えると、弱点が消えやすい', () => {
    const gone = (id: string, choice: string, weak: TraitId) => {
      let n = 0;
      for (let i = 0; i < 80; i++) {
        const s = make('w');
        const p = s.roster.find((x) => x.position === 'SS')!;
        p.traits = [weak];
        fireById(s, id, s.date, `k${i}`);
        answer(s, `k${i}`, choice);
        n += Number(traitsOf(p).length === 0);
      }
      return n / 80;
    };
    expect(gone('TRAIT_WORK', 'COACH', 'WHIFF')).toBeGreaterThan(gone('TRAIT_WORK', 'SELF', 'WHIFF') + 0.1);
    expect(gone('TRAIT_BODY', 'MEAL', 'FRAIL')).toBeGreaterThan(gone('TRAIT_BODY', 'SLEEP', 'FRAIL') + 0.1);
  });

  it('コツをつかむと、その役のプラスの特性が1つ増え、3つを超えない', () => {
    const s = make('k');
    for (let i = 0; i < 60; i++) fireById(s, 'TRAIT_KNACK', s.date, `k${i}`);
    for (const p of s.roster) expect(traitsOf(p).length).toBeLessThanOrEqual(TRAIT_MAX);
    expect(s.roster.flatMap((p) => p.traits)).toHaveLength(60);
  });

  it('金持ちの部員がいれば、年に3度ほど寄付が届く。いなければ届かない', () => {
    const gifts = (rich: boolean): number => {
      const s = make('rich');
      if (rich) s.roster[3].traits = ['RICH'];
      let n = 0;
      for (let y = 2026; y < 2046; y++) for (const slot of yearPlan(s.worldSeed, y).filter((x) => x.group === 'RICH')) {
        const [year, month, day] = slot.date.split('-').map(Number);
        s.happen!.late = [];
        const before = s.funds;
        happenOn(s, { year, month, day }, false);
        for (const c of s.happen!.waiting) if (c.id === 'RICH_GIFT') { n++; expect(s.funds - before).toBeGreaterThanOrEqual(80_000); }
        s.happen!.waiting = [];
      }
      return n / 20;
    };
    expect(gifts(false)).toBe(0);
    const n = gifts(true);
    expect(n).toBeGreaterThan(1.8);
    expect(n).toBeLessThanOrEqual(3);
  });
});
