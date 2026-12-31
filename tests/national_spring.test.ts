import { beforeEach, expect, it, vi } from 'vitest';
import { dateKey } from '../src/core/calendar';
import { buildLineup } from '../src/core/lineup';
import { simulateGame, type TeamProfile } from '../src/core/matchSim';
import { Rng } from '../src/core/rng';
import { schoolsOf } from '../src/core/schools';
import type { Player } from '../src/core/types';
import { u18RulesOf } from '../src/core/u18Rules';
import { createCupFixture } from '../src/game/cupMatch';
import { answerOffer, decidePick, leadsNational, nationalHold, nationalToday, suggestPick } from '../src/game/national';
import { matchToday } from '../src/game/qualifier';
import { advanceGame, clubGame, createNewGame, finishOfficialMatch, game, setGame, setNationalView } from '../src/game/state';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  setNationalView(false);
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});

const fresh = (prefecture = '愛知県', seed = 'national') => {
  const s = createNewGame(schoolsOf(prefecture)[0], 'x', seed);
  s.quota.unlimited = true;
  s.assignments = Object.fromEntries(s.roster.map((p) => [p.id, 'REST' as const]));
  setGame(s);
  return s;
};
const side = (id: string, roster: Player[], strong: boolean): TeamProfile => {
  const list = roster.map((q) => ({ ...q, abilities: Object.fromEntries(Object.keys(q.abilities).map((k) => [k, strong ? 95 : 35])) as never }));
  return { id, name: id, lineup: buildLineup(list).map((l) => list.find((p) => p.id === l.playerId)!), pitchers: list.filter((p) => p.position === 'P') };
};
/** 今日の試合を、思いどおりの勝ち負けになるまで計算して終える */
function play(win: boolean): void {
  const { match } = matchToday(game())!;
  const { roster } = createCupFixture(game())!;
  for (let n = 0; ; n++) {
    const g = simulateGame(side(match.opponent.id, roster, !win), side(game().school.id, game().roster, win), new Rng(`${dateKey(match.date)}/${n}`));
    if ((g.winnerId === game().school.id) !== win) continue;
    expect(finishOfficialMatch(g)).toBe(true);
    return;
  }
}
/** その日まで、勝ち負けを決めて進める */
function until(end: string, win: boolean): void {
  while (dateKey(game().date) < end && !nationalHold(game())) {
    if (matchToday(game())) play(win);
    else advanceGame('MONTH');
  }
}

it('選抜で優勝すると春に依頼が来て、夏に負けても8月23日に代表を選び、世界大会を戦う', () => {
  fresh('愛知県', 'spring');
  until('2026-08-23', false);
  until('2027-04-10', true);
  expect(nationalHold(game())).toBe('OFFER');
  expect(game().national).toMatchObject({ year: 2027, by: 'SENBATSU' });
  expect(game().date.month).toBeLessThan(5);
  expect(leadsNational(game())).toBe(false);
  answerOffer(game(), true);
  expect(leadsNational(game())).toBe(true); // 春に引き受けたら、その日から「日本代表」が出る
  expect(nationalHold(game())).toBeNull();
  until('2027-08-24', false);
  expect(dateKey(game().date)).toBe('2027-08-23');
  expect(nationalHold(game())).toBe('PICK');
  expect(leadsNational(game())).toBe(true);
  expect(decidePick(game(), suggestPick(game()))).toBeNull();
  const days: string[] = [];
  while (dateKey(game().date) < '2027-09-05') {
    if (!nationalToday(clubGame())) {
      advanceGame('DAY');
      continue;
    }
    setNationalView(true);
    expect(createCupFixture(game())!.rules).toEqual(u18RulesOf('WORLD'));
    days.push(dateKey(game().date));
    play(false);
    setNationalView(false);
  }
  expect(leadsNational(game())).toBe(false);
  // 全敗すると下位の順位決定ラウンドへ回り、決勝の日の試合はない
  expect(days).toEqual(['2027-08-26', '2027-08-27', '2027-08-28', '2027-08-29', '2027-08-30', '2027-09-01', '2027-09-02', '2027-09-03']);
  expect(game().nationalPast!.map((r) => [r.year, r.kind, r.mine])).toEqual([[2026, 'ASIA', false], [2027, 'WORLD', true]]);
  expect(game().nationalPast![1].order.at(-1)).toBe('JPN');
}, 180_000);
