/** 名声度が、試合のあった日ごとに増えることを、全国の大会を実際に計算して確かめる。時間がかかるので、季節ごとにファイルを分けて同時に流す */
import { expect, it } from 'vitest';
import { dateKey, type GameDate } from '../src/core/calendar';
import { famePoints } from '../src/core/fame';
import { schoolsOf } from '../src/core/schools';
import { cupsToDraft, draftWorld, makeDraft, putDraft, refreshFame } from '../src/game/fame';
import { runCup, type SeasonKind } from '../src/game/season';
import { createNewGame } from '../src/game/state';

const s = createNewGame(schoolsOf('福岡県')[0], null, 'full');
const day = (month: number, d: number): GameDate => ({ year: 2026, month, day: d });
/** その日の時点の大会を、先に計算したものを使わずに、その日まで計算して数えた点 */
function counted(kind: SeasonKind, areas: readonly string[], date: GameDate): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of areas) {
    const run = runCup({ ...s, date }, kind, a, 2026);
    const stages = run?.stages.flatMap((x) => x.groups.filter((g) => dateKey(g.dates[0]) <= dateKey(date)).map((g) => ({ main: x.id === 'MAIN', sim: g.sim }))) ?? [];
    for (const [id, n] of famePoints(kind as never, stages)) if (n) out[id] = n;
  }
  return out;
}
const table = () => s.season!.fame!.table!.points;
const sum = () => Object.values(table()).reduce((a, b) => a + b, 0);

it('春の大会は、試合のあった日ごとに点が入る。先に計算しても、記録は変わらず、点も同じ', () => {
  s.date = day(4, 28);
  refreshFame(s);
  expect(table()).toEqual({});
  const before = JSON.stringify(s);
  const cups = cupsToDraft(s, 40);
  // 47都道府県と9地区から、自校の福岡県と九州を除いたもの
  expect(cups.filter((c) => c.kind === 'SPRING')).toHaveLength(46);
  expect(cups.filter((c) => c.kind === 'SPRING_AREA')).toHaveLength(8);
  for (const c of cups) putDraft(s, c, structuredClone(makeDraft(structuredClone(draftWorld(s)), c)));
  expect(JSON.stringify(s)).toBe(before);
  expect(cupsToDraft(s, 40)).toHaveLength(0);

  const prefs = ['福岡県', '東京都', '新潟県', '鳥取県'];
  const mine = (points: Record<string, number>) => {
    const ids = new Set(prefs.flatMap((p) => schoolsOf(p).map((x) => x.id)));
    return Object.fromEntries(Object.entries(points).filter(([id]) => ids.has(id)));
  };
  let last = 0;
  for (const d of [3, 5, 7, 11, 19]) {
    s.date = day(5, d);
    refreshFame(s);
    expect(mine(table()), `5/${d}`).toEqual(counted('SPRING', prefs, s.date));
    // 試合のあるたびに、全国の点が増える
    expect(sum()).toBeGreaterThan(last);
    last = sum();
  }
  s.date = day(6, 1);
  refreshFame(s);
  const { cups: done, points } = s.season!.fame!.years[2026];
  expect(done.filter((c) => c.startsWith('SPRING/'))).toHaveLength(47);
  expect(done.filter((c) => c.startsWith('SPRING_AREA/'))).toHaveLength(9);
  // 終わった大会の点は、途中で見せていた点ではなく、終わりの点が1度だけ入る
  expect(table()).toEqual(points);
  expect(sum()).toBeGreaterThan(last);
}, 120_000);
