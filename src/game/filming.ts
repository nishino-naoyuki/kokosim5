/**
 * いま戦っている試合を録る。どの試合も自動で録っておき、残すかどうかは試合のあとで決める。
 * 録れなくなっても、試合はそのまま続ける。
 */
import { dateKey } from '../core/calendar';
import type { LiveMatchState, PaResultTile } from '../match/types';
import type { Fixture } from './fixture';
import { game } from './state';
import { trimFixture } from './suspend';
import { makeTape, Recorder, type Tape, type TapeEntry, type TapeExtra, type TapeKind, type TapeOwner } from './tape';
import { keepVideo, putLive, readLive, type SaveResult } from './videos';

interface Filming {
  id: string;
  rec: Recorder;
  m: LiveMatchState;
  f: Fixture;
  own: TapeOwner;
  date: string;
  /** 中断する前に録った分。欠けていれば null（続きだけの録画になる） */
  earlier: Promise<TapeEntry[] | null>;
  kept: number;
  saved: boolean;
  champion: string;
  feat: string;
}
let now: Filming | null = null;

function begin(m: LiveMatchState, f: Fixture, kept: number): void {
  const s = game();
  now = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    rec: new Recorder(m.matchId, kept), m, f: trimFixture(f, m), own: { school: s.school, jersey: { ...s.jersey }, month: s.date.month },
    date: dateKey(s.date), earlier: kept ? readLive(m.matchId, kept) : Promise.resolve([]), kept, saved: false, champion: '', feat: '',
  };
}

/** 試合の始まりから録る。前の試合の録画は、残していなければここで消える */
export function startFilming(m: LiveMatchState, f: Fixture): void {
  begin(m, f, 0);
  film('START', m);
}
/** 中断した試合の続きを録る。kept は、中断したときまでに録った数 */
export const resumeFilming = (m: LiveMatchState, f: Fixture, kept = 0): void => begin(m, f, kept);

export function film(kind: TapeKind, m: LiveMatchState, extra?: TapeExtra): void {
  if (now?.m !== m) return;
  try {
    const entry = now.rec.add(kind, m, now.f, now.own, extra);
    putLive(now.kept + now.rec.entries.length - 1, m.matchId, entry);
  } catch (e) {
    console.warn('この試合の録画をやめます', e);
    now = null;
  }
}

/** 優勝した試合で画面に出した「初優勝」と「春夏連覇」など */
export function filmChampion(m: LiveMatchState, text: string, feat = ''): void {
  if (now?.m === m) Object.assign(now, { champion: text, feat });
}

/** ここまでに録った数（中断データに入れて、続きから録る） */
export const filmedCount = (m: LiveMatchState): number => (now?.m === m ? now.kept + now.rec.entries.length : 0);

/** 録り終えて、まだ残すかどうかを決められる試合 */
export type FilmState = 'NONE' | 'READY' | 'SAVED';
export const filmState = (): FilmState => (!now?.m.isGameOver || !now.rec.entries.some((e) => e.kind === 'PITCH') ? 'NONE' : now.saved ? 'SAVED' : 'READY');
/** 録り終えた試合。録画の一覧で、残し忘れた試合を知らせる */
export const filmedMatch = (): LiveMatchState | null => (filmState() === 'NONE' ? null : now!.m);

export async function filmedTape(tileLabel: (t: PaResultTile) => string): Promise<Tape | null> {
  if (filmState() === 'NONE') return null;
  const { id, rec, m, f, date, earlier } = now!;
  const { champion, feat } = now!;
  const tape = makeTape(id, m, f, [...((await earlier) ?? []), ...rec.entries], date, tileLabel);
  return champion ? { ...tape, head: { ...tape.head, champion, ...(feat ? { feat } : {}) } } : tape;
}

/** 録り終えた試合を残す。instead は、代わりに消す録画 */
export async function saveFilmed(tileLabel: (t: PaResultTile) => string, instead?: string): Promise<SaveResult> {
  const at = now;
  const tape = await filmedTape(tileLabel);
  if (!tape || !at) return 'FAIL';
  const done = await keepVideo(tape, instead);
  if (done === 'OK') at.saved = true;
  return done;
}
