/**
 * 試合の中断と再開。
 *
 * 1球の計算が終わるたびに、試合のすべてと乱数の続きを、ゲーム全体のセーブとは別の場所に書く。
 * 投げた球の結果は、画面に出る前に残るので、アプリを閉じて開き直しても選び直せない。
 * 中断データが壊れていても、ゲーム全体のセーブには影響しない。
 */
import { renameCups } from './cupNames';
import { fromGraphJson, toGraphJson } from '../core/graphJson';
import type { RngState } from '../core/rng';
import type { Player } from '../core/types';
import type { LiveMatchState } from '../match/types';
import type { TeamMove } from '../match/cpuManager';
import { billingLabel, fixtureKey, type Fixture } from './fixture';
import { JAPAN_ID } from '../core/nationTeam';
import { nationalView } from './national';
import { matchToday } from './qualifier';
import type { GameState } from './state';

/** 中断データの版。試合の状態の形を、前のデータで続けられないように変えたら上げる */
export const SUSPEND_VERSION = 1;
const SUSPEND_KEY = 'kokosim5.suspend.v1';

/** 中断した試合の、再開に要るもの */
export interface SuspendedMatch {
  match: LiveMatchState;
  fixture: Fixture;
  rng: RngState;
  /** 開始の場面を見終えて、投球の画面に入っているか */
  started: boolean;
  /** まだ画面で見せていない選手交代と、最後に見せたときの両校の投手 */
  moves: TeamMove[];
  seen: { A: Player; B: Player } | null;
  /** もう知らせた、自動の一時停止の場面 */
  announced: string[];
  /** ここまでに録画した出来事の数（game/filming.ts）。前の版のデータにはない */
  filmed?: number;
}

/** 再開の案内に出す、試合のあらまし */
export interface SuspendInfo {
  official: boolean;
  title: string;
  opponent: string;
  inning: number;
  isBottom: boolean;
  outs: number;
  mine: number;
  foe: number;
}

interface Header {
  v: number;
  /** どのゲームの、何月何日の、どの相手か（fixtureKey） */
  key: string;
  opponentId: string;
  info: SuspendInfo;
  /** 本体の確かめ算 */
  sum: string;
}

/** 書く場所。null なら書かない（確認用のその場かぎりのゲーム） */
let store: string | null = SUSPEND_KEY;
export function setSuspendStore(key: string | null): void {
  store = key;
  memo = null;
}
export const canSuspend = (): boolean => store !== null;

export type LostReason = 'BROKEN' | 'OLD';
let lost: LostReason | null = null;
/** 使えない中断データを捨てたときの、わけ。1度だけ返す */
export function takeLost(): LostReason | null {
  const was = lost;
  lost = null;
  return was;
}

function sumOf(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `${text.length}-${(h >>> 0).toString(36)}`;
}

/** 成績の表は大会の全選手ぶんあるので、この試合の両校だけを残す */
export function trimFixture(f: Fixture, m: LiveMatchState): Fixture {
  if (!f.records) return f;
  const ids = new Set([m.teamA, m.teamB].flatMap((t) => [...t.lineup, ...t.bench, ...t.bullpen, ...t.retired, t.pitcher.player]).concat(f.roster).map((p) => p.id));
  return { ...f, records: new Map([...f.records].filter(([id]) => ids.has(id))) };
}

/** 中断データを書く。書けなければ false（前のデータは残る） */
export function writeSuspended(d: SuspendedMatch): boolean {
  if (!store) return false;
  const { match: m, fixture: f } = d;
  const mineFirst = m.teamA.isPlayerTeam;
  try {
    const body = toGraphJson({ ...d, fixture: trimFixture(f, m) });
    const head: Header = {
      v: SUSPEND_VERSION, key: f.key, opponentId: f.opponent.id, sum: sumOf(body),
      info: {
        official: f.billing.kind === 'TOURNAMENT', title: billingLabel(f.billing), opponent: f.opponent.name,
        inning: m.inning, isBottom: m.isBottom, outs: m.outs, mine: mineFirst ? m.scoreA : m.scoreB, foe: mineFirst ? m.scoreB : m.scoreA,
      },
    };
    localStorage.setItem(store, `${JSON.stringify(head)}\n${body}`);
    memo = null;
    return true;
  } catch {
    return false;
  }
}

export function dropSuspended(): void {
  memo = null;
  if (!store) return;
  try {
    localStorage.removeItem(store);
  } catch {
    /* 保存できない環境では、消すものもない */
  }
}

let memo: { raw: string; at: string; head: Header; body: string } | null = null;

/** 今のゲーム・今の日付の中断データ。合わないもの・壊れたもの・版の違うものは、それだけを捨てる */
function read(from: GameState): { head: Header; body: string } | null {
  if (!store) return null;
  let s = from.club ?? from;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(store);
  } catch {
    return null;
  }
  if (!raw) return null;
  const at = `${s.worldSeed}/${s.school.id}/${s.date.year}/${s.date.month}/${s.date.day}/${s.history?.length ?? 0}`;
  if (memo?.raw === raw && memo.at === at) return memo;
  const cut = raw.indexOf('\n');
  const body = raw.slice(cut + 1);
  let head: Header;
  try {
    head = JSON.parse(raw.slice(0, cut)) as Header;
    if (typeof head.v !== 'number' || (head.v === SUSPEND_VERSION && (head.sum !== sumOf(body) || !head.info))) throw new Error('broken');
  } catch {
    dropSuspended();
    lost = 'BROKEN';
    return null;
  }
  if (head.v !== SUSPEND_VERSION) {
    dropSuspended();
    lost = 'OLD';
    return null;
  }
  // 日本代表の試合は、代表の見え方のゲームと合わせる
  if (isJapan(head)) s = nationalView(s) ?? s;
  const due = matchToday(s);
  // 別のゲームや、もう終わった試合のもの
  if (head.key !== fixtureKey(s, head.opponentId) || (head.info.official ? due?.match.opponent?.id !== head.opponentId : due !== null)) {
    dropSuspended();
    return null;
  }
  memo = { raw, at, head, body };
  return memo;
}

const isJapan = (h: Header): boolean => h.key.split('/')[1] === JAPAN_ID;
/** 中断中なのが、日本代表の試合か */
export const suspendedNational = (s: GameState): boolean => {
  const found = read(s);
  return !!found && isJapan(found.head);
};

/** 中断中の試合のあらまし。なければ null */
export const suspendedInfo = (s: GameState): SuspendInfo | null => read(s)?.head.info ?? null;

const isTeam = (t: LiveMatchState['teamA'] | undefined): boolean =>
  !!t && t.lineup?.length >= 9 && t.lineup.every((p) => !!p?.abilities) && !!t.pitcher?.player?.abilities && Array.isArray(t.bench) && Array.isArray(t.bullpen);

/** 中断した試合を読み込む。続けられない形なら、捨てて null */
export function openSuspended(s: GameState): SuspendedMatch | null {
  const found = read(s);
  if (!found) return null;
  try {
    const d = fromGraphJson(renameCups(found.body)) as SuspendedMatch;
    const { match: m, rng } = d;
    if (!isTeam(m.teamA) || !isTeam(m.teamB) || !(m.book?.runners instanceof Map) || !m.bases || !m.stadium || rng.state.length !== 4 || !rng.state.every(Number.isInteger)) throw new Error('broken');
    return d;
  } catch {
    dropSuspended();
    lost = 'BROKEN';
    return null;
  }
}
