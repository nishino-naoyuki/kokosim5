import { chooseBench, numberBench } from '../core/bench';
import { buildDhLineup } from '../core/lineup';
import { managerOf, managerPartsFromSeed } from '../core/manager';
import { createOpponentRoster, schoolYearOf } from '../core/opponents';
import { findSchool } from '../core/schools';
import type { ClosingCeremonyShow } from '../render/ceremony/closingCeremonyWorld';
import { leaderOf } from './ceremony';
import { coachAt, ownCoach } from './coach';
import type { ClosingNote } from './films';
import { benchLine } from './filmShows';
import { currentCup, cupNumber } from './qualifier';
import type { GameState } from './state';

/** 優勝した甲子園の閉会式。相手校が見つからなければ null */
export function closingShowOf(s: GameState, note: ClosingNote, nameOf: (name: string) => string): ClosingCeremonyShow | null {
  const school = findSchool(note.foeId);
  if (!school) return null;
  const spring = note.cup === 'SENBATSU';
  const cup = currentCup(s);
  const squad = cup?.kind === note.cup && cup.year === note.year ? cup.sim.squads.get(note.foeId) : undefined;
  const roster = squad?.roster ?? createOpponentRoster(s.worldSeed, school, schoolYearOf(s.date), spring ? 'AUTUMN' : 'SUMMER');
  const starters = squad?.starters ?? buildDhLineup(roster);
  const ids = chooseBench(roster, starters);
  const jersey = numberBench(roster, starters, ids);
  const bench = roster.filter((p) => ids.includes(p.id)).sort((a, b) => (jersey[a.id] ?? 99) - (jersey[b.id] ?? 99));
  const captain = leaderOf(bench);
  const { members } = benchLine(s);
  // 決勝の日が分からなくなってから見ることはないので、今日の日付を写真に入れる
  const { year, month, day } = s.date;
  return {
    title: `第${cupNumber(note.year)}回 ${spring ? '選抜高校野球大会' : '全国高校野球選手権大会'}`, spring,
    own: { name: nameOf(s.school.name), prefecture: s.school.prefecture, uniform: s.school.uniform, members, jersey: s.jersey, coachFace: ownCoach(s).face },
    foe: { name: nameOf(school.name), prefecture: school.prefecture, uniform: school.uniform, members: [captain, ...bench.filter((p) => p !== captain)].slice(0, 20), jersey, coachFace: coachAt(s, school.id, s.date)?.face ?? ownCoach(s).face },
    score: note.score, manager: managerPartsFromSeed(managerOf(s).faceSeed), date: `${year}.${month}.${day}`, seed: `${s.worldSeed}/${note.year}/${note.cup}/closing`,
  };
}
