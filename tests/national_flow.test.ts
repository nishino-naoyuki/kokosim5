import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, dateKey } from '../src/core/calendar';
import { buildLineup } from '../src/core/lineup';
import { simulateGame, type TeamProfile } from '../src/core/matchSim';
import { JAPAN_ID } from '../src/core/nationTeam';
import { Rng } from '../src/core/rng';
import { schoolsOf } from '../src/core/schools';
import type { Player } from '../src/core/types';
import { u18RulesOf } from '../src/core/u18Rules';
import { createCupFixture } from '../src/game/cupMatch';
import { currentLineup } from '../src/game/lineup';
import { answerOffer, awayWithNational, candidatesOf, decidePick, ensureNational, leadsNational, nationalBusy, nationalHold, nationalToday, suggestPick } from '../src/game/national';
import { currentCup, matchToday } from '../src/game/qualifier';
import { advanceGame, clubGame, createNewGame, finishOfficialMatch, game, loadSave, setGame, setNationalView, touch } from '../src/game/state';
import { navMenuHtml } from '../src/ui/core';

/** ☰ のメニューに「日本代表」が出ているか。監督かどうかと、いつも同じになる */
const inMenu = (): boolean => {
  const shown = navMenuHtml('main').includes('data-to="national"');
  expect(shown).toBe(leadsNational(clubGame()));
  return shown;
};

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
    return;
  }
}
/** 夏の甲子園で優勝し、翌日（8月23日）まで進める */
function winSummer(win = true): void {
  while (dateKey(game().date) < `${game().date.year}-08-23` && !nationalHold(game())) {
    if (matchToday(game())) play(win);
    else advanceGame('MONTH');
  }
}

describe('オファーから結果まで', () => {
  it('甲子園で優勝→依頼→承諾→20人→大会→結果。途中で読み直しても、二重に起きたり抜けたりしない', () => {
    fresh();
    expect(inMenu()).toBe(false);
    winSummer();
    expect(dateKey(game().date)).toBe('2026-08-23');
    expect(inMenu()).toBe(false); // 返事を待っている間は出ない
    expect(nationalHold(game())).toBe('OFFER');
    expect(advanceGame('DAY').result.daysAdvanced).toBe(0);
    touch();
    setGame(loadSave());
    expect(nationalHold(game())).toBe('OFFER');

    expect(answerOffer(game(), true)).toBe(true);
    expect(nationalHold(game())).toBe('PICK');
    expect(inMenu()).toBe(true);
    expect(advanceGame('DAY').result.daysAdvanced).toBe(0);
    const { list } = candidatesOf(game());
    expect(list.filter((c) => c.schoolId === game().school.id).length).toBeGreaterThanOrEqual(8);
    const ids = suggestPick(game());
    expect(decidePick(game(), ids.slice(1))).toContain('あと1人');
    // 自校の外野手を1人は選んでおく
    const isOutfielder = (id: string) => ['LF', 'CF', 'RF'].includes(list.find((c) => c.player.id === id)!.player.position);
    const own = list.find((c) => c.schoolId === game().school.id && isOutfielder(c.player.id))!;
    const men = ids.includes(own.player.id) ? ids : [...ids.filter((id) => id !== [...ids].reverse().find(isOutfielder)), own.player.id];
    expect(decidePick(game(), men)).toBeNull();
    expect(decidePick(game(), men)).not.toBeNull();
    expect(nationalHold(game())).toBeNull();
    expect(nationalBusy(game())).not.toBeNull();
    expect(awayWithNational(game(), own.player.id, addDays(game().date, 2))).toBe(true);
    touch();

    const days: string[] = [];
    while (dateKey(game().date) < '2026-09-05') {
      if (!nationalToday(clubGame())) {
        advanceGame('MONTH');
        continue;
      }
      expect(advanceGame('DAY').result.daysAdvanced).toBe(0);
      setGame(loadSave());
      expect(inMenu()).toBe(true); // 大会の途中のセーブ
      const history = clubGame().history?.length;
      expect(setNationalView(true)).toBe(true);
      expect(game().school.id).toBe(JAPAN_ID);
      expect(inMenu()).toBe(true);
      expect(game().roster.map((p) => p.id).sort()).toEqual([...men].sort());
      const f = createCupFixture(game())!;
      expect(f.rules).toEqual(u18RulesOf('ASIA'));
      expect(f.allowed![currentLineup().find((l) => l.pos === 'P')!.playerId]).toBeGreaterThan(0);
      days.push(dateKey(game().date));
      play(true);
      setNationalView(false);
      expect(clubGame().history?.length).toBe(history);
      expect(nationalToday(clubGame())).toBeNull();
      setGame(loadSave());
      expect(nationalToday(game())).toBeNull();
      expect(inMenu()).toBe(true); // 最終日の試合のあとも、その日のうちは出る
    }
    expect(inMenu()).toBe(false);
    expect(days).toEqual(['2026-08-27', '2026-08-28', '2026-08-29', '2026-08-31', '2026-09-01', '2026-09-02']);
    expect(game().nationalPast).toHaveLength(1);
    expect(game().nationalPast![0]).toMatchObject({ year: 2026, kind: 'ASIA', mine: true });
    expect(game().nationalPast![0].order[0]).toBe('JPN');
    expect(game().log.filter((l) => l.includes('U-18アジア大会は'))).toHaveLength(1);
    expect(ensureNational(game())).toBeNull();
    expect(game().roster.some((p) => p.grade === 3)).toBe(false);
    expect(currentCup(game())?.kind).toBe('AUTUMN');
  }, 120_000);

  it('優勝しない年は別の監督の代表が戦い、結果だけが残る。日程は止まらない', () => {
    fresh('鳥取県');
    winSummer(false);
    advanceGame('DAY');
    expect(nationalHold(game())).toBeNull();
    while (dateKey(game().date) < '2026-09-04') { if (matchToday(game())) play(false); else advanceGame('DAY'); expect(inMenu()).toBe(false); }
    expect(game().national!.status).toBe('CPU');
    expect(nationalToday(game())).toBeNull();
    expect(setNationalView(true)).toBe(false);
    expect(game().nationalPast).toMatchObject([{ year: 2026, mine: false }]);
  }, 60_000);

  it('断ると別の監督になり、同じ年に2度は来ない', () => {
    fresh();
    winSummer();
    answerOffer(game(), false);
    expect(nationalHold(game())).toBeNull();
    expect(game().national).toMatchObject({ status: 'DECLINED' });
    expect(inMenu()).toBe(false);
    expect(advanceGame('DAY').result.daysAdvanced).toBe(1);
    expect(nationalHold(game())).toBeNull();
    expect(nationalBusy(game())).toBeNull();
  }, 60_000);

  it('この機能より前のセーブ：大会の途中なら別の監督、終わったあとなら何も起きない', () => {
    for (const [day, status] of [[{ year: 2026, month: 8, day: 29 }, 'CPU'], [{ year: 2026, month: 10, day: 20 }, undefined]] as const) {
      const s = fresh();
      s.date = { ...day };
      expect(s.national).toBeUndefined();
      ensureNational(s);
      expect(s.national?.status).toBe(status);
      expect(inMenu()).toBe(false);
    }
  }, 60_000);
});

