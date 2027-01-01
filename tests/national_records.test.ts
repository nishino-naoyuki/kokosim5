import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameDate } from '../src/core/calendar';
import { codeOf } from '../src/core/nationTeam';
import { schoolsOf } from '../src/core/schools';
import { ensureNational, nationalRun, nationalYears, trialNational, type NationalResult } from '../src/game/national';
import { japanScore, keptOf, keptTables, roundsDone } from '../src/game/nationalKept';
import { createNewGame, loadSave, setGame, setNationalView, touch, type GameState } from '../src/game/state';
import { actions, navMenuHtml } from '../src/ui/core';
import { nationalRecordsHtml } from '../src/ui/nationalRecords';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  setNationalView(false);
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.stubGlobal('document', { getElementById: () => null, querySelector: () => null });
  vi.stubGlobal('location', { hash: '' });
});

const fresh = (date: GameDate): GameState => {
  const s = createNewGame(schoolsOf('愛知県')[0], null, 'national');
  s.date = date;
  setGame(s);
  return s;
};
const press = (act: string, v: string | number) => {
  try { actions[act]({ dataset: { v: String(v) } } as never, {} as never); } catch { /* 画面が無いので、描き直しはできない */ }
};
/** 4つのページの中身 */
const pages = (year: number): string[] => {
  press('rec-nt-year', year);
  return ['GAMES', 'TABLE', 'MEN', 'RULES'].map((p) => { press('rec-nt-pane', p); return nationalRecordsHtml(); });
};
/** 監督の操作のボタンが無い */
const lookOnly = (html: string) => expect(new Set([...html.matchAll(/data-act="([^"]+)"/g)].map((m) => m[1]))).toEqual(new Set(['rec-nt-year', 'rec-nt-pane']));

describe('年ごとの控え', () => {
  for (const [year, days] of [[2026, [27, 30, 31]], [2027, [26, 31]]] as const) {
    it(`${year}年：途中でも終わったあとでも、控えから数えた順位表が、計算した順位表と同じ`, () => {
      const s = fresh({ year, month: 8, day: 23 });
      ensureNational(s);
      const rows = (x: { id: string; w: number; l: number; rf: number; ra: number }[]) => x.map(({ id, ...r }) => ({ code: codeOf(id), ...r }));
      for (const date of [...days.map((day) => ({ year, month: 8, day })), { year, month: 9, day: 6 }]) {
        s.date = date;
        const run = nationalRun(s)!;
        const cup = JSON.parse(JSON.stringify(keptOf(run, s.national!.team!, s.school.id)));
        expect(roundsDone(cup)).toBe(run.played);
        expect(keptTables(run.kind, cup)).toEqual({ groups: run.groups.map(rows), super: rows(run.super), lower: rows(run.lower) });
      }
      // 保存の量は、1年におよそ4KBまで
      const entry = ensureNational(s)!;
      expect(JSON.stringify(entry).length).toBeLessThan(4500);
      expect(entry.kept!.men).toHaveLength(20);
      const { w, l } = japanScore(entry.kept!);
      expect(w + l).toBe(year === 2026 ? 6 : entry.order.indexOf('JPN') < 4 ? 9 : 8);
    }, 90_000);
  }
});

describe('記録室の「日本代表」', () => {
  it('監督でない年：大会の前・途中・後・次の年と、残っていない年を見られる。メニューのボタンは増えない', () => {
    const s = fresh({ year: 2026, month: 5, day: 10 });
    expect(nationalYears(s).map((y) => [y.year, y.state])).toEqual([[2026, 'SOON']]);
    expect(pages(2026)[0]).toContain('8/27(木)');
    s.date = { year: 2026, month: 8, day: 23 };
    ensureNational(s);
    s.date = { year: 2026, month: 8, day: 29 };
    const before = JSON.stringify(s);
    const live = pages(2026);
    expect(JSON.stringify(s)).toBe(before); // 見るだけでは変わらない
    expect(live[0]).toContain('開催中');
    expect(live[1]).toContain('A組');
    expect(live[2].match(/<tr class="/g)).toHaveLength(20);
    live.forEach(lookOnly);
    expect(navMenuHtml('records')).not.toContain('data-to="national"');

    s.date = { year: 2026, month: 9, day: 2 };
    ensureNational(s);
    const whole = pages(2026);
    // 自校の選手には印が付く
    const own = s.nationalPast![0].kept!.men.filter((m) => m[6]);
    expect(whole[2].match(/自校<\/i>/g) ?? []).toHaveLength(own.length);
    touch();
    setGame(loadSave());
    // 次の年に、今年の大会の分（national）が入れかわっても、控えから同じものが出る
    const next = loadSave()!;
    next.date = { year: 2027, month: 8, day: 23 };
    ensureNational(next);
    setGame(next);
    expect(next.national!.year).toBe(2027);
    const main = (html: string) => html.slice(html.indexOf('id="nr-pane"'));
    expect(pages(2026).map(main)).toEqual(whole.map(main));
    expect(nationalYears(next).map((y) => y.state)).toEqual(['LIVE', 'DONE']);
  }, 90_000);

  it('監督をした年に印が付き、自分の試合の結果が残る', () => {
    const s = fresh({ year: 2026, month: 9, day: 6 });
    trialNational(s);
    const [key, { game }] = Object.entries(s.national!.games)[0];
    const [round, index] = key.split('-').map(Number);
    ensureNational(s);
    const y = nationalYears(s)[0];
    expect(y).toMatchObject({ state: 'DONE', mine: true });
    expect(y.cup!.games[round][index].slice(2)).toEqual([game.scoreA, game.scoreB]);
    expect(pages(2026)[0]).toContain('監督</i>');
  }, 60_000);

  it('古いセーブ：手元に残る大会は控えを足し、残っていない分は作らずに「記録なし」と出す', () => {
    const s = fresh({ year: 2026, month: 8, day: 23 });
    ensureNational(s);
    s.date = { year: 2026, month: 9, day: 6 };
    ensureNational(s);
    const { kept, ...bare } = s.nationalPast![0];
    // 控えができる前のセーブ：名簿がまだあるので、同じものを作れる
    s.nationalPast = [{ ...bare }];
    expect(nationalYears(s)[0].cup).toEqual(kept);
    expect(ensureNational(s)).toBeNull();
    expect(s.nationalPast[0].kept).toEqual(kept);
    // 計算し直した順位が、残した順位と違えば使わない
    s.nationalPast = [{ ...bare, order: [...bare.order].reverse() }];
    expect(nationalYears(s)[0].cup).toBeNull();
    // 名簿が、もう次の年のものになっている
    s.nationalPast = [{ ...bare }] as NationalResult[];
    s.national = undefined;
    ensureNational(s);
    expect(s.nationalPast[0].kept).toBeUndefined();
    const old = pages(2026);
    expect(old[0]).toContain(bare.score);
    expect(old[1]).toContain('最終順位');
    for (const html of old.slice(0, 3)) expect(html).toContain('記録なし');
    // この機能より前に過ぎた年
    s.nationalPast = undefined;
    expect(nationalYears(s)[0].state).toBe('NONE');
    for (const html of pages(2026).slice(0, 3)) expect(html).toContain('記録なし');
  }, 60_000);
});
