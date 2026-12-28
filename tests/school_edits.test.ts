import { afterEach, describe, expect, it } from 'vitest';
import { setSchoolEdit, schoolEditOf } from '../src/core/schoolEdits';
import { allSchools, DEFAULT_NEW_UNIFORM, findByRealName, findSchool, originalOf } from '../src/core/schools';
import { bands, kinStyle, LINE_PRESETS, linesOf, patternOf } from '../src/core/uniformLines';
import { renameInHistory } from '../src/game/history';
import { createNewGame } from '../src/game/state';
import { runCup } from '../src/game/season';
import { schoolName } from '../src/ui/core';

const some = allSchools()[1200];
afterEach(() => { setSchoolEdit(some.id, { name: undefined, uniform: undefined }); });

describe('学校の編集', () => {
  it('校名とユニフォームを変えても、番号と強さは変わらない。元にも戻せる', () => {
    const { id, name, uniform, total } = { ...some };
    setSchoolEdit(id, { name: '新校名', uniform: DEFAULT_NEW_UNIFORM });
    expect(findSchool(id)).toMatchObject({ id, name: '新校名', uniform: DEFAULT_NEW_UNIFORM, total });
    expect(schoolName('新校名')).toBe('新校名');
    expect(originalOf(some)).toEqual({ name, uniform });
    setSchoolEdit(id, { name: undefined });
    expect(findSchool(id)).toMatchObject({ name, uniform: DEFAULT_NEW_UNIFORM });
    setSchoolEdit(id, { uniform: undefined });
    expect([findSchool(id)!.uniform, schoolEditOf(id)]).toEqual([uniform, undefined]);
  });
  it('校名を変えた学校も、実際の校名から探せる', () => {
    const s = findByRealName('大阪桐蔭')!;
    setSchoolEdit(s.id, { name: 'なにわ' });
    expect(findByRealName('大阪桐蔭')?.id).toBe(s.id);
    setSchoolEdit(s.id, { name: undefined });
  });
  it('進んでいる大会にも、新しい校名が出る。勝敗は変わらない', () => {
    const g = createNewGame(some, '監督', 'edit-test');
    g.date = { year: 2026, month: 10, day: 20 };
    const names = () => runCup(g, 'AUTUMN', some.prefecture, 2026)?.stages.flatMap((s) => s.groups.flatMap((x) => x.sim.bracket.matches.flat())) ?? [];
    const before = names();
    if (!before.length) return;
    const foe = before.flatMap((m) => [m.a, m.b]).find((t) => t && t.id !== some.id)!;
    setSchoolEdit(foe.id, { name: '改名校' });
    const after = names();
    expect(after.flatMap((m) => [m.a, m.b]).filter((t) => t?.id === foe.id).every((t) => t!.name === '改名校')).toBe(true);
    expect(after.map((m) => m.winner?.id)).toEqual(before.map((m) => m.winner?.id));
    setSchoolEdit(foe.id, { name: undefined });
  });
  it('これまでの記録の校名も変わる', () => {
    const g = createNewGame(some, '監督', 'edit-test');
    g.champions = [{ year: 2026, winner: '旧校', winnerFrom: '福岡県', runnerUp: '旧校', runnerUpFrom: '東京都', score: '1 - 0', mine: false }];
    renameInHistory(g, '福岡県', '旧校', '新校');
    expect(g.champions[0]).toMatchObject({ winner: '新校', runnerUp: '旧校' });
  });
});

describe('ユニフォームの線', () => {
  it('見本はすべて違う型で、文字にして戻しても同じ', () => {
    expect(new Set(LINE_PRESETS.map((p) => p.style)).size).toBe(LINE_PRESETS.length);
    for (const p of LINE_PRESETS) {
      expect(patternOf(linesOf(p.style))).toBe(p.style);
      const two = patternOf({ ...linesOf(p.style), trim: '#dc2626' });
      expect(linesOf(two)).toEqual({ ...linesOf(p.style), trim: '#dc2626' });
    }
  });
  it('読めない文字は、線なしとして扱う', () => {
    expect(linesOf('L:?9Zx/red')).toEqual(linesOf('NORMAL'));
  });
  it('3本の線は、2本目だけが2色目になる', () => {
    expect(bands('3', 'A', 'B', 4, 12, 2).map((b) => b.color)).toEqual(['A', 'B', 'A']);
  });
  it('推定の学校の型は、いつも同じ。無地と縦じまは変えない', () => {
    expect(kinStyle('ACCENT_LINE', '学校')).toBe(kinStyle('ACCENT_LINE', '学校'));
    expect([kinStyle('NORMAL', '学校'), kinStyle('PINSTRIPE', '学校')]).toEqual(['NORMAL', 'PINSTRIPE']);
  });
  it('上着とパンツは、全校が同じ色', () => {
    expect(allSchools().filter((s) => s.uniform.shirtColor !== s.uniform.pantsColor)).toEqual([]);
  });
});
