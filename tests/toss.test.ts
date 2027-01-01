import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dateKey } from '../src/core/calendar';
import { schoolsOf } from '../src/core/schools';
import { createNewGame, finishOfficialMatch, game, loadSave, setGame, touch } from '../src/game/state';
import { currentQualifier, matchToday } from '../src/game/qualifier';
import { advanceGame } from '../src/game/state';
import { gameResultOf } from '../src/match/book';
import { chooseTurn, foeHand, HANDS, judge, throwHand, tossOf, tossResult, type Hand } from '../src/game/toss';
import { stepPitch } from '../src/match/engine';
import { Rng } from '../src/core/rng';
import { getActiveMatch, renderMatchScreen, startExhibitionMatch } from '../src/ui/screens/match';
import { actions, setRenderHook } from '../src/ui/core';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.stubGlobal('location', { hash: '#/match', href: '', assign: vi.fn() });
});

const world = () => ({ date: { year: 2026, month: 5, day: 3 } }) as Parameters<typeof throwHand>[0];
/** 相手の n 回目の手に対して、勝つ・あいこ・負ける手 */
const handFor = (luck: string, n: number, want: 1 | 0 | -1): Hand => HANDS.find((h) => judge(h, foeHand(luck, n)) === want)!;

describe('じゃんけん', () => {
  it('グーはチョキに、チョキはパーに、パーはグーに勝つ', () => {
    expect(HANDS.map((m) => HANDS.map((f) => judge(m, f)))).toEqual([[0, 1, -1], [-1, 0, 1], [1, -1, 0]]);
  });

  it('相手の手は種だけで決まり、3つがほぼ同じ割合で出る', () => {
    const n = { ROCK: 0, SCISSORS: 0, PAPER: 0 };
    for (let i = 0; i < 3000; i++) n[foeHand(`s${i}`, 0)]++;
    for (const h of HANDS) expect(Math.abs(n[h] / 3000 - 1 / 3)).toBeLessThan(0.04);
  });

  it('あいこなら続け、勝てば自分で選び、決まったあとは変えられない', () => {
    const s = world();
    throwHand(s, 'a', handFor('a', 0, 0));
    expect(tossResult(tossOf(s, 'a'))).toBe(0);
    throwHand(s, 'a', handFor('a', 1, 1));
    expect(tossOf(s, 'a')!.first).toBeUndefined();
    throwHand(s, 'a', handFor('a', 2, -1));
    expect(tossOf(s, 'a')!.hands).toHaveLength(2);
    chooseTurn(s, 'a', true);
    chooseTurn(s, 'a', false);
    expect(tossOf(s, 'a')!.first).toBe(true);
  });

  it('負けると相手が選び、自校は先攻にも後攻にもなる', () => {
    let first = 0;
    for (let i = 0; i < 1000; i++) {
      const s = world();
      const t = throwHand(s, `l${i}`, handFor(`l${i}`, 0, -1));
      chooseTurn(s, `l${i}`, !t.first);
      expect(tossOf(s, `l${i}`)!.first).toBe(t.first);
      if (t.first) first++;
    }
    expect(first / 1000).toBeGreaterThan(0.64);
    expect(first / 1000).toBeLessThan(0.76);
  });

  it('同じ日のほかの相手の結果は残り、前の日のものは捨てる', () => {
    const s = world();
    throwHand(s, 'a', 'ROCK');
    throwHand(s, 'b', 'ROCK');
    expect(Object.keys(s.toss!)).toEqual(['a', 'b']);
    s.date = { ...s.date, day: 4 };
    expect(tossOf(s, 'a')).toBeUndefined();
    throwHand(s, 'c', 'ROCK');
    expect(Object.keys(s.toss!)).toEqual(['c']);
  });

  it('セーブに残る', () => {
    const s = createNewGame(schoolsOf('鳥取県')[0], null, 'toss');
    setGame(s);
    throwHand(s, 'a', 'PAPER');
    touch();
    expect(tossOf(loadSave()!, 'a')).toEqual(tossOf(s, 'a'));
  });
});

/** 画面のボタンを押す。どのボタンも、画面を描き直す */
const press = (act: string, data: Record<string, string> = {}) => {
  const drawn = vi.fn();
  setRenderHook(drawn);
  actions[act]({ dataset: data } as unknown as HTMLElement, {} as never);
  expect(drawn).toHaveBeenCalled();
};

describe('公式戦を、じゃんけんから結果の記録まで', () => {
  const schools = schoolsOf('鳥取県').slice(0, 6);
  it.each([true, false])('自校が先攻=%s', (first) => {
    const tops = new Set<boolean>();
    for (const school of schools) {
      const s = createNewGame(school, null, 'toss-cup');
      s.quota.unlimited = true;
      setGame(s);
      s.date = { year: 2026, month: 6, day: 25 };
      for (let i = 0; i < 40 && !matchToday(game()); i++) advanceGame('WEEK');
      const { match } = matchToday(game())!;
      renderMatchScreen();
      press('prematch-confirm');
      expect(renderMatchScreen()).toContain('data-act="toss-hand"');
      // 勝つまで（負けたら、相手が選んだほうのまま）
      for (let i = 0; i < 20 && renderMatchScreen().includes('data-act="toss-hand"'); i++) press('toss-hand', { hand: HANDS[i % 3] });
      if (renderMatchScreen().includes('data-act="toss-turn"')) press('toss-turn', { first: first ? '1' : '' });
      const toss = Object.values(game().toss!)[0];
      if (toss.first !== first) continue;
      press('toss-done');
      const order = renderMatchScreen();
      expect(order.indexOf('team-mine') < order.indexOf('team-foe')).toBe(first);
      startExhibitionMatch();
      const m = getActiveMatch()!;
      expect(m.teamA.isPlayerTeam).toBe(first);
      expect(m.teamB.isPlayerTeam).toBe(!first);
      const rng = new Rng(`toss-game/${school.id}`);
      for (let n = 0; n < 8000 && !m.isGameOver; n++) stepPitch(m, rng);
      expect(m.isGameOver).toBe(true);
      const g = gameResultOf(m);
      const bracket = currentQualifier(game())!.sim.bracket.matches[match.round].find((x) => x.a?.id === school.id || x.b?.id === school.id)!;
      const top = bracket.a!.id === school.id;
      tops.add(top);
      expect(finishOfficialMatch(g, first)).toBe(true);
      const saved = currentQualifier(game())!.sim.results.get(`${bracket.round}-${bracket.index}`)!;
      const [mine, foe] = first ? [g.scoreA, g.scoreB] : [g.scoreB, g.scoreA];
      expect(top ? [saved.scoreA, saved.scoreB] : [saved.scoreB, saved.scoreA]).toEqual([mine, foe]);
      expect(saved.winnerId).toBe(mine > foe ? school.id : match.opponent.id);
      expect((top ? saved.boxA : saved.boxB).bat.every(([id]) => game().roster.some((p) => p.id === id))).toBe(true);
      // 表の上側が後攻のときだけ、しるしが付く
      expect(!!saved.aBatsLast).toBe(top !== first);
      expect(game().log.some((x) => x.includes(`${mine > foe ? '○' : '●'} ${mine}-${foe} ${match.opponent.name}`) && x.includes(dateKey(match.date)))).toBe(true);
    }
    expect(tops.size).toBeGreaterThan(0);
  }, 60_000);
});
