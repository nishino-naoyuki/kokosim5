/**
 * 監督の名声度。秋の大会から翌年の夏の甲子園までの成績で貯まり、9月1日に3分の1になって次の年へ続く。
 * 夏の甲子園が終わった時点で、8強に入った監督のうち、いちばん高い人が日本代表の監督に選ばれる（game/national.ts）。
 * 点はどれも、実際に計算した（自校は実際に戦った）大会の結果から数える。点数の表は core/fame.ts。
 */
import { carryOver, famePoints, fameYearOf, fameYearOfCup, reachesOf, type FameCup, type FameReach } from '../core/fame';
import { schoolYearOf } from '../core/opponents';
import { findSchool, PREFECTURES } from '../core/schools';
import { champion } from '../core/tournament';
import type { SimTournament } from '../core/tournamentSim';
import { autumnRegion, REGION_NAMES, REGIONS, springRegion } from '../data/cupFormats';
import { currentKoshien, currentQualifier, nationalKoshien, summerAreas, summerOf } from './qualifier';
import { fameAsPref, fameStages, noteFame, runCup, SEASON_KINDS, type SeasonKind } from './season';
import type { GameState } from './state';

/** 夏の甲子園で8強に入った監督。[学校ID, 名声度, 夏の成績]。高い順 */
export type FameRank = [id: string, points: number, reach: FameReach];

const bookOf = (s: GameState, year: number) => s.season?.fame?.years[year];
const carryOf = (s: GameState, id: string, year: number): number => {
  const c = s.season?.fame?.carry;
  return c?.year === year ? c.points[id] ?? 0 : 0;
};
const noted = (s: GameState, kind: FameCup, area: string, year: number): boolean => !!bookOf(s, fameYearOfCup(kind, year))?.cups.includes(`${kind}/${year}/${area}`);
const homeOf = (s: GameState, kind: SeasonKind): string => {
  const p = s.school.prefecture;
  return kind === 'SPRING' || kind === 'AUTUMN' ? p : kind === 'SPRING_AREA' ? springRegion(p) : kind === 'AUTUMN_AREA' ? autumnRegion(p) : '';
};
const noteRun = (s: GameState, kind: SeasonKind, area: string, year: number): void => {
  if (noted(s, kind, area, year)) return;
  const run = runCup(s, kind, area, year);
  if (run?.done) noteFame(s, kind, area, year, fameStages(run));
};

/** 日付が進むたびに呼ぶ。9月1日を過ぎていれば点を3分の1にし、自校の終わった大会を控えに足す */
export function keepFame(s: GameState): void {
  if (!s.season) return;
  const now = fameYearOf(s.date);
  const fame = s.season.fame;
  for (const y of Object.keys(fame?.years ?? {}).map(Number).sort((a, b) => a - b)) {
    if (y >= now) break;
    const old = fame!.carry?.year === y ? fame!.carry.points : {};
    const points: Record<string, number> = {};
    for (const id of new Set([...Object.keys(old), ...Object.keys(fame!.years[y].points)])) {
      const n = carryOver((old[id] ?? 0) + (fame!.years[y].points[id] ?? 0));
      if (n) points[id] = n;
    }
    fame!.carry = { year: y + 1, points };
    delete fame!.years[y];
  }
  const year = schoolYearOf(s.date);
  for (const kind of SEASON_KINDS) if (s.season.cups[kind]?.year === year) noteRun(s, kind, homeOf(s, kind), year);
}

/**
 * 夏の甲子園が終わった時点の、8強の監督の名声度。まだ終わっていなければ null。
 * まだ数えていない大会は、ここで数える。この機能より前のセーブで、県の大会の控えがないときは、8強の監督の県だけを計算する
 */
export function rankFame(s: GameState): FameRank[] | null {
  const { year } = s.date;
  const cup = nationalKoshien(s);
  if (!s.season || !cup || !champion(cup.bracket)) return null;
  const top = reachesOf(cup);
  const prefs = new Set([...top.keys()].map((id) => (id === s.school.id ? s.school : findSchool(id))!.prefecture));
  for (const p of prefs) {
    noteRun(s, 'AUTUMN', p, year - 1);
    noteRun(s, 'SPRING', p, year);
  }
  for (const r of REGION_NAMES) {
    noteRun(s, 'AUTUMN_AREA', r, year - 1);
    if (REGIONS[r].spring) noteRun(s, 'SPRING_AREA', r, year);
  }
  noteRun(s, 'JINGU', '', year - 1);
  noteRun(s, 'SENBATSU', '', year - 1);
  for (const a of PREFECTURES.flatMap((p) => summerAreas(p.name))) {
    if (noted(s, 'SUMMER', a.id, year)) continue;
    const sim = summerOf(s, a, year);
    if (sim) noteFame(s, 'SUMMER', a.id, year, [{ main: true, sim }]);
  }
  noteFame(s, 'KOSHIEN', '', year, [{ main: true, sim: cup }]);
  const points = bookOf(s, year)?.points ?? {};
  // 同じ点なら、夏の成績が上の監督を先にする
  return [...top].map(([id, reach]): FameRank => [id, (points[id] ?? 0) + carryOf(s, id, year), reach])
    .sort((a, b) => b[1] - a[1] || a[2] - b[2] || a[0].localeCompare(b[0]));
}

const LABELS: readonly (readonly [FameCup, string])[] = [
  ['AUTUMN', '秋の県大会'], ['AUTUMN_AREA', '秋の地区大会'], ['JINGU', '明治神宮大会'], ['SENBATSU', '春のセンバツ'],
  ['SPRING', '春の県大会'], ['SPRING_AREA', '春の地区大会'], ['SUMMER', '夏の地方大会'], ['KOSHIEN', '夏の甲陽園'],
];
/** 自分の、今の名声度と内訳。途中の大会は、今日までの分が入る。見るだけで、控えは変えない */
export function ownFame(s: GameState): { total: number; carry: number; cups: { label: string; points: number }[] } {
  const now = fameYearOf(s.date);
  const year = schoolYearOf(s.date);
  const own = bookOf(s, now)?.own ?? {};
  const live = (kind: FameCup): number | null => {
    if (fameYearOfCup(kind, year) !== now) return null;
    let stages: { main: boolean; sim: SimTournament }[] = [];
    if (kind === 'SUMMER' || kind === 'KOSHIEN') {
      const cup = kind === 'SUMMER' ? currentQualifier(s) : currentKoshien(s);
      if (cup?.year === year) stages = [{ main: true, sim: cup.sim }];
    } else if (s.season?.cups[kind]?.year === year) {
      const run = runCup(s, kind, homeOf(s, kind), year);
      if (run) stages = fameStages(run);
    }
    return stages.length ? famePoints(kind, stages, kind.endsWith('_AREA') && fameAsPref(kind, homeOf(s, kind as SeasonKind))).get(s.school.id) ?? 0 : null;
  };
  const cups = LABELS.flatMap(([kind, label]) => {
    const key = Object.keys(own).find((k) => k.startsWith(`${kind}/`));
    const points = key ? own[key] : live(kind);
    return points === null ? [] : [{ label, points }];
  });
  const carry = carryOf(s, s.school.id, now);
  return { total: carry + cups.reduce((a, c) => a + c.points, 0), carry, cups };
}
