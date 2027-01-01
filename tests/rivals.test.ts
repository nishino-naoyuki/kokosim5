import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { schoolsOf } from '../src/core/schools';
import { coachAt } from '../src/game/coach';
import { answer, happenOn, visitNewYear } from '../src/game/happenings/engine';
import { linesOf } from '../src/game/happenings/words';
import type { PlayedMatch } from '../src/game/history';
import { isRival, meetings, noteAfter, rivalsOf, talkBefore } from '../src/game/rivals';
import * as words from '../src/game/rivalWords';
import { createNewGame, type GameState } from '../src/game/state';

beforeEach(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }));
afterEach(() => vi.unstubAllGlobals());

const [own, foe, other] = schoolsOf('福岡県');
const start = (seed = 'rival'): GameState => createNewGame(own, null, seed);
function play(s: GameState, month: number, day: number, me = 4, them = 3, year = 2026, withId = true): void {
  s.date = { year, month, day };
  const side = (name: string, runs: number) => ({ name, line: [], runs, hits: 5, errors: 0 });
  const p = s.roster[0];
  (s.history ??= []).push({ date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`, level: 'PRACTICE', title: '練習試合', stadium: '', first: false, me: side(own.name, me), foe: side(foe.name, them), ...(withId ? { foeId: foe.id } : {}), bat: [[p.id, p.name.family, 4, 4, 3, 0, 1, 3, 0, 0]], pit: [], best: [] } as PlayedMatch);
}

describe('ライバル監督', () => {
  it('同じ年度の3度目の試合の前に、ライバルになって話す。2度目までと、ほかの学校とは話さない', () => {
    const s = start();
    expect(talkBefore(s, foe.id, false)).toBeNull();
    play(s, 4, 20, 4, 3, 2026, false); // 学校の番号がない、前の版の記録も数える
    expect(talkBefore(s, foe.id, false)).toBeNull();
    play(s, 5, 10, 2, 6);
    s.date = { year: 2026, month: 5, day: 20 };
    expect(talkBefore(s, other.id, false)).toBeNull();
    const talk = talkBefore(s, foe.id, false)!;
    expect(talk.lines.map((l) => l.who)).toEqual(['FOE', 'FOE', 'FOE', 'ME']);
    expect(talk.lines[0].text).toContain('3度');
    expect(isRival(s, foe.id)).toBe(true);
    expect(talkBefore(s, foe.id, false), '同じ日に2度は話さない').toBeNull();
  });

  it('前の年度の試合は数えない', () => {
    const s = start();
    play(s, 4, 20);
    play(s, 10, 10);
    play(s, 4, 10, 1, 0, 2027);
    expect(meetings(s, foe.id)).toHaveLength(1);
    expect(talkBefore(s, foe.id, true)).toBeNull();
  });

  it('試合のあとは、実際の得点と活躍のとおりに話す', () => {
    const s = start();
    play(s, 4, 20);
    play(s, 5, 10);
    s.date = { year: 2026, month: 5, day: 20 };
    talkBefore(s, foe.id, false);
    for (const [me, them, day] of [[7, 2, 20], [1, 8, 21], [3, 3, 22]]) {
      play(s, 6, day, me, them);
      noteAfter(s, foe.id, true);
      const text = s.rivals!.talk!.lines.map((l) => l.text).join('');
      expect(text).not.toMatch(/[<>{}[\]|]/);
      expect(text).toContain(`${s.roster[0].name.family}`);
      expect(text).toContain('3安打3打点');
      if (Math.abs(me - them) > 2) expect(text).toMatch(new RegExp(`${Math.max(me, them)}対${Math.min(me, them)}|点差|数字|手品|止められ|守りが|むだ|3年生|秘密|準備したこと|差は|気を落とす|やられた|監督になって|一生|次は|参りました|負け|勝`));
    }
  });

  it('正月にあいさつに来て、部員を見てくれる。対戦のない年は来ない。監督が替われば、もう来ない', () => {
    const s = start();
    play(s, 4, 20); play(s, 5, 10);
    s.date = { year: 2026, month: 5, day: 20 };
    talkBefore(s, foe.id, false);
    s.date = { year: 2027, month: 1, day: 1 };
    s.happen = undefined;
    expect(happenOn(s, { year: 2027, month: 1, day: 2 }, false)).toBe(true);
    const card = s.happen!.waiting[0];
    expect(card.id).toBe('RIVAL_NEW_YEAR');
    expect(card.rival!.name).toBe(coachAt(s, foe.id, s.date)!.name);
    expect(card.open).toContain(card.rival!.name);
    expect(card.open).not.toMatch(/[<>{}[\]|]/);
    const before = JSON.stringify(s.roster.map((p) => p.abilities));
    const done = answer(s, card.key, 'BAT')!;
    expect(done.result!.text).not.toMatch(/[<>{}[\]|%]/);
    expect(JSON.stringify(s.roster.map((p) => p.abilities))).not.toBe(before);
    s.date = { year: 2028, month: 1, day: 1 };
    expect(visitNewYear(s, { year: 2028, month: 1, day: 2 })).toBe(false);
    s.rivals!.list[0].coach = '別の人';
    expect(rivalsOf(s)).toEqual([]);
  });

  it('覚醒すると、限界も能力も上がる（何度か試すと、覚醒する年としない年がある）', () => {
    let awake = 0;
    for (let i = 0; i < 24; i++) {
      const s = start(`awake${i}`);
      play(s, 4, 20); play(s, 5, 10);
      talkBefore(s, foe.id, false);
      s.date = { year: 2027, month: 1, day: 2 };
      s.happen = { upto: '', waiting: [], news: [], late: [], last: {}, said: {}, boosts: [], gifts: [], given: [] };
      visitNewYear(s, s.date);
      const card = s.happen.waiting[0];
      if (answer(s, card.key, 'PIT')!.result!.chips.some((c) => c.text.includes('覚醒'))) awake++;
    }
    expect(awake).toBeGreaterThan(3);
    expect(awake).toBeLessThan(21);
  });

  it('言葉は、どの性格でも、何度も会っても続けて重ならない数がある', () => {
    for (const t of words.TEMPERS) {
      for (const list of [words.RIVAL_VOW, words.RIVAL_BEFORE, words.RIVAL_PRAISE, words.RIVAL_BYE]) expect(new Set(linesOf(list[t], 'w')).size, t).toBeGreaterThanOrEqual(6);
      for (const side of ['LOST', 'WON'] as const) for (const size of ['CLOSE', 'MID', 'WIDE'] as const) expect(new Set(linesOf(words.RIVAL_AFTER[side][size][t], 'w')).size).toBeGreaterThanOrEqual(6);
    }
  });
});
