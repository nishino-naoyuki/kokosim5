/**
 * 試合の録画の中身。映像ではなく、1球ごとの結果と、試合の状態の変わった所だけを順に残す（1試合およそ0.4MB）。
 *
 * 見るときは、残した状態を順に戻し、残した結果をふだんの試合画面に渡す。試合の計算はやり直さないので、
 * あとでゲームの計算を直しても、スコアや判定は録画したときのまま変わらない。
 */
import type { SchoolEntry } from '../core/schools';
import type { LiveMatchState, LiveTeam, PaResultTile, PitchOutcome } from '../match/types';
import type { CpuMessenger } from '../match/cpuMessenger';
import type { TeamMove } from '../match/cpuManager';
import { pickHighlights, playText, whenText } from '../match/highlights';
import { billingLabel, type Fixture } from './fixture';

/** 録画の版。前の録画を読めなくなるように形を変えたら上げる */
export const TAPE_VERSION = 1;

type Cell = null | boolean | number | string | [number] | ['u'] | ['n', string];
/** 1つのものの、変わった所。o は項目（x は消えた項目）、a は並び（長さと、変わった番号）、m は Map、s は Set */
type Patch =
  | { o: Record<string, Cell>; x?: string[] }
  | { a: number; i: Record<string, Cell> }
  | { m: [Cell, Cell][] }
  | { s: Cell[] };
type Line = [root: Cell, patches: [id: number, patch: Patch][]];

const same = (a: Cell | undefined, b: Cell): boolean => a === b || (Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1]);

/**
 * つながったデータを、前に書いた時から変わった所だけ文字にする。
 * 同じものには同じ番号を使い続けるので、読む側でも同じものは同じもののまま書き変わる。
 */
export class PatchWriter {
  private readonly ids = new WeakMap<object, number>();
  private readonly last = new Map<number, Record<string, Cell> | Cell[] | string>();

  /** first は、この書き手が使う最初の番号。続きから書くときは、前の書き手の番号と重ならないようにする */
  constructor(private next = 0) {}

  /** skip は、そのものの、残さない項目 */
  write(root: object, skip: (owner: object, key: string) => boolean = () => false): string {
    const patches: [number, Patch][] = [];
    const seen = new Set<object>();
    const cell = (v: unknown): Cell => {
      if (v === undefined) return ['u'];
      if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
      if (typeof v === 'number') return Number.isFinite(v) && !Object.is(v, -0) ? v : ['n', Object.is(v, -0) ? '-0' : String(v)];
      if (typeof v !== 'object') throw new Error(`録画できない値です: ${typeof v}`);
      let id = this.ids.get(v);
      if (id === undefined) this.ids.set(v, (id = this.next++));
      if (!seen.has(v)) {
        seen.add(v);
        const patch = this.diff(v, id, cell, skip);
        if (patch) patches.push([id, patch]);
      }
      return [id];
    };
    const line: Line = [cell(root), patches];
    return JSON.stringify(line);
  }

  private diff(v: object, id: number, cell: (v: unknown) => Cell, skip: (owner: object, key: string) => boolean): Patch | null {
    const before = this.last.get(id);
    if (Array.isArray(v)) {
      const now = v.map(cell);
      const old = before as Cell[] | undefined;
      const i = Object.fromEntries(now.flatMap((c, k) => (old && k < old.length && same(old[k], c) ? [] : [[k, c]])));
      this.last.set(id, now);
      return old && old.length === now.length && !Object.keys(i).length ? null : { a: now.length, i };
    }
    if (v instanceof Map || v instanceof Set) {
      const patch: Patch = v instanceof Map ? { m: [...v].map(([k, x]) => [cell(k), cell(x)]) } : { s: [...v].map(cell) };
      const text = JSON.stringify(patch);
      if (text === before) return null;
      this.last.set(id, text);
      return patch;
    }
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) throw new Error(`録画できない値です: ${proto.constructor?.name}`);
    const now = Object.fromEntries(Object.entries(v).flatMap(([k, x]) => (skip(v, k) ? [] : [[k, cell(x)]])));
    const old = before as Record<string, Cell> | undefined;
    const o = Object.fromEntries(Object.entries(now).filter(([k, c]) => !old || !(k in old) || !same(old[k], c)));
    const x = old ? Object.keys(old).filter((k) => !(k in now)) : [];
    this.last.set(id, now);
    return old && !Object.keys(o).length && !x.length ? null : { o, ...(x.length ? { x } : {}) };
  }
}

/** PatchWriter が書いた行を、書いた順に読む */
export class PatchReader {
  private readonly made = new Map<number, unknown>();

  read(text: string): unknown {
    const [top, patches] = JSON.parse(text) as Line;
    for (const [id, p] of patches) if (!this.made.has(id)) this.made.set(id, 'a' in p ? [] : 'm' in p ? new Map() : 's' in p ? new Set() : {});
    const value = (c: Cell): unknown => {
      if (!Array.isArray(c)) return c;
      if (c[0] === 'u') return undefined;
      if (c[0] === 'n') return Number(c[1]);
      if (!this.made.has(c[0])) throw new Error('録画のつながりが切れています');
      return this.made.get(c[0]);
    };
    for (const [id, p] of patches) {
      const at = this.made.get(id);
      if ('a' in p) {
        const list = at as unknown[];
        list.length = p.a;
        for (const [k, c] of Object.entries(p.i)) list[Number(k)] = value(c);
      } else if ('m' in p) {
        const map = at as Map<unknown, unknown>;
        map.clear();
        for (const [k, v] of p.m) map.set(value(k), value(v));
      } else if ('s' in p) {
        const set = at as Set<unknown>;
        set.clear();
        for (const c of p.s) set.add(value(c));
      } else {
        const o = at as Record<string, unknown>;
        for (const k of p.x ?? []) delete o[k];
        for (const [k, c] of Object.entries(p.o)) o[k] = value(c);
      }
    }
    return value(top);
  }
}

/** START＝試合の始まり、CHANGE＝選手交代、MESSENGER＝伝令、NOTE＝申告敬遠、BEFORE＝投げる前、PITCH＝その1球の結果 */
export type TapeKind = 'START' | 'CHANGE' | 'MESSENGER' | 'NOTE' | 'BEFORE' | 'PITCH';
export interface TapeExtra {
  moves?: TeamMove[];
  messenger?: { team: LiveTeam; attacking: boolean; card: CpuMessenger | null };
  note?: string;
  outcome?: PitchOutcome;
}
/** 録画した側の学校の、そのときの姿。あとで部員や背番号が変わっても、録画では変わらない */
export interface TapeOwner {
  school: SchoolEntry;
  jersey: Record<string, number>;
  month: number;
}
export interface TapeFrame extends TapeExtra {
  m: LiveMatchState;
  f: Fixture;
  own: TapeOwner;
}

/** 1つの出来事。line が変わった所で、ほかは頭出しに使う */
export interface TapeEntry {
  kind: TapeKind;
  line: string;
  inning: number;
  bottom: boolean;
  /** ここまでに記録係がつけた、プレーの数 */
  plays: number;
}

export interface TapeSide { name: string; line: number[]; runs: number; hits: number; errors: number; mine: boolean }
/** 一覧に出す、録画のあらまし */
export interface TapeHead {
  v: number;
  id: string;
  date: string;
  title: string;
  stadium: string;
  /** 先攻・後攻の順 */
  teams: [TapeSide, TapeSide];
  won: boolean;
  /** 優勝した試合の「初優勝」「3年ぶり2回目」。見るときに今の記録から数え直すと、回数が変わってしまう */
  champion?: string;
  /** 続けて優勝したときの「春夏連覇」など */
  feat?: string;
  pitches: number;
  /** 途中からの録画なら、その始まり */
  from?: string;
  /** 回の頭。[出来事の番号, 回, 裏か] */
  halves: [number, number, boolean][];
  /** 名場面。[出来事の番号, いつ, 何があったか] */
  scenes: [number, string, string][];
}
export interface Tape { head: TapeHead; entries: TapeEntry[] }

/** 見る人が選ぶもの、画面で使わないもの、そのつど計算しなおすものは残さない */
const NOT_KEPT: ReadonlySet<string> = new Set<keyof LiveMatchState>(['speed', 'pauseOnPinch', 'pauseOnChance', 'autoPauseTrigger', 'playLog', 'cpuShift', 'cpuAlert', 'devDefenseOverride']);

/** 番号の間。再開したあとの書き手の番号が、前の書き手と重ならない広さ */
const ID_SPAN = 100_000;

/** 1試合を録る */
export class Recorder {
  readonly entries: TapeEntry[] = [];
  private readonly writer: PatchWriter;

  /** kept は、もう録ってある分の数（中断した試合の続き） */
  constructor(readonly matchId: string, kept = 0) {
    this.writer = new PatchWriter(kept * ID_SPAN);
  }

  add(kind: TapeKind, m: LiveMatchState, f: Fixture, own: TapeOwner, extra: TapeExtra = {}): TapeEntry {
    const frame: TapeFrame = { m, f, own, ...extra };
    const entry: TapeEntry = { kind, line: this.writer.write(frame, (o, k) => o === m && NOT_KEPT.has(k)), inning: m.inning, bottom: m.isBottom, plays: m.book.plays.length };
    this.entries.push(entry);
    return entry;
  }
}

const sideOf = (m: LiveMatchState, t: LiveTeam): TapeSide => {
  const a = t === m.teamA;
  return { name: t.name, line: [...(a ? m.lineScoreA : m.lineScoreB)], runs: a ? m.scoreA : m.scoreB, hits: a ? m.hitsA : m.hitsB, errors: a ? m.errorsA : m.errorsB, mine: t.isPlayerTeam };
};

/** 終わった試合の録画をまとめる。id は、ほかの録画と重ならない名前（新しいゲームでは、試合の番号が前のゲームと同じになることがある） */
export function makeTape(id: string, m: LiveMatchState, f: Fixture, entries: readonly TapeEntry[], date: string, tileLabel: (t: PaResultTile) => string): Tape {
  const halves: TapeHead['halves'] = [];
  entries.forEach((e, i) => {
    const last = halves.at(-1);
    if ((e.kind === 'BEFORE' || e.kind === 'CHANGE') && (last?.[1] !== e.inning || last[2] !== e.bottom)) halves.push([i, e.inning, e.bottom]);
  });
  const first = entries[0];
  const partial = first && first.kind !== 'START';
  const scenes = pickHighlights(m.book.plays).flatMap((p): TapeHead['scenes'] => {
    const no = m.book.plays.indexOf(p);
    if (!first || no < first.plays - (first.kind === 'PITCH' ? 1 : 0)) return [];
    const done = entries.findIndex((e) => e.plays > no);
    if (done < 0) return [];
    return [[entries[done].kind === 'PITCH' && done > 0 ? done - 1 : done, whenText(p), playText(p, tileLabel)]];
  });
  const mine = m.teamA.isPlayerTeam ? m.teamA : m.teamB;
  return {
    head: {
      v: TAPE_VERSION, id, date, title: billingLabel(f.billing), stadium: m.stadium.name,
      teams: [sideOf(m, m.teamA), sideOf(m, m.teamB)], won: m.winnerTeamId === mine.id,
      pitches: entries.filter((e) => e.kind === 'PITCH').length,
      ...(partial ? { from: `${first.inning}回${first.bottom ? '裏' : '表'}` } : {}), halves, scenes,
    },
    entries: [...entries],
  };
}

/** 録画を、出来事の順に読む */
export class TapePlayer {
  private reader = new PatchReader();
  private at = 0;
  private last: TapeFrame | null = null;

  constructor(readonly tape: Tape) {}

  /** 次の出来事。終わりまで見ていれば null */
  get upcoming(): TapeKind | null {
    return this.tape.entries[this.at]?.kind ?? null;
  }
  /** 次に読む出来事の番号 */
  get index(): number {
    return this.at;
  }

  next(): TapeFrame {
    const frame = this.reader.read(this.tape.entries[this.at].line) as TapeFrame;
    this.at++;
    const { m } = frame;
    m.speed ??= 1;
    m.pauseOnPinch = m.pauseOnChance = false;
    m.autoPauseTrigger = null;
    m.playLog = [];
    this.last = frame;
    return frame;
  }

  /** その出来事の直前まで進める（戻るときは始めから読み直す）。投げる前の出来事なら、それも読んで返す */
  seek(to: number): TapeFrame {
    const goal = Math.max(0, Math.min(to, this.tape.entries.length - 1));
    if (goal < this.at) {
      this.reader = new PatchReader();
      this.at = 0;
      this.last = null;
    }
    while (this.at < goal) this.next();
    // 交代・伝令・敬遠は、これから見せる
    return this.last && this.upcoming !== 'BEFORE' ? this.last : this.next();
  }
}
