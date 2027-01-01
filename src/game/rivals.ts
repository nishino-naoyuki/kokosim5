import { dateKey, toUtc, type GameDate } from '../core/calendar';
import type { CoachParts } from '../core/coach';
import { schoolYearOf } from '../core/opponents';
import { Rng } from '../core/rng';
import { findSchool } from '../core/schools';
import { coachAt } from './coach';
import type { PlayedMatch } from './history';
import type { GameState } from './state';
import { rivalTalkAfter, rivalTalkBefore, TEMPERS, type RivalLine, type Temper } from './rivalWords';

/**
 * ライバル監督。同じ年度に3度対戦した相手の監督とは「ライバル関係」になる（2027-01-01、ユーザーの指定）。
 * 3度目の試合の前に言葉を交わし、そのあとは試合のたびに感想を言い合い、正月にはあいさつに来る。
 * 話すだけで、試合の結果には触らない。監督が替わったら、関係は終わる
 */
export interface Rival {
  id: string;
  /** 監督の名前。替わったかを見分ける */
  coach: string;
  /** ライバルになった日 */
  since: string;
  /** 最後に試合の前・試合のあとに話した日 */
  before?: string;
  after?: string;
}
/** 試合のあとに見せるのを待っている話 */
export interface RivalTalk { id: string; lines: RivalLine[]; art: 'rival-before' | 'rival-after' }
export interface RivalState { list: Rival[]; said: Record<string, number>; talk?: RivalTalk }

export const RIVAL_MATCHES = 3;
/** 練習試合を続けて組んだときに、毎回は話さない（公式戦はいつも話す） */
const PRACTICE_GAP_DAYS = 14;

const stateOf = (s: GameState): RivalState => (s.rivals ??= { list: [], said: {} });
const dayOf = (key: string): GameDate => { const [year, month, day] = key.split('-').map(Number); return { year, month, day }; };

/** その学校との、今の年度の試合。前の版の記録には学校の番号がないので、校名で見分ける */
export function meetings(s: GameState, id: string): PlayedMatch[] {
  const name = findSchool(id)?.name;
  const year = schoolYearOf(s.date);
  return (s.history ?? []).filter((m) => (m.foeId ? m.foeId === id : m.foe.name === name) && schoolYearOf(dayOf(m.date)) === year);
}
const tally = (list: readonly PlayedMatch[]) => ({ n: list.length, win: list.filter((m) => m.me.runs > m.foe.runs).length, lose: list.filter((m) => m.me.runs < m.foe.runs).length });

/** 今もその学校にいる、ライバルの監督 */
export const rivalsOf = (s: GameState): Rival[] => (s.rivals?.list ?? []).filter((r) => coachAt(s, r.id, s.date)?.name === r.coach);
export const isRival = (s: GameState, id: string): boolean => rivalsOf(s).some((r) => r.id === id);
export const temperOf = (s: Pick<GameState, 'worldSeed'>, r: Pick<Rival, 'id' | 'coach'>): Temper => new Rng(`${s.worldSeed}/rival/${r.id}/${r.coach}`).pick(TEMPERS);

const rested = (today: GameDate, last: string | undefined, official: boolean): boolean =>
  last !== dateKey(today) && (official || !last || (toUtc(today) - toUtc(dayOf(last))) / 86_400_000 >= PRACTICE_GAP_DAYS);

/** 試合の前に話す相手なら、その話。3度目の試合なら、ここでライバルになる。話したことは、すぐに控える */
export function talkBefore(s: GameState, id: string, official: boolean): RivalTalk | null {
  const coach = coachAt(s, id, s.date);
  if (!coach || s.club) return null;
  const t = tally(meetings(s, id));
  let r = rivalsOf(s).find((x) => x.id === id);
  const first = !r;
  if (!r) {
    if (t.n + 1 < RIVAL_MATCHES) return null;
    r = { id, coach: coach.name, since: dateKey(s.date) };
    const st = stateOf(s);
    st.list = [...st.list.filter((x) => x.id !== id), r];
  } else if (!rested(s.date, r.before, official)) return null;
  r.before = dateKey(s.date);
  return { id, art: 'rival-before', lines: rivalTalkBefore(s, stateOf(s).said, temperOf(s, r), { ...t, first, official }) };
}

/** 試合のあとの話を用意する。戦績に残したあとに呼ぶ */
export function noteAfter(s: GameState, id: string, official: boolean): void {
  const r = rivalsOf(s).find((x) => x.id === id);
  const list = meetings(s, id);
  const last = list.at(-1);
  if (!r || !last || s.club || !rested(s.date, r.after, official)) return;
  r.after = dateKey(s.date);
  const st = stateOf(s);
  st.talk = { id, art: 'rival-after', lines: rivalTalkAfter(s, st.said, temperOf(s, r), last, tally(list)) };
}

/** 正月にあいさつに来る監督。今の年度に対戦したライバルの中から、いちばん多く戦った人 */
export function newYearRival(s: GameState): Rival | null {
  const met = rivalsOf(s).map((r) => ({ r, n: meetings(s, r.id).length })).filter((x) => x.n > 0);
  return met.sort((a, b) => b.n - a.n || (a.r.since < b.r.since ? -1 : 1))[0]?.r ?? null;
}
/** カードに出す顔と名前 */
export interface RivalFace { id: string; name: string; school: string; face: CoachParts }
export function rivalFace(s: GameState, id: string): RivalFace | null {
  const coach = coachAt(s, id, s.date);
  const school = findSchool(id);
  return coach && school ? { id, name: coach.name, school: school.name, face: coach.face } : null;
}
