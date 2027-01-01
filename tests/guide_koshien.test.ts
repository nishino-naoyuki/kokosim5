import { expect, it } from 'vitest';
import { PREFECTURES, schoolsOf } from '../src/core/schools';
import { fillRoads, forgetGuides, makeGuide, type Guide, type GuideRef } from '../src/game/guide';
import { keepKoshienFields } from '../src/game/koshien';
import { nationalKoshien } from '../src/game/qualifier';
import { startSeason } from '../src/game/season';
import { createNewGame } from '../src/game/state';

const schoolNote = (id: string): string => PREFECTURES.flatMap((p) => schoolsOf(p.name)).find((s) => s.id === id)!.note;

it('夏の甲子園のガイド：実際の49代表と組み合わせで書き、大会が終わっても変わらない', () => {
  const s = createNewGame(schoolsOf('鳥取県')[0], 'x', 'guide-k');
  s.season = startSeason(s.date);
  s.date = { year: 2026, month: 8, day: 2 };
  s.qualifier = undefined;
  const ref: GuideRef = { kind: 'KOSHIEN', area: '', stage: 'MAIN' };
  const make = (w: typeof s): Guide => {
    forgetGuides();
    const g = makeGuide(w, ref)!;
    for (const _ of fillRoads(w, g, g.schools.map((x) => x.id)));
    return g;
  };
  const text = (g: Guide) => JSON.stringify(g);
  const first = make(s);
  expect(first.schools).toHaveLength(49);
  expect(first.schools.every((x) => /大会 \d+試合で\d+得点・\d+失点/.test(x.road) && (/^近年\d+回目の出場$/.test(x.entry) || x.entry === '初出場') && x.men.length === 3)).toBe(true);
  // 総合力やランクなどのゲームの数字は、記事に持たせない
  expect(first.schools.every((x) => x.pitching && x.batting && !('total' in x) && !('rank' in x) && !('powers' in x))).toBe(true);
  expect(JSON.stringify([first.lead, first.blocks, first.cards, first.schools.map((x) => [x.text, x.pitching, x.batting])])).not.toMatch(/総合\d|ランク|戦力は\d|は、は|。。|、。/);
  // 近年に出ている学校を「初出場」と書かない
  const recent = new Set(first.schools.filter((x) => /夏の由子園\d+回/.test(schoolNote(x.id))).map((x) => x.id));
  expect(recent.size).toBeGreaterThan(0);
  for (const x of first.schools) expect(x.entry === '初出場').toBe(!recent.has(x.id));
  expect(first.men.some((m) => m.record)).toBe(true);
  expect(text(first)).not.toMatch(/undefined|NaN/);

  // 出場校を残したあと（ふだんのセーブ）も、決勝のあとも、同じ記事になる
  keepKoshienFields(s);
  expect(text(make(s))).toBe(text(first));
  s.date = { year: 2026, month: 8, day: 25 };
  const kept = JSON.stringify(s);
  expect(text(make(s))).toBe(text(first));
  expect(JSON.stringify(s)).toBe(kept);
  const real = nationalKoshien(s)!;
  expect(real.bracket.slots.flatMap((t) => (t ? [t.id] : [])).sort()).toEqual(first.schools.map((x) => x.id).sort());
  // 初戦の相手が、実際の組み合わせと合う
  for (const m of real.bracket.matches[0]) if (m.a && m.b) expect(first.schools.find((x) => x.id === m.a!.id)!.first).toContain(m.b.id);
}, 90000);
