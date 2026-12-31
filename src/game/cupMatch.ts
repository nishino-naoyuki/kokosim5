import { chooseBench, numberBench } from '../core/bench';
import { chooseStarter, lineupLevel, starterPool, tiredOf, withStarter, type TiredMap } from '../core/pitcherRest';
import { Rng } from '../core/rng';
import { chooseMatchStadium } from '../render/stadium';
import { createFixture, onTheDay, type Fixture } from './fixture';
import type { LineupSlot } from '../core/lineup';
import type { SchoolEntry } from '../core/schools';
import { crowdFill } from './attendance';
import { strengthOf } from './strength';
import { ensureBench } from './bench';
import { dayNumber } from './mound';
import { createNationalFixture } from './national';
import { cupRecords } from './schoolCups';
import { homeArea, matchToday, ownSquad, type OwnMatch, type Qualifier } from './qualifier';
import type { GameState } from './state';

/** 大会の相手の、この試合のスタメン。前の試合までの疲れと、自校との力の差から、相手の監督が先発を選ぶ */
export function rivalPlan(s: GameState, cup: Qualifier, match: OwnMatch & { opponent: SchoolEntry }): { starters: LineupSlot[]; tired: TiredMap; last: boolean } {
  const { roster, starters } = cup.sim.squads.get(match.opponent.id)!;
  const day = dayNumber(match.date);
  const bench = chooseBench(roster, starters);
  const pool = starterPool(roster.filter((p) => bench.includes(p.id)), starters);
  const tired = tiredOf(pool, (id) => cup.sim.mound?.get(id)?.filter((o) => o.day < day), day);
  const mine = ownSquad(s);
  const last = !cup.sim.bracket.league && match.round === cup.dates.length - 1;
  const pitcher = chooseStarter(pool, tired, { edge: lineupLevel(roster, starters) - lineupLevel(mine.roster, mine.starters), last });
  return { starters: pitcher ? withStarter(starters, pitcher.id) : starters, tired, last };
}

/** 今日の公式戦。相手の名簿・球場と、両校の前の回までの大会成績をそろえる */
export function createCupFixture(s: GameState): Fixture | null {
  if (s.club) return createNationalFixture(s.club, s);
  ensureBench(s);
  const due = matchToday(s);
  if (!due) return null;
  const { cup, match } = due;
  const koshien = cup.kind === 'KOSHIEN' || cup.kind === 'SENBATSU';
  const summer = cup.kind === 'SUMMER' || cup.kind === 'KOSHIEN';
  const left = cup.dates.length - 1 - match.round;
  const rng = new Rng(`venue/${s.worldSeed}/${cup.year}/${summer ? (koshien ? 'KOSHIEN' : homeArea(s.school).id) : `${cup.kind}/${cup.stageId}`}/${match.round}`);
  // 準決勝と決勝はメイン球場、準々決勝はサブ球場、それより前は県内の球場のどれか
  const area = cup.kind === 'SPRING_AREA' || cup.kind === 'AUTUMN_AREA';
  // 県の予選と敗者復活戦は、どの回も県内の球場のどれか
  const early = cup.stageId === 'PRE' || cup.stageId === 'REV';
  const stadium = chooseMatchStadium(koshien ? 'KOSHIEN' : cup.kind === 'JINGU' ? 'JINGU' : area ? 'DISTRICT' : 'OFFICIAL', cup.prefecture, left <= 1 && !early, rng, undefined, cup.prefecture, left >= 3 || early);
  const f = createFixture(s, match.opponent, stadium, { kind: 'TOURNAMENT', tournament: cup.title, round: match.name }, cupRecords(s, cup.kind, [match.opponent, s.school]));
  const { starters, tired, last } = rivalPlan(s, cup, match);
  // 相手校も、ベンチ入りの20人だけが出られる。背番号は大会の間変わらない（スタメンの基本の形で決める）
  const { roster, starters: usual } = cup.sim.squads.get(match.opponent.id)!;
  const bench = chooseBench(roster, usual);
  const crowd = crowdFill({ kind: cup.kind, rounds: cup.dates.length, stageId: cup.stageId, league: !!cup.sim.bracket.league }, match.round, [match.opponent, s.school].map((x) => strengthOf(s, x).rank));
  return { ...f, crowd, national: koshien || cup.kind === 'JINGU', koshien, roster: onTheDay(s, roster.filter((p) => bench.includes(p.id))), jersey: numberBench(roster, usual, bench), starters, tired, restAhead: !last, mercyRule: !koshien && (left > 0 || !!cup.sim.bracket.league) };
}
