/** 名声度が、試合のあった日ごとに増えることを、全国の大会を実際に計算して確かめる。時間がかかるので、季節ごとにファイルを分けて同時に流す */
import { expect, it } from 'vitest';
import { addDays, dateKey, type GameDate } from '../src/core/calendar';
import { famePoints } from '../src/core/fame';
import { PREFECTURES, schoolsOf } from '../src/core/schools';
import { draftWorld, makeDraft, refreshFame } from '../src/game/fame';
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

it('秋の大会も、予選・本戦とも試合のあった日ごとに入る。9月1日をまたいでも、点は次の年度へ入る', () => {
  // 予選がある県・リーグ戦の県・予選だけの東京を含める
  const areas = PREFECTURES.map((p) => p.name).filter((_, i) => i % 6 === 0);
  const ids = new Set(areas.flatMap((p) => schoolsOf(p).map((x) => x.id)));
  for (const d of [day(9, 5), day(9, 9), day(9, 17), day(9, 29)]) {
    s.date = d;
    refreshFame(s);
    expect(Object.fromEntries(Object.entries(table()).filter(([id]) => ids.has(id))), dateKey(d)).toEqual(counted('AUTUMN', areas, d));
  }
  s.date = day(11, 30);
  refreshFame(s);
  const { cups, fall, points } = s.season!.fame!.years[2027];
  expect(['AUTUMN/', 'AUTUMN_AREA/', 'JINGU/'].map((k) => cups.filter((c) => c.startsWith(k)).length)).toEqual([47, 10, 1]);
  expect(points).toEqual({});
  expect(table()).toEqual(fall);
}, 120_000);

it('地区大会の途中の点も、その日まで計算したものと同じ', () => {
  const areas = ['東北', '近畿', '九州'];
  const date = day(10, 20);
  s.date = date;
  const made = Object.assign({}, ...areas.map((area) => {
    const d = makeDraft(draftWorld(s), { kind: 'AUTUMN_AREA', area, year: 2026, from: day(10, 8), live: false });
    return Object.fromEntries(d.days.filter(([k]) => k <= dateKey(date)).at(-1)?.[1] ?? []);
  }));
  expect(made).toEqual(counted('AUTUMN_AREA', areas, date));
  expect(addDays(date, 1)).toEqual(day(10, 21));
}, 120_000);
