import { expect, it } from 'vitest';
import { schoolsOf } from '../src/core/schools';
import { fillRoads, forgetGuides, makeGuide, type Guide, type GuideRef } from '../src/game/guide';
import { keepKoshienFields } from '../src/game/koshien';
import { nationalKoshien } from '../src/game/qualifier';
import { startSeason } from '../src/game/season';
import { createNewGame } from '../src/game/state';


it('夏の甲子園のガイド：実際の49代表と組み合わせで書き、大会が終わっても変わらない', () => {
  const s = createNewGame(schoolsOf('鳥取県')[0], null, 'guide-k');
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
  expect(first.schools.every((x) => /大会 \d+試合で\d+得点・\d+失点/.test(x.road) && x.entry === '初出場' && x.men.length === 3)).toBe(true);
  // 総合力やランクなどのゲームの数字は、記事に持たせない
  expect(first.schools.every((x) => x.pitching && x.batting && !('total' in x) && !('rank' in x) && !('powers' in x))).toBe(true);
  expect(JSON.stringify([first.lead, first.blocks, first.cards, first.schools.map((x) => [x.text, x.pitching, x.batting])])).not.toMatch(/総合\d|ランク|戦力は\d|は、は|。。|、。/);
  // ゲームの始まりが第1回大会。それより前の成績や出場回数は、どこにも書かない
  expect(text(first)).not.toMatch(/近年|年ぶり|年連続|回目|今年も甲陽園|帰ってくる/);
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
