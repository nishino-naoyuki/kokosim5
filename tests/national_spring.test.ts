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
import { fameRanking, ownFame } from '../src/game/fame';
import { currentKoshien, matchToday } from '../src/game/qualifier';
import { advanceGame, clubGame, createNewGame, finishOfficialMatch, game, setGame, setNationalView } from '../src/game/state';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  setNationalView(false);
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});

const fresh = (prefecture = '愛知県', seed = 'national') => {
  const s = createNewGame(schoolsOf(prefecture)[0], null, seed);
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
    // 勝った点は、試合が終わったところで、全国のランキングにも入っている
    const home = clubGame();
    expect(fameRanking(home)!.table.points[home.school.id] ?? 0).toBe(ownFame(home).total);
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

it('夏に優勝しなくても、名声度が夏8強の監督の中で1位なら依頼が来て、世界大会を戦う。次の年は3分の1から始まる', () => {
  // 名声度が8人の中で1位になるかは、ほかの監督の成績しだい。1位になる世界で確かめる
  fresh('愛知県', 'spring2');
  until('2026-08-23', false);
  until('2027-04-10', true);
  // 選抜で優勝しても、春には依頼が来ない
  expect(nationalHold(game())).toBeNull();
  expect(game().national?.year).toBe(2026);
  const spring = ownFame(game());
  expect(spring.cups.map((c) => [c.label, c.points])).toContainEqual(['春のセンバツ', 130]);
  until('2027-08-01', true);
  // 甲子園は準々決勝で負ける（8強）
  while (!['OUT', 'CHAMPION'].includes(currentKoshien(game())?.status ?? '')) {
    if (matchToday(game())) play(matchToday(game())!.match.name !== '準々決勝');
    else advanceGame('MONTH');
  }
  const mine = ownFame(game());
  expect(mine.total).toBe(mine.carry + mine.cups.reduce((a, c) => a + c.points, 0));
  until('2027-08-24', false);
  expect(dateKey(game().date)).toBe('2027-08-23');
  const { fame } = game().national!;
  expect(fame).toHaveLength(8);
  expect(fame!.map((f) => f[1])).toEqual([...fame!.map((f) => f[1])].sort((a, b) => b - a));
  expect(fame![0]).toEqual([game().school.id, mine.total, 8]); // 画面に出ている点で、そのまま選ばれる
  expect(nationalHold(game())).toBe('OFFER');
  answerOffer(game(), true);
  expect(leadsNational(game())).toBe(true);
  expect(nationalHold(game())).toBe('PICK');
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
  expect(game().nationalPast![1].fame).toEqual(fame);
  expect(ownFame(game())).toMatchObject({ carry: Math.floor(mine.total / 3) });
}, 180_000);
