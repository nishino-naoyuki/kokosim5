import { beforeEach, describe, expect, it, vi } from 'vitest';
import { schoolsOf } from '../src/core/schools';
import { Rng } from '../src/core/rng';
import { createNewGame, game, setGame, advanceGame, touch } from '../src/game/state';
import { addPlayed, awaitsChampion, batRows, individualRecords, pitRows, teamRecords, totalsOf, type PlayedMatch } from '../src/game/history';
import { nationalKoshien } from '../src/game/qualifier';
import { champion } from '../src/core/tournament';
import { createLiveMatch, pitchTypesOf, stepPitch } from '../src/match/engine';
import { gameResultOf } from '../src/match/book';
import { pickHighlights, playText, whenText } from '../src/match/highlights';
import { buildLineup } from '../src/game/lineup';
import { createOpponentRoster } from '../src/core/opponents';
import { STADIUMS } from '../src/render/stadium';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
});

const [a, b] = schoolsOf('鳥取県');

function play(seed: number) {
  const side = (s: typeof a, mine: boolean) => {
    const roster = createOpponentRoster('hist', s, 2026);
    return { id: s.id, name: s.name, prefecture: s.prefecture, isPlayerTeam: mine, uniform: s.uniform, roster, starters: buildLineup(roster) };
  };
  const m = createLiveMatch({ matchId: 'x', tournamentTitle: 't', roundName: 'r', stadium: { ...STADIUMS.koshien }, teamA: side(b, false), teamB: side(a, true) });
  const rng = new Rng(`hist/${seed}`);
  for (let n = 0; n < 6000 && !m.isGameOver; n++) stepPitch(m, rng);
  return m;
}

const match = (over: Partial<PlayedMatch>): PlayedMatch => ({
  date: '2026-07-17', level: 'SUMMER', title: '夏の鳥取大会 2回戦', stadium: 's', first: false,
  me: { name: 'M', line: [0, 3, 0, 0, 0, 0, 0, 0, 0], runs: 3, hits: 7, errors: 0 }, foe: { name: 'F', line: [1, 0, 0, 0, 0, 0, 0, 0, 0], runs: 1, hits: 4, errors: 1 },
  bat: [['p1', '山田', 4, 4, 2, 0, 1, 3, 0, 1]], pit: [['p2', '佐藤', 27, 4, 1, 9, 1, 1, 1, 0, 141]], best: [], ...over,
});

describe('試合の名場面と記録', () => {
  it('名場面は起きた順で、最後のプレーが入り、得点の合計は試合のスコアと合う', () => {
    for (let i = 0; i < 12; i++) {
      const m = play(i);
      const { plays, top } = m.book;
      const runs = (bottom: boolean) => plays.filter((p) => p.bottom === bottom).reduce((n, p) => n + p.runs, 0);
      expect([runs(false), runs(true)]).toEqual([m.scoreA, m.scoreB]);
      const tiles = [m.teamA, m.teamB].flatMap((t) => Object.values(t.batterHistory).flat());
      expect(plays.filter((p) => p.tile)).toHaveLength(tiles.length);
      // 2文字の書き方も、打席の数だけそろう
      for (const t of [m.teamA, m.teamB]) for (const [id, h] of Object.entries(t.batterHistory)) {
        const notes = m.book.notes[id] ?? [];
        expect(notes).toHaveLength(h.length);
        for (const n of notes) expect(n).toHaveLength(2);
      }
      const best = pickHighlights(plays);
      expect(best.length).toBeLessThanOrEqual(6);
      expect(best.at(-1)!.over).toBe(true);
      expect(best.map((p) => plays.indexOf(p))).toEqual(best.map((p) => plays.indexOf(p)).sort((x, y) => x - y));
      for (const p of best) expect(whenText(p) + playText(p, (t) => t)).not.toMatch(/undefined|NaN/);
      for (const p of m.book.B) expect(top[p.id]).toBeGreaterThan(80);
    }
  });

  it('場面の呼び方が、点差の動きと合っている', () => {
    const p = { inning: 9, bottom: true, outs: 2, on: [true, false, false] as [boolean, boolean, boolean], tile: 'HR' as const, batter: '山田', pitcher: '佐藤', runs: 2, lead: -1, scoreA: 3, scoreB: 4, changed: false, over: true };
    expect(whenText(p)).toBe('9回裏 2死一塁');
    expect(playText(p, (t) => t)).toBe('山田がサヨナラ2ラン本塁打');
    expect(playText({ ...p, inning: 5, over: false }, (t) => t)).toBe('山田が逆転2ラン本塁打');
    expect(playText({ ...p, inning: 1, over: false, lead: 0, scoreA: 0, scoreB: 2 }, (t) => t)).toBe('山田が先制2ラン本塁打');
    expect(playText({ ...p, over: false, runs: 0, tile: 'K', changed: true }, () => '三振')).toBe('佐藤が山田を三振に取り、一塁のピンチをしのぐ');
  });

  it('選手の成績は、通算・公式戦・甲子園に分けて足される', () => {
    const list = [match({}), match({ level: 'PRACTICE' }), match({ level: 'KOSHIEN', bat: [['p1', '山田', 5, 4, 3, 1, 0, 1, 1, 0]] })];
    expect(totalsOf(list, 'p1')).toMatchObject({ games: 3, ab: 12, h: 7, hr: 2, rbi: 7, bb: 1 });
    expect(totalsOf(list, 'p1', ['SUMMER', 'KOSHIEN'])).toMatchObject({ games: 2, h: 5, hr: 1 });
    expect(totalsOf(list, 'p1', ['KOSHIEN'])).toMatchObject({ games: 1, h: 3, d2: 1 });
    expect(totalsOf(list, 'p2')).toMatchObject({ games: 3, pitched: 3, outs: 81, pk: 27, win: 3 });
    expect(totalsOf(list, 'nobody').games).toBe(0);
  });

  it('個人とチームの記録は公式戦だけから数え、なければ空になる', () => {
    expect([...individualRecords([]), ...teamRecords([match({ level: 'PRACTICE' })])].every((r) => r.value === null)).toBe(true);
    const list = [match({}), match({ level: 'PRACTICE', bat: [['p1', '山田', 5, 5, 5, 0, 5, 9, 0, 0]] }), match({ level: 'KOSHIEN' })];
    expect(individualRecords(list).map((r) => r.value)).toEqual([1, 3, 2, 2, 9, 141]);
    // 1試合目の2回から9回まで（8回）。次の公式戦は初回に失点している
    expect(teamRecords(list).map((r) => r.value)).toEqual([3, 7, 1, 3, 8, 2]);
    expect(individualRecords(list)[0].by).toBe('山田（2026/7/17 F戦）');
  });

  it('戦った試合を短く残し、読み直しても同じ', () => {
    setGame(createNewGame(a, 'テスト', 'hist'));
    const m = play(1);
    const r = gameResultOf(m);
    addPlayed(game(), {
      level: 'PRACTICE', title: '練習試合', stadium: 's', first: false,
      me: { name: 'M', line: r.lineScoreB, runs: r.scoreB, hits: r.hitsB, errors: r.errorsB }, foe: { name: 'F', line: r.lineScoreA, runs: r.scoreA, hits: r.hitsA, errors: r.errorsA },
      bat: batRows(r.boxB, () => '山田'), pit: pitRows(r.boxB, () => '佐藤', m.book.top), best: pickHighlights(m.book.plays, 4).map((p) => playText(p, (t) => t)),
    });
    touch();
    const saved = game().history!;
    expect(saved[0].bat.reduce((n, x) => n + x[4], 0)).toBe(saved[0].me.hits);
    expect(saved[0].pit.reduce((n, x) => n + x[6], 0)).toBe(saved[0].foe.runs);
    expect(JSON.stringify(saved[0]).length).toBeLessThan(2500);
    const raw = store.get('kokosim5.save.v1')!;
    setGame(null);
    store.set('kokosim5.save.v1', raw);
    expect(game().history).toEqual(saved);
  });

  it('夏の甲子園が終わると、その年の優勝校が1度だけ残る', () => {
    const s = createNewGame(a, 'テスト', 'hist');
    s.date = { year: 2026, month: 8, day: 22 };
    s.quota.days = 99;
    setGame(s);
    expect(awaitsChampion(game())).toBe(false);
    expect(awaitsChampion(game(), 1)).toBe(true);
    advanceGame('DAY');
    const [c] = game().champions!;
    expect(c).toMatchObject({ year: 2026, mine: false });
    expect(c.winner).toBe(champion(nationalKoshien(game())!.bracket)!.name);
    expect(c.winnerFrom).toMatch(/[都道府県]$/);
    expect(c.score).toMatch(/^\d+ - \d+$/);
    advanceGame('DAY');
    expect(game().champions).toHaveLength(1);
  }, 60_000);

  it('画面に出す持ち球は、試合で投げる球種と同じ', () => {
    const m = play(3);
    const pitcher = m.teamB.pitcher.player;
    const types = pitchTypesOf(pitcher);
    const live = play(4);
    const rng = new Rng('types');
    const fresh = createLiveMatch({ matchId: 'x', tournamentTitle: 't', roundName: 'r', stadium: { ...STADIUMS.koshien }, teamA: { ...live.teamA, roster: [...live.teamA.lineup, live.teamA.pitcher.player] }, teamB: { ...live.teamB, roster: [...live.teamB.lineup, live.teamB.pitcher.player] } } as never);
    for (let n = 0; n < 200 && !fresh.isGameOver; n++) {
      const who = (fresh.isBottom ? fresh.teamA : fresh.teamB).pitcher.player;
      expect(pitchTypesOf(who)).toContain(stepPitch(fresh, rng).pitchType);
    }
    expect(types[0]).toBe('ストレート');
  });
});
