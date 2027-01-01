import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findSchool, isUnlisted, schoolsOf } from '../src/core/schools';
import { RETIRED_SCHOOLS } from '../src/data/retiredSchools';
import { SCHOOL_DATA } from '../src/data/schoolData';
import { keepKoshienWins, rankWins, type CupWins } from '../src/game/koshienWins';
import { addDays } from '../src/core/calendar';
import { finalDay, seasonNumber, selectSenbatsu, startSeason } from '../src/game/season';
import { cupNumber, homeArea, nationalKoshien } from '../src/game/qualifier';
import { createNewGame, game, loadSave, setGame, startingFunds } from '../src/game/state';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
});
afterEach(() => setGame(null));

const START = { year: 2026, month: 4, day: 8 };

describe('甲子園の勝利数', () => {
  const cups: CupWins[] = [
    { cup: 'SUMMER', year: 2026, wins: [['a', 6], ['b', 2]] },
    { cup: 'SPRING', year: 2027, wins: [['b', 5], ['c', 1]] },
    { cup: 'SUMMER', year: 2027, wins: [['c', 1]] },
  ];
  it('夏・春・合計を分けて数え、同じ数は同じ順位にする', () => {
    const all = rankWins(cups, 'total', (id) => id);
    expect(all.map((r) => [r.id, r.summer, r.spring, r.total, r.rank])).toEqual([['b', 2, 5, 7, 1], ['a', 6, 0, 6, 2], ['c', 1, 1, 2, 3]]);
    expect(rankWins(cups, 'summer', (id) => id).map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });
  it('都道府県にまとめると、県内の学校の勝ち数の合計になり、勝っていない県も出る', () => {
    const rows = rankWins(cups, 'total', (id) => (id === 'c' ? 'Y' : 'X'), ['X', 'Y', 'Z', 'W']);
    expect(rows.map((r) => [r.id, r.total, r.rank])).toEqual([['X', 13, 1], ['Y', 2, 2], ['Z', 0, 3], ['W', 0, 3]]);
  });
  it('夏の甲子園が終わると1度だけ残り、49校で48勝。優勝校がいちばん多いか並ぶ', () => {
    const s = createNewGame(schoolsOf('福岡県')[0], null, 'wins');
    setGame(s);
    keepKoshienWins(s);
    expect(s.koshienWins).toBeUndefined(); // 始めたときは0勝
    s.date = { year: 2026, month: 8, day: 31 };
    keepKoshienWins(s);
    keepKoshienWins(s);
    expect(s.koshienWins).toHaveLength(1);
    const { wins, year, cup } = s.koshienWins![0];
    expect([cup, year]).toEqual(['SUMMER', 2026]);
    expect(wins.reduce((n, [, w]) => n + w, 0)).toBe(48);
    const top = nationalKoshien(s)!.bracket.matches.at(-1)![0].winner!.id;
    const most = Math.max(...wins.map(([, w]) => w));
    expect(new Map(wins).get(top)).toBeGreaterThanOrEqual(most - 1); // 1回戦から出た準優勝校と並ぶことがある
    // 春のセンバツは、翌年の開催として別に残る。32校で31勝
    s.season = startSeason(START);
    s.date = { ...addDays(finalDay('SENBATSU', 2026), 1) };
    selectSenbatsu(s);
    keepKoshienWins(s);
    const spring = s.koshienWins!.find((c) => c.cup === 'SPRING')!;
    expect(spring.year).toBe(2027);
    expect(spring.wins.reduce((n, [, w]) => n + w, 0)).toBe(31);
  }, 120000);
});

describe('一覧から外した、硬式野球部のない学校', () => {
  it('一覧には出ないが、前のセーブで率いていれば、そのまま地元の大会に出られる', () => {
    expect(schoolsOf('東京都').some((s) => s.id === 's13_暁星')).toBe(false);
    const old = findSchool('s13_暁星')!;
    expect(isUnlisted(old.id)).toBe(true);
    const area = homeArea(old);
    expect(area.schools.filter((s) => s.id === old.id)).toHaveLength(1);
    setGame(createNewGame(old, null, 'retired'));
    setGame(game());
    expect(loadSave()!.school.id).toBe(old.id);
  });
  it('外した学校は、今の一覧に残っていない', () => {
    for (const [pref, text] of Object.entries(RETIRED_SCHOOLS)) {
      const now = new Set(SCHOOL_DATA[pref].trim().split('\n').map((l) => l.split('|')[0]));
      for (const l of text.trim().split('\n')) expect(now.has(l.split('|')[0]), l).toBe(false);
    }
  });
});

describe('大会の回数', () => {
  it('ゲームを始めた年度の夏・神宮・翌春の選抜が、どれも第1回', () => {
    expect([cupNumber(2026), seasonNumber('JINGU', 2026), seasonNumber('SENBATSU', 2026)]).toEqual([1, 1, 1]);
    expect([cupNumber(2030), seasonNumber('SENBATSU', 2027), seasonNumber('AUTUMN', 2026)]).toEqual([5, 2, null]);
  });
});

describe('初期の部費', () => {
  it('実在の高校は、強さや公立・私立によらず50万円', () => {
    for (const s of schoolsOf('大阪府')) expect(startingFunds(s)).toBe(500_000);
  });
});
