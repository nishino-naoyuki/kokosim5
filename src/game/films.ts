import { dateKey, type GameDate } from '../core/calendar';
import { autumnRegion, REGIONS } from '../data/cupFormats';
import type { HeroNote } from './hero';
import { HUDDLE_PATTERNS, type HuddlePattern, type HuddleReason } from './filmWords';
import type { OwnMatch, Qualifier } from './qualifier';
import type { GameState } from './state';
import { Rng } from '../core/rng';
import type { AnthemNote } from './anthem';
import type { Said } from './wordPool';

/**
 * 行事と試合の前後の映像（円陣・校歌・ヒーローインタビュー・閉会式・甲子園の土・引退式・入学式・ドラフト会議）の、流す順番の控え。
 *
 * 流すと決まった時に waiting に入れて保存し、見終えた（飛ばした）時に seen へ移す。
 * 途中でアプリを終えても、次に開いた時に最初から流れるので、抜けることも、2度流れることもない。
 */
export type Film =
  | { kind: 'ANTHEM'; key: string; note: AnthemNote }
  | { kind: 'INTERVIEW'; key: string; note: HeroNote }
  | { kind: 'SAND'; key: string; note: SandNote }
  | { kind: 'RETIRE'; key: string }
  | { kind: 'CLOSING'; key: string; note: ClosingNote }
  | { kind: 'DRAFT'; key: string }
  | { kind: 'DRAFT_PRESS'; key: string };

/** 優勝した甲子園の閉会式 */
export interface ClosingNote {
  cup: 'KOSHIEN' | 'SENBATSU';
  year: number;
  /** 決勝の相手（準優勝校） */
  foeId: string;
  score: [mine: number, theirs: number];
}

/** 甲子園で敗れた試合 */
export interface SandNote {
  cup: 'KOSHIEN' | 'SENBATSU';
  title: string;
  round: string;
  final: boolean;
  foe: string;
  score: [mine: number, theirs: number];
}

export interface FilmState {
  waiting: Film[];
  seen: string[];
  /** 前の円陣の形。続けて同じにしない */
  huddle?: HuddlePattern;
  /** インタビューと新入生の言葉を、種類ごとにいくつ使ったか（wordPool.ts）。同じ言葉を2度出さない */
  said?: Said;
}

const SEEN_KEPT = 40;
type World = Pick<GameState, 'films'>;
const stateOf = (s: World): FilmState => (s.films ??= { waiting: [], seen: [] });

export const filmSeen = (s: World, key: string): boolean => !!s.films?.seen.includes(key);

/** 流す映像を控える。もう見たものと、控えてあるものは、増やさない */
export function addFilm(s: World, film: Film): void {
  const { waiting } = stateOf(s);
  if (!filmSeen(s, film.key) && !waiting.some((f) => f.key === film.key)) waiting.push(film);
}

export const nextFilm = (s: World): Film | null => s.films?.waiting[0] ?? null;

/** 見終えた（飛ばした）しるしを付ける。保存は呼ぶ側で行う */
export function endFilm(s: World, key: string): void {
  const f = stateOf(s);
  f.waiting = f.waiting.filter((x) => x.key !== key);
  if (!f.seen.includes(key)) f.seen = [...f.seen, key].slice(-SEEN_KEPT);
}

/** 映像で使った言葉の数を足す。映像を見終えた時に、しるしと一緒に残す */
export function addSaid(s: World, used: Said): void {
  const f = stateOf(s);
  f.said = { ...f.said };
  for (const [k, n] of Object.entries(used)) f.said[k] = (f.said[k] ?? 0) + n;
}

export const entranceKey = (s: Pick<GameState, 'date'>): string => `ENTRANCE/${s.date.year}`;
export const draftKey = (year: number): string => `DRAFT/${year}`;
export const retireKey = (year: number): string => `RETIRE/${year}`;
/** 今年の新入生の自己紹介を、これから見せるか。入部式の画面を閉じたあとには流さない */
export const entranceDue = (s: Pick<GameState, 'films' | 'date' | 'entranceShown' | 'roster'>): boolean =>
  !s.entranceShown && s.date.month === 4 && s.date.day === 8 && !filmSeen(s, entranceKey(s)) && s.roster.some((p) => p.grade === 1);

/**
 * 円陣を組む試合か。
 * 夏は県（北海道と東京は2つの大会のそれぞれ）の決勝。秋は、勝てば地区の一般枠の順位に入る、地区大会の回。甲子園は初戦と決勝。
 */
export function huddleReason(prefecture: string, cup: Qualifier, match: Pick<OwnMatch, 'round'>): HuddleReason | null {
  const { bracket } = cup.sim;
  if (bracket.league) return null;
  const last = match.round === bracket.rounds - 1;
  if (cup.kind === 'SUMMER') return last ? 'KOSHIEN' : null;
  if (cup.kind === 'KOSHIEN' || cup.kind === 'SENBATSU') return last ? 'FINAL' : cup.path.some((m) => m.score) ? null : 'FIRST';
  if (cup.kind !== 'AUTUMN_AREA' || cup.stageId !== 'MAIN') return null;
  // 勝つと、残りは 2^(あとの回) 校。それが枠の数に初めて収まる回
  const quota = REGIONS[autumnRegion(prefecture)].senbatsu;
  const after = 2 ** (bracket.rounds - 1 - match.round);
  return after <= quota && after * 2 > quota ? 'SENBATSU' : null;
}

export const huddleKey = (date: GameDate): string => `HUDDLE/${dateKey(date)}`;

/** 今日の円陣の形。前と同じ形は続けない */
export function huddlePattern(s: Pick<GameState, 'films' | 'worldSeed' | 'date'>): HuddlePattern {
  const list = HUDDLE_PATTERNS.filter((p) => p !== s.films?.huddle);
  return new Rng(`${s.worldSeed}/${huddleKey(s.date)}`).pick(list);
}
