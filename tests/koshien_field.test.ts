import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createOpponentRoster } from '../src/core/opponents';
import { allSchools, areasOf, schoolsOf } from '../src/core/schools';
import { awaitsField, entryText, keepKoshienFields, yearsOf, type KoshienField } from '../src/game/koshien';
import { createNewGame, setGame } from '../src/game/state';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k),
  };
});
afterEach(() => setGame(null));

describe('甲子園の出場回数', () => {
  const field = (year: number, ids: string[], cup: KoshienField['cup'] = 'SUMMER'): KoshienField => ({ cup, year, ids });
  const fields = [field(2026, ['a', 'b']), field(2027, ['a']), field(2028, ['a']), field(2030, ['a', 'b']), field(2027, ['b'], 'SPRING')];

  it('初出場・連続・○年ぶりを、ゲームの中の記録だけで数える', () => {
    expect(entryText(fields, 'SUMMER', 2026, 'a')).toBe('初出場');
    expect(entryText(fields, 'SUMMER', 2028, 'a')).toBe('3年連続3回目');
    expect(entryText(fields, 'SUMMER', 2030, 'a')).toBe('2年ぶり4回目');
    expect(entryText(fields, 'SUMMER', 2030, 'b')).toBe('4年ぶり2回目');
  });
  it('夏と春は別々に数える', () => {
    expect(entryText(fields, 'SPRING', 2027, 'b')).toBe('初出場');
    expect(yearsOf(fields, 'SUMMER', 'b')).toEqual([2026, 2030]);
  });

  it('抽選会を過ぎると、夏の49校が1度だけ残り、1年目は全校が初出場', () => {
    const s = createNewGame(schoolsOf('福岡県')[0], '監督', 'field');
    setGame(s);
    expect(awaitsField(s)).toBe(false);
    keepKoshienFields(s);
    expect(s.koshienFields ?? []).toHaveLength(0);
    s.date = { year: 2026, month: 8, day: 20 };
    expect(awaitsField(s)).toBe(true);
    keepKoshienFields(s);
    keepKoshienFields(s);
    expect(s.koshienFields).toHaveLength(1);
    const [f] = s.koshienFields!;
    expect(new Set(f.ids).size).toBe(49);
    expect(f.ids.every((id) => entryText(s.koshienFields!, 'SUMMER', 2026, id) === '初出場')).toBe(true);
  }, 120000);
});

describe('高校の地区', () => {
  it('福岡は北部と南部、北海道は支部に分かれ、ほとんどの学校に地区がある', () => {
    expect(areasOf('福岡県').sort()).toEqual(['北部', '南部'].sort());
    expect(areasOf('北海道').length).toBeGreaterThanOrEqual(8);
    const all = allSchools();
    expect(all.filter((s) => s.area).length / all.length).toBeGreaterThan(0.98);
  });
});

describe('打席と投げる手の割合', () => {
  it('打者は左右がほぼ半々、投手は右が約7割', () => {
    const men = allSchools().filter((_, i) => i % 25 === 0).flatMap((s) => createOpponentRoster('hands', s, 2026));
    const share = (list: typeof men, ok: (p: (typeof men)[number]) => boolean) => list.filter(ok).length / list.length;
    expect(share(men, (p) => p.bats === 'R')).toBeGreaterThan(0.44);
    expect(share(men, (p) => p.bats === 'R')).toBeLessThan(0.53);
    const pitchers = men.filter((p) => p.position === 'P');
    expect(share(pitchers, (p) => p.throws === 'R')).toBeGreaterThan(0.65);
    expect(share(pitchers, (p) => p.throws === 'R')).toBeLessThan(0.75);
  });
});
