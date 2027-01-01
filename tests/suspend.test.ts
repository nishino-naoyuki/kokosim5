import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fromGraphJson, toGraphJson } from '../src/core/graphJson';
import { Rng } from '../src/core/rng';
import { schoolsOf } from '../src/core/schools';
import { squadFor } from '../src/game/bench';
import { createCupFixture } from '../src/game/cupMatch';
import { billingTitles, createFixture, type Fixture } from '../src/game/fixture';
import { currentLineup } from '../src/game/lineup';
import { ownTired } from '../src/game/mound';
import { drawDate, drawQualifier, homeArea, matchToday, officialMatchDates } from '../src/game/qualifier';
import { advanceGame, createNewGame, game, loadSave, setGame, startTrialGame, type GameState } from '../src/game/state';
import { canSuspend, dropSuspended, openSuspended, setSuspendStore, SUSPEND_VERSION, suspendedInfo, takeLost, writeSuspended, type SuspendedMatch } from '../src/game/suspend';
import { manageCpuTactics } from '../src/match/cpuTactics';
import { changePitcher, createLiveMatch, pinchHit, stepPitch } from '../src/match/engine';
import type { LiveMatchState } from '../src/match/types';
import { PRACTICE_STADIUMS } from '../src/render/stadium';
import { continueHtml } from '../src/ui/heldMatch';

const KEY = 'kokosim5.suspend.v1';
const SAVE = 'kokosim5.save.v1';
let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  setSuspendStore(KEY);
  takeLost();
});
afterEach(() => vi.unstubAllGlobals());

const newGame = (seed = 'suspend'): GameState => {
  setGame(createNewGame(schoolsOf('鳥取県')[0], null, seed));
  return game();
};
/** 夏の地方大会の、自校の初戦の日 */
const cupDay = (): GameState => {
  const s = newGame();
  s.date = drawDate(s.date.year, homeArea(s.school).id);
  s.qualifier = drawQualifier(s);
  const [year, month, day] = [...officialMatchDates(s)][0].split('-').map(Number);
  s.date = { year, month, day };
  return s;
};
const start = (s: GameState, f: Fixture): LiveMatchState => createLiveMatch({
  matchId: 'm-1', ...billingTitles(f.billing), mercyRule: f.mercyRule, stadium: f.stadium,
  teamA: { id: f.opponent.id, name: f.opponent.name, prefecture: f.opponent.prefecture, isPlayerTeam: false, roster: f.roster, starters: f.starters, tired: f.tired, restAhead: f.restAhead, uniform: f.opponent.uniform },
  teamB: { id: s.school.id, name: s.school.name, prefecture: s.school.prefecture, isPlayerTeam: true, roster: f.billing.kind === 'TOURNAMENT' ? squadFor(s) : s.roster, starters: currentLineup(), tired: ownTired(s), uniform: s.school.uniform },
});
const practice = (s: GameState): Fixture => createFixture(s, schoolsOf('鳥取県')[1], PRACTICE_STADIUMS.practiceA);
const play = (m: LiveMatchState, rng: Rng, n = 3000): void => {
  if (m.isGameOver) throw new Error('もう終わった試合です');
  for (let i = 0; i < n && !m.isGameOver; i++) {
    // 監督の指示と交代も混ぜる
    if (m.balls + m.strikes === 0) m.offenseTactic = (['NORMAL', 'BUNT', 'STEAL', 'POWER'] as const)[(m.inning + m.outs) % 4];
    manageCpuTactics(m, rng);
    stepPitch(m, rng);
  }
};
const held = (match: LiveMatchState, fixture: Fixture, rng: Rng): SuspendedMatch => ({ match, fixture, rng: rng.save(), started: true, moves: [], seen: null, announced: [] });

describe('参照を保つ保存の形', () => {
  it('同じものを指す2か所・Map・Set・undefined・輪になったつながりが、そのまま戻る', () => {
    const p = { name: '投手', at: undefined, x: -0, y: 0.1 + 0.2, inf: Infinity };
    const src: Record<string, unknown> = { lineup: [p], bench: [p], by: new Map([['a', p]]), set: new Set([1, 'x']), list: [undefined, null, [1]] };
    src.self = src;
    const out = fromGraphJson(toGraphJson(src)) as any;
    expect(out).toEqual(src);
    expect(out.lineup[0]).toBe(out.bench[0]);
    expect(out.by.get('a')).toBe(out.bench[0]);
    expect(out.self).toBe(out);
    expect('at' in out.bench[0]).toBe(true);
  });
  it('保存できないものは、黙って落とさずに断る', () => {
    expect(() => toGraphJson({ f: () => 1 })).toThrow();
    expect(() => toGraphJson({ r: new Rng('x') })).toThrow();
  });
  it('乱数は、書き出した所から同じ続きが出る', () => {
    const a = new Rng('続き');
    for (let i = 0; i < 77; i++) a.next();
    const b = Rng.restore(JSON.parse(JSON.stringify(a.save())));
    expect(Array.from({ length: 50 }, () => b.normal())).toEqual(Array.from({ length: 50 }, () => a.normal()));
    expect(b.fork('枝').next()).toBe(a.fork('枝').next());
  });
});

describe('試合の中断と再開', () => {
  it.each([['練習試合', false], ['公式戦', true]] as const)('%sを何度中断しても、中断しなかったときと同じ試合になる', (_, official) => {
    const s = official ? cupDay() : newGame();
    const f = official ? createCupFixture(s)! : practice(s);
    const whole = start(s, f);
    const r1 = new Rng('試合');
    play(whole, r1);
    expect(whole.isGameOver).toBe(true);

    let m = start(s, f);
    let rng = new Rng('試合');
    let times = 0;
    while (!m.isGameOver) {
      play(m, rng, 23);
      if (m.isGameOver) break;
      expect(writeSuspended(held(m, f, rng))).toBe(true);
      const d = openSuspended(s)!;
      expect(toGraphJson(d.match) === toGraphJson(m)).toBe(true);
      expect(d.match).not.toBe(m);
      m = d.match;
      rng = Rng.restore(d.rng);
      times++;
    }
    expect(times).toBeGreaterThan(5);
    // 参照のつながりまで含めて比べる
    expect(toGraphJson(m) === toGraphJson(whole)).toBe(true);
    expect([m.scoreA, m.scoreB, m.playLog]).toEqual([whole.scoreA, whole.scoreB, whole.playLog]);
    expect(rng.save()).toEqual(r1.save());
  });

  it('代打と投手交代のあとに中断しても、同じ続きになる', () => {
    const s = newGame();
    const f = practice(s);
    const m = start(s, f);
    const rng = new Rng('交代');
    while (!(m.isBottom && m.inning === 3)) play(m, rng, 1);
    expect(pinchHit(m, m.teamB.id, m.teamB.currentBatterIndex % 9, m.teamB.bench[0].id)).toBe(true);
    while (m.isBottom) play(m, rng, 1);
    expect(changePitcher(m, m.teamB.id, m.teamB.bullpen[0].id)).toBe(true);
    writeSuspended(held(m, f, rng));
    const d = openSuspended(s)!;
    const rest = Rng.restore(d.rng);
    play(m, rng);
    play(d.match, rest);
    expect(toGraphJson(d.match) === toGraphJson(m)).toBe(true);
  });

  it('投手の成績と勝ち負けの、参照のつながりが切れない', () => {
    const s = newGame();
    const f = practice(s);
    const m = start(s, f);
    const rng = new Rng('つながり');
    while (!m.isGameOver && !(m.book.decision && m.book.runners.size)) play(m, rng, 1);
    writeSuspended(held(m, f, rng));
    const { book } = openSuspended(s)!.match;
    const all = [...book.A, ...book.B];
    expect(all.includes(book.decision!.winner) && all.includes(book.decision!.loser)).toBe(true);
    for (const r of book.runners.values()) expect(all.includes(r.pitcher)).toBe(true);
  });

  it('案内には、今の回と点数が出る', () => {
    const s = cupDay();
    const f = createCupFixture(s)!;
    const m = start(s, f);
    const rng = new Rng('案内');
    play(m, rng, 90);
    writeSuspended(held(m, f, rng));
    expect(suspendedInfo(s)).toMatchObject({ official: true, inning: m.inning, isBottom: m.isBottom, outs: m.outs, mine: m.scoreB, foe: m.scoreA, opponent: matchToday(s)!.match.opponent.name });
  });

  it('1試合ぶんの大きさは、端末に置ける', () => {
    const s = cupDay();
    const f = createCupFixture(s)!;
    const m = start(s, f);
    m.mercyRule = false;
    const rng = new Rng('大きさ');
    while (m.inning < 9) play(m, rng, 1);
    writeSuspended(held(m, f, rng));
    expect(store.get(KEY)!.length).toBeLessThan(700_000);
  });
});

describe('中断データの安全', () => {
  const suspend = (s = newGame()) => {
    const f = practice(s);
    const m = start(s, f);
    const rng = new Rng('安全');
    play(m, rng, 40);
    writeSuspended(held(m, f, rng));
    return s;
  };

  it('中断ができる前のセーブは、そのまま読める', () => {
    const s = newGame();
    const old = JSON.parse(store.get(SAVE)!);
    expect(old).not.toHaveProperty('suspend');
    expect(suspendedInfo(loadSave()!)).toBeNull();
    expect(takeLost()).toBeNull();
    expect(loadSave()!.roster).toEqual(s.roster);
  });

  it('壊れたデータは、それだけを捨てて、ゲームのセーブは残す', () => {
    for (const harm of [(t: string) => t.slice(0, t.length >> 1), () => 'こわれた', () => '{}\n[]', (t: string) => t.replace('"inning"', '"inninG"').replace('"isGameOver"', '"isGameover"')]) {
      const s = suspend();
      const before = store.get(SAVE);
      store.set(KEY, harm(store.get(KEY)!));
      expect(openSuspended(s)).toBeNull();
      expect(takeLost()).toBe('BROKEN');
      expect(takeLost()).toBeNull();
      expect(store.has(KEY)).toBe(false);
      expect(store.get(SAVE)).toBe(before);
      expect(loadSave()).not.toBeNull();
    }
  });

  it('版の違うデータは、捨てて知らせる', () => {
    const s = suspend();
    store.set(KEY, store.get(KEY)!.replace(`"v":${SUSPEND_VERSION}`, `"v":${SUSPEND_VERSION - 1}`));
    expect(suspendedInfo(s)).toBeNull();
    expect(takeLost()).toBe('OLD');
    expect(store.has(SAVE)).toBe(true);
  });

  it('別のゲーム・別の日の中断は出さない', () => {
    suspend();
    expect(suspendedInfo(newGame('べつ'))).toBeNull();
    const s = suspend();
    s.date = { ...s.date, day: s.date.day + 1 };
    expect(suspendedInfo(s)).toBeNull();
  });

  it('練習試合の中断中は日程が進まず、やめれば進む', () => {
    const s = suspend();
    const day = { ...s.date };
    expect(advanceGame(1).result).toMatchObject({ daysAdvanced: 0, stopReason: 'PRACTICE_MATCH' });
    expect(s.date).toEqual(day);
    dropSuspended();
    expect(advanceGame(1).result.daysAdvanced).toBe(1);
  });

  it('公式戦の中断中も日程は進まず、結果がつくと再開できなくなる', () => {
    const s = cupDay();
    const f = createCupFixture(s)!;
    const m = start(s, f);
    writeSuspended(held(m, f, new Rng('公')));
    expect(advanceGame(1).result.stopReason).toBe('OFFICIAL_MATCH');
    expect(suspendedInfo(s)).not.toBeNull();
  });

  it('「つづきから」では、試合の途中からかをたずねる。いいえで消しても、セーブは試合前のまま', () => {
    const s = suspend();
    const before = store.get(SAVE);
    const html = continueHtml(suspendedInfo(s)!);
    expect(html).toContain('試合の途中から再開しますか？');
    expect(html).toMatch(/data-act="abandon-match">いいえ.*data-act="resume-match">はい/);
    dropSuspended();
    expect(suspendedInfo(s)).toBeNull();
    expect(store.get(SAVE)).toBe(before);
  });

  it('空きがなくて書けないときは、前のデータを残して知らせる', () => {
    const s = suspend();
    const before = store.get(KEY);
    const d = openSuspended(s)!;
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: () => { throw new Error('quota'); }, removeItem: () => undefined });
    expect(writeSuspended(d)).toBe(false);
    expect(store.get(KEY)).toBe(before);
  });

  it('ゲームを消すと中断も消え、確認用のゲームでは書かない', () => {
    suspend();
    setGame(null);
    expect(store.has(KEY)).toBe(false);
    startTrialGame(createNewGame(schoolsOf('鳥取県')[0], null, 'x'));
    expect(canSuspend()).toBe(false);
  });
});
