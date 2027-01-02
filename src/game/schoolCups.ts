import { emptyBat, emptyPit, type TeamBox } from '../core/matchSim';
import { isNationId } from '../core/nationTeam';
import { schoolYearOf } from '../core/opponents';
import type { SchoolEntry } from '../core/schools';
import { champion } from '../core/tournament';
import { addLines, type PlayerRecord, type SimTournament } from '../core/tournamentSim';
import { autumnRegion, berths, KINKI_DECIDER, springRegion } from '../data/cupFormats';
import { lostSummer } from './koshien';
import { cupTitle, currentKoshien, currentQualifier, homeArea, isDrawn, nationalKoshien, otherQualifier, type Qualifier } from './qualifier';
import { isPreOnly, runCup, topsOf, type SeasonKind } from './season';
import type { GameState } from './state';

/** ある学校が、今年度に出た公式の大会 */
export interface SchoolCup {
  kind: Qualifier['kind'];
  title: string;
  /** 今日までに終わった、その学校の試合の成績（戦った順） */
  boxes: TeamBox[];
}

/** その学校が出ていれば、終わった試合の成績を集める。出ていなければ null */
function boxesIn(sims: readonly SimTournament[], id: string): TeamBox[] | null {
  const mine = sims.filter((sim) => sim.bracket.slots.some((t) => t?.id === id));
  if (!mine.length) return null;
  return mine.flatMap(({ bracket, results }) => bracket.matches.flat().flatMap((m) => {
    const g = results.get(`${m.round}-${m.index}`);
    return g && m.a?.id === id ? [g.boxA] : g && m.b?.id === id ? [g.boxB] : [];
  }));
}

/**
 * ある学校が、今年度に出た大会すべて（始まった順）と、今日までの成績。
 * どの大会も、トーナメント表や対戦前の画面と同じ計算の結果から集める。ここで数字を作ることはない。
 * 選手の成績は、高校の詳細・対戦前・大会の画面・試合中のどこから開いても、必ずこれを使う。
 */
export function schoolCups(w: GameState, s: SchoolEntry): SchoolCup[] {
  if (isNationId(s.id)) {
    const cup = w.cupOf?.();
    const boxes = cup && boxesIn([cup.sim], s.id);
    return cup && boxes ? [{ kind: cup.kind, title: cup.title, boxes }] : [];
  }
  const { id, prefecture: pref } = s;
  const year = schoolYearOf(w.date);
  const cups: SchoolCup[] = [];
  const put = (kind: SchoolCup['kind'], title: string, sims: readonly SimTournament[]) => {
    const boxes = boxesIn(sims, id);
    if (boxes) cups.push({ kind, title, boxes });
    return !!boxes;
  };
  const season = (kind: SeasonKind, area: string) => {
    const run = runCup(w, kind, area, year);
    return { run, joined: !!run && put(kind, run.title, run.stages.flatMap((x) => x.groups.map((g) => g.sim))) };
  };
  /** 県の大会と、そこから進んだ地区大会。地区大会は隣の県の計算もいるので、進んだ学校だけ調べる */
  const half = (from: 'SPRING' | 'AUTUMN') => {
    const { run, joined } = season(from, pref);
    if (!joined || !run!.done) return false;
    const spring = from === 'SPRING';
    const place = run!.order.indexOf(id);
    const seats = Math.max(berths(pref, year, spring), !spring && KINKI_DECIDER.includes(pref) ? 3 : 0);
    if (place < 0 || (!isPreOnly(from, pref) && place >= seats)) return false;
    return season(`${from}_AREA`, spring ? springRegion(pref) : autumnRegion(pref)).joined;
  };

  half('SPRING');
  const area = homeArea(s);
  const home = area.id === homeArea(w.school).id;
  if (isDrawn(w, area)) {
    const sim = (home ? currentQualifier(w)?.sim : null) ?? otherQualifier(w, home ? { ...area, schools: area.schools.filter((x) => x.id !== w.school.id) } : area);
    // 前の版で行った大会で、計算し直すと優勝校が変わってしまうときは、その成績を使わない
    const winner = lostSummer(w, area.schools, year, sim.bracket);
    if (winner ? winner === id : put('SUMMER', cupTitle(area), [sim]) && champion(sim.bracket)?.id === id) {
      const koshien = currentKoshien(w)?.sim ?? nationalKoshien(w);
      if (koshien) put('KOSHIEN', '夏の甲陽園', [koshien]);
    }
  }
  if (half('AUTUMN') && topsOf(w, 'AUTUMN_AREA', autumnRegion(pref), year)?.[0] === id) season('JINGU', '');
  const spring = w.season?.senbatsu;
  if (spring?.year === year && spring.ids.includes(id)) season('SENBATSU', '');
  return cups;
}

/** 選手ID → 成績の合計 */
export function sumBoxes(boxes: readonly TeamBox[]): Map<string, PlayerRecord> {
  const out = new Map<string, PlayerRecord>();
  const of = (id: string) => {
    let r = out.get(id);
    if (!r) out.set(id, (r = { bat: emptyBat() }));
    return r;
  };
  for (const b of boxes) {
    for (const [id, line] of b.bat) addLines(of(id).bat, line);
    for (const [id, line] of b.pit) addLines((of(id).pit ??= emptyPit()), line);
  }
  return out;
}

/** ある大会での、いくつかの学校の選手の成績。予選と本大会に分かれている大会では、合わせて数える */
export const cupRecords = (w: GameState, kind: SchoolCup['kind'], schools: readonly SchoolEntry[]): Map<string, PlayerRecord> =>
  new Map(schools.flatMap((s) => [...sumBoxes(schoolCups(w, s).find((c) => c.kind === kind)?.boxes ?? [])]));

