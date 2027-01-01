import { addDays, dateKey, type GameDate } from '../core/calendar';
import { schoolsOf, PREFECTURES, findSchool, type SchoolEntry } from '../core/schools';
import { clamp, Rng } from '../core/rng';
import type { AbilityKey, Player } from '../core/types';
import { ownFame } from './fame';
import type { GameState } from './state';

/**
 * 名声度で起きること。点は画面に出さず、段階の言葉だけを見せる（2027-01-01、ユーザーの指定）。
 * 段階が上がると、県外の強い学校から練習試合の依頼が来て、全国からいい新入生が入ってくる
 */
export interface FameStage {
  /** この点から */
  from: number;
  label: string;
  /** 月の初めに、練習試合の依頼が来る割合と、来る学校の数 */
  invite: number;
  schools: number;
  /** 申し込んでくる学校の強さ（全国の戦力の順で、上から何校までか） */
  within: number;
  /** 監督を慕って、県外から入ってくる1年生 */
  recruits: number;
}
export const FAME_STAGES: readonly FameStage[] = [
  { from: 0, label: 'まだ無名', invite: 0, schools: 0, within: 0, recruits: 0 },
  { from: 1, label: '駆け出し', invite: 0, schools: 0, within: 0, recruits: 0 },
  { from: 11, label: '地元で評判', invite: 0.15, schools: 1, within: 900, recruits: 0 },
  { from: 30, label: '県の名将', invite: 0.4, schools: 1, within: 400, recruits: 1 },
  { from: 60, label: '全国区の監督', invite: 0.65, schools: 1, within: 150, recruits: 1 },
  { from: 120, label: '日本の名将', invite: 0.85, schools: 2, within: 80, recruits: 2 },
  { from: 200, label: '伝説の監督', invite: 1, schools: 2, within: 40, recruits: 3 },
];
export const fameStageAt = (points: number): number => FAME_STAGES.reduce((at, x, i) => (points >= x.from ? i : at), 0);
export const fameLabel = (points: number): string => FAME_STAGES[fameStageAt(points)].label;
export const ownStage = (s: GameState): number => fameStageAt(ownFame(s).total);

/** 練習試合の依頼。until の日まで、相手選びのいちばん上に出る */
export interface PracticeInvite { id: string; until: string }

/** 今日、受けられる依頼の学校 */
export const invitesOn = (s: Pick<GameState, 'invites' | 'date'>): SchoolEntry[] =>
  (s.invites ?? []).filter((x) => x.until >= dateKey(s.date)).flatMap((x) => findSchool(x.id) ?? []);

/** 月の初めに、依頼が来るかを決める。7・8月は、どの学校も大会なので来ない。来た学校を返す */
export function rollInvites(s: GameState, date: GameDate): SchoolEntry[] {
  s.invites = (s.invites ?? []).filter((x) => x.until >= dateKey(date));
  if (date.month === 7 || date.month === 8) return [];
  const stage = FAME_STAGES[ownStage(s)];
  if (!stage.invite) return [];
  const rng = new Rng(`${s.worldSeed}/invite/${dateKey(date)}`);
  if (!rng.chance(stage.invite)) return [];
  const all = PREFECTURES.flatMap((p) => schoolsOf(p.name)).sort((a, b) => b.total - a.total || (a.id < b.id ? -1 : 1));
  const far = all.slice(0, stage.within).filter((x) => x.prefecture !== s.school.prefecture && !s.invites!.some((i) => i.id === x.id));
  const out = rng.shuffle(far).slice(0, stage.schools);
  const last = addDays({ year: date.month === 12 ? date.year + 1 : date.year, month: (date.month % 12) + 1, day: 1 }, -1);
  s.invites.push(...out.map((x) => ({ id: x.id, until: dateKey(last) })));
  return out;
}

/** 県外から来る1年生の、ほかの部員より高い分 */
const RECRUIT_EDGE = 9;
/** 監督を慕って県外から来た部員を、新入生の中から決めて、能力を上げる。入部のときに1度だけ呼ぶ */
export function bringRecruits(s: GameState, list: readonly Player[]): Player[] {
  const rng = new Rng(`${s.worldSeed}/recruit/${s.date.year}`);
  const others = PREFECTURES.map((p) => p.name).filter((p) => p !== s.school.prefecture);
  const men = rng.shuffle(list.filter((p) => !p.monster)).slice(0, FAME_STAGES[ownStage(s)].recruits);
  for (const p of men) {
    const edge = RECRUIT_EDGE + rng.int(-2, 4);
    for (const k of Object.keys(p.abilities) as AbilityKey[]) if (k !== 'guts' && k !== 'lead' && k !== 'bunt') p.abilities[k] = Math.round(clamp(p.abilities[k] + edge, 5, 90));
    p.from = rng.pick(others);
  }
  return men;
}
