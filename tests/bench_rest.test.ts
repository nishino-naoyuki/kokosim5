import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BENCH_SIZE } from '../src/core/bench';
import { conditionOn, nextCondition } from '../src/core/condition';
import { canRestStarter, chooseStarter, tiredness, tiredOf } from '../src/core/pitcherRest';
import { Rng } from '../src/core/rng';
import { schoolsOf } from '../src/core/schools';
import type { Player } from '../src/core/types';
import { benchDue, benchEvent, benchOf, canEditBench, cupKey, decideBench, ensureBench, squadFor, suggestBench } from '../src/game/bench';
import { leaderOf } from '../src/game/ceremony';
import { createCupFixture } from '../src/game/cupMatch';
import { createFixture } from '../src/game/fixture';
import { currentLineup } from '../src/game/lineup';
import { currentCup, drawQualifier, matchToday } from '../src/game/qualifier';
import { advanceGame, createNewGame, game, setGame, type GameState } from '../src/game/state';
import { PRACTICE_STADIUMS } from '../src/render/stadium';

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

function start(day = 26): GameState {
  const g = createNewGame(schoolsOf('鳥取県')[0], '監督', 'bench');
  g.date = { year: 2026, month: 6, day };
  g.quota.unlimited = true;
  g.assignments = Object.fromEntries(g.roster.map((p) => [p.id, 'REST' as const]));
  if (day >= 25) g.qualifier = drawQualifier(g);
  setGame(g);
  return game();
}

describe('ベンチ入りの20人', () => {
  it('初戦の1週間前に知らせがあり、決めるまで試合の前の日にもう一度だけ知らせる', () => {
    const s = start();
    const first = currentCup(s)!.next!.date;
    const [ev] = benchEvent(s);
    expect(ev.kind).toBe('BENCH_SELECTION');
    expect(Date.UTC(2026, first.month - 1, first.day) - Date.UTC(2026, ev.month - 1, ev.day)).toBe(7 * 86400000);
    let asked = 0;
    for (let i = 0; i < 40 && !matchToday(s); i++) if (advanceGame(1).event?.kind === 'BENCH_SELECTION') asked++;
    expect(asked).toBe(2);
    // 決めないまま当日になれば、監督まかせで決まる
    expect(benchDue(s)).not.toBeNull();
    ensureBench(s);
    expect(benchOf(s)).toHaveLength(BENCH_SIZE);
  });

  it('おすすめは、20人に1〜20番が1人ずつ。人数や番号が合わなければ決まらない', () => {
    const s = start();
    const numbers = suggestBench(s);
    expect(Object.values(numbers).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    const [a, b] = Object.keys(numbers);
    expect(decideBench(s, { ...numbers, [a]: numbers[b] })).toBe(false);
    const { [a]: _, ...short } = numbers;
    expect(decideBench(s, short)).toBe(false);
    expect(s.bench).toBeUndefined();
  });

  it('決めると、公式戦に出られるのは20人だけになる。夏は受け取った選手だけ調子と度胸が上がる', () => {
    const s = start();
    currentLineup();
    const numbers = suggestBench(s);
    // スタメンの1人を外す
    const out = s.lineup![0].playerId;
    const sub = s.roster.find((p) => !numbers[p.id])!;
    numbers[sub.id] = numbers[out];
    delete numbers[out];
    const guts = new Map(s.roster.map((p) => [p.id, p.abilities.guts]));
    expect(decideBench(s, numbers)).toBe(true);
    expect(s.bench!.cup).toBe(cupKey(currentCup(s)!));
    expect(squadFor(s)).toHaveLength(20);
    expect(currentLineup().some((l) => l.playerId === out)).toBe(false);
    for (const p of s.roster) {
      expect(p.abilities.guts).toBe(numbers[p.id] ? Math.min(100, guts.get(p.id)! + 3) : guts.get(p.id));
      expect(numbers[p.id] ? s.jersey[p.id] : s.jersey[p.id] > 20).toBe(numbers[p.id] ?? true);
    }
    expect(canEditBench(s)).toBe(true);
    // 決め直しても、効果は重ならない
    expect(decideBench(s, suggestBench(s))).toBe(true);
    expect(s.roster.every((p) => p.abilities.guts <= Math.min(100, guts.get(p.id)! + 3))).toBe(true);
  });

  it('相手校も20人で、背番号は1〜20', () => {
    const s = start();
    while (!matchToday(s)) advanceGame(1);
    const f = createCupFixture(s)!;
    expect(f.roster).toHaveLength(20);
    expect(f.roster.map((p) => f.jersey[p.id]).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(f.starters.every((l) => f.roster.some((p) => p.id === l.playerId))).toBe(true);
  });

  it('主将は最上級生から選ばれる', () => {
    expect(leaderOf(start().roster).grade).toBe(3);
  });
});

describe('投手の疲れ', () => {
  const p = { abilities: { stamina: 60 } } as Player;
  it('多く投げるほど、間が短いほど残り、日がたてば0に戻る', () => {
    const left = (pitches: number, days: number) => tiredness(p, [{ day: 100, pitches }], 100 + days);
    expect(left(120, 1)).toBeGreaterThan(left(60, 1));
    expect(left(120, 1)).toBeGreaterThan(left(120, 3));
    expect(left(120, 1)).toBeGreaterThan(0.4);
    expect(left(120, 8)).toBe(0);
    // 連投は重なる
    expect(tiredness(p, [{ day: 100, pitches: 100 }, { day: 101, pitches: 100 }], 102)).toBeGreaterThan(left(100, 1));
  });

  it('CPUは、疲れたエースを休ませる。決勝では、多少疲れていてもエースを立てる', () => {
    const s = start();
    const arms = s.roster.filter((x) => x.position === 'P').map((x, i) => ({ ...x, abilities: { ...x.abilities, stamina: 60, control: 70 - i * 3, breaking: 70 - i * 3, arm: 70 - i * 3 } }));
    const day = 200;
    const spent = tiredOf(arms, (id) => (id === arms[0].id ? [{ day: day - 1, pitches: 140 }] : undefined), day);
    expect(chooseStarter(arms, {}, { edge: 0, last: false })!.id).toBe(arms[0].id);
    expect(chooseStarter(arms, spent, { edge: 0, last: false })!.id).not.toBe(arms[0].id);
  });

  it('大差のときだけ、先発を早めに下ろせる', () => {
    expect(canRestStarter(6, 8, 80)).toBe(true);
    expect(canRestStarter(6, 2, 80)).toBe(false);
    expect(canRestStarter(3, 8, 40)).toBe(false);
  });
});

describe('調子の移り変わり', () => {
  const man = (condition: number, extra: Partial<Player> = {}) => ({ condition, fatigue: 0, personality: 'MYPACE', ...extra }) as Player;
  const run = (from: number, days: number, extra: Partial<Player> = {}, rest = false) => {
    let sum = 0;
    for (let k = 0; k < 400; k++) {
      const p = man(from, extra);
      for (let d = 0; d < days; d++) p.condition = nextCondition(p, { rest, cheer: 0 }, new Rng(`c/${k}/${d}`));
      sum += p.condition;
    }
    return sum / 400;
  };
  it('絶好調は少しずつ普通へ戻り、疲れていると下がり、休むと上がる', () => {
    expect(run(5, 7)).toBeGreaterThan(1.2);
    expect(run(5, 40)).toBeLessThan(0.6);
    expect(run(0, 30, { fatigue: 80 })).toBeLessThan(run(0, 30) - 0.5);
    expect(run(0, 30, {}, true)).toBeGreaterThan(run(0, 30) + 0.3);
  });

  it('相手校の調子は、同じ日なら同じで、平均すると普通', () => {
    const all = Array.from({ length: 2000 }, (_, i) => conditionOn('w', `p${i}`, 20000 + (i % 30)));
    expect(conditionOn('w', 'p1', 20001)).toBe(all[1]);
    expect(Math.abs(all.reduce((a, b) => a + b, 0) / all.length)).toBeLessThan(0.15);
    expect(Math.min(...all)).toBeGreaterThanOrEqual(-5);
    expect(all.filter((c) => c >= 3).length).toBeGreaterThan(20);
    expect(all.filter((c) => c >= 3).length).toBeLessThan(400);
    const s = start();
    const f = createFixture(s, schoolsOf('鳥取県')[1], PRACTICE_STADIUMS.schoolGround);
    expect(new Set(f.roster.map((x) => x.condition)).size).toBeGreaterThan(2);
  });
});
