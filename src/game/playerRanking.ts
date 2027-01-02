import { topSpeed } from '../core/abilities';
import { overall } from '../core/lineup';
import { createOpponentRoster, seasonOf, type Season } from '../core/opponents';
import type { SchoolPowers } from '../core/schoolPower';
import { allSchools, findSchool, schoolsOf, type SchoolEntry } from '../core/schools';
import type { Abilities, Player } from '../core/types';
import { isTrial, type GameState } from './state';
import { keepStrengths, seasonStrength } from './strength';

/**
 * 全国の投手と打者の順位。相手校は、対戦するときと同じ名簿の能力で比べる。
 * 相手校の部員は毎月1日に伸びるので、順位も月ごとに1度だけ作り直す。
 * 全国だと約11万人になるので、少しずつ計算し、上位の選手・値の分布・学校の戦力にまとめて端末に残す（全国表）。
 * 自校の部員は毎日変わるので、見るたびに今の能力で差し込む。
 */
export type RankRole = 'P' | 'F';
/** 球速は投球フォームの型でも変わり、型は顔の番号から決まるので、顔の番号も要る */
type Rated = Pick<Player, 'position' | 'abilities' | 'traits' | 'faceSeed' | 'forms'>;

export interface RankKey {
  id: string;
  /** 見出し（短い名前） */
  label: string;
  /** 何の順位か */
  note: string;
  of: (p: Rated) => number;
}
const ability = (id: keyof Abilities, label: string, note: string): RankKey => ({ id, label, note, of: (p) => p.abilities[id] });
const total = (note: string): RankKey => ({ id: 'total', label: '総合', note, of: (p) => overall(p as Player) });

export const RANK_KEYS: Record<RankRole, readonly RankKey[]> = {
  P: [
    total('球速・制球・変化球・持久力を合わせた力'),
    { id: 'velocity', label: '球速', note: '最高球速（km/h）', of: (p) => topSpeed(p) },
    ability('control', '制球', '狙った所へ投げる力'), ability('breaking', '変化球', '変化球の曲がりの鋭さ'), ability('stamina', '持久力', '長い回を投げる体力'),
  ],
  F: [
    total('打撃・走力・守備を合わせた力'),
    ability('contact', 'ミート', 'バットに当てるうまさ'), ability('power', '長打力', '打球を遠くへ飛ばす力'), ability('eye', '選球眼', '球を見きわめる力'),
    ability('speed', '走力', '足の速さ'), ability('fielding', '捕球力', '打球を捕るうまさ'), ability('arm', '肩力', '投げる肩の強さ'),
    ability('lead', 'リード', '捕手の配球のうまさ（捕手のほかは30まで）'),
  ],
};
const WIDTH = Math.max(...Object.values(RANK_KEYS).map((k) => k.length));

/** 1校分。values は、部員の番号×WIDTH の所に、その役の順位の値が並ぶ */
interface SchoolMen {
  school: SchoolEntry;
  pitcher: boolean[];
  values: Float32Array;
}
function measure(school: SchoolEntry, men: readonly Rated[]): SchoolMen {
  const values = new Float32Array(men.length * WIDTH);
  const pitcher = men.map((p, i) => {
    const mine = p.position === 'P';
    RANK_KEYS[mine ? 'P' : 'F'].forEach((k, n) => { values[i * WIDTH + n] = k.of(p); });
    return mine;
  });
  return { school, pitcher, values };
}

type World = Pick<GameState, 'worldSeed' | 'date' | 'school' | 'roster'> & Partial<Pick<GameState, 'intakeSince' | 'luckSince'>>;
/** 対戦するときと同じ、相手校の名簿 */
const rosterIn = (w: World, x: SchoolEntry, { schoolYear, term, months }: Season): Player[] => createOpponentRoster(w.worldSeed, x, schoolYear, term, undefined, months);

// ---------------------------------------------------------------------------
// 全国表（自校のほかの全国の部員を、1つの月についてまとめたもの）
// ---------------------------------------------------------------------------
/** 残しておく上位の人数 */
export const TOP_KEPT = 100;
/** 1つの値の順位。総合は0.01きざみ、ほかは画面に出す整数で比べる */
interface Board {
  /** 値 → その値の人数 */
  spread: Uint32Array;
  /** 上位の選手（学校ID・名簿の番号・値・総合）。計算の途中では、少し多く持っている */
  top: { id: string; i: number; v: number; t: number }[];
  /** これより小さい値は、もう上位に入らない */
  edge: number;
}
interface National {
  key: string;
  boards: Record<RankRole, Board[]>;
  powers: Map<string, SchoolPowers>;
  /** 計算の終わった学校の数 */
  at: number;
  done: boolean;
}
const ROLES: readonly RankRole[] = ['P', 'F'];
const UNITS = ['batting', 'defense', 'pitching', 'running'] as const;
/** 順位を比べるときの整数の値。総合（0番目）だけは細かく比べる */
const markOf = (v: number, key: number): number => Math.round(Math.fround(v) * (key ? 1 : 100));
/** 総合は、端末に残すときと同じ細かさで比べる（読み直しても並びが変わらない） */
const byMark = (a: { v: number; t: number }, b: { v: number; t: number }): number => b.v - a.v || Math.round(b.t * 1000) - Math.round(a.t * 1000);
const newBoard = (key: number): Board => ({ spread: new Uint32Array(key ? 256 : 12_000), top: [], edge: -1 });

function trim(b: Board): void {
  b.top.sort(byMark);
  if (b.top.length <= TOP_KEPT) return;
  b.top.length = TOP_KEPT;
  b.edge = b.top[TOP_KEPT - 1].v;
}
function count(n: National, men: SchoolMen): void {
  men.pitcher.forEach((pitcher, i) => {
    n.boards[pitcher ? 'P' : 'F'].forEach((b, k) => {
      const v = markOf(men.values[i * WIDTH + k], k);
      b.spread[v]++;
      if (v < b.edge) return;
      b.top.push({ id: men.school.id, i, v, t: men.values[i * WIDTH] });
      if (b.top.length >= TOP_KEPT * 4) trim(b);
    });
  });
}

/** 学校データの戦力などが変わったら、残した表を使わないための印 */
let dataMark = '';
function markOfData(): string {
  if (dataMark) return dataMark;
  let h = 0x811c9dc5;
  for (const s of allSchools()) {
    const text = `${s.id}${UNITS.map((u) => s.powers[u]).join()}${s.steadiness}${s.baseRating}${s.stability}`;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  }
  return (dataMark = (h >>> 0).toString(36));
}

/** 選手の作り方を変えたら番号を上げて、前の版の表を使わない */
const STORE_KEY = 'kokosim5.ranking.v7';
const OLD_KEYS = ['kokosim5.ranking.v1', 'kokosim5.ranking.v2', 'kokosim5.ranking.v3', 'kokosim5.ranking.v4', 'kokosim5.ranking.v5', 'kokosim5.ranking.v6'];
interface Stored {
  key: string;
  /** 学校ごとの4つの戦力（36進の1文字ずつ）。並びは allSchools と同じで、自校の所は空ける */
  powers: string;
  /** 役 → 基準ごとの [最初の値, 人数…] と、上位の選手 */
  boards: Record<RankRole, { spread: number[]; top: [school: number, i: number, v: number, t: number][] }[]>;
}
function save(n: National): void {
  if (isTrial()) return;
  const all = allSchools();
  const index = new Map(all.map((s, i) => [s.id, i]));
  const pack = (b: Board): Stored['boards']['P'][number] => {
    const from = b.spread.findIndex((x) => x > 0);
    let to = b.spread.length;
    while (to > from && !b.spread[to - 1]) to--;
    return { spread: [from, ...b.spread.subarray(from, to)], top: b.top.map((x) => [index.get(x.id)!, x.i, x.v, Math.round(x.t * 1000) / 1000]) };
  };
  const data: Stored = {
    key: n.key,
    powers: all.map((s) => { const p = n.powers.get(s.id); return p ? UNITS.map((u) => p[u].toString(36)).join('') : '    '; }).join(''),
    boards: { P: n.boards.P.map(pack), F: n.boards.F.map(pack) },
  };
  try {
    for (const k of OLD_KEYS) localStorage.removeItem(k);
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
  } catch {
    /* 残せなくても、次に開いたときに計算し直すだけ */
  }
}

/** 端末に残した表を読む。別のゲームや別の月のもの、今の計算と合わないものは使わない */
function load(w: World, key: string): National | null {
  if (isTrial()) return null;
  try {
    const data = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as Stored | null;
    if (data?.key !== key) return null;
    const all = allSchools();
    const boards = Object.fromEntries(ROLES.map((role) => [role, RANK_KEYS[role].map((_, k): Board => {
      const { spread: [from, ...list], top } = data.boards[role][k];
      const b = newBoard(k);
      b.spread.set(list, from);
      b.top = top.map(([at, i, v, t]) => ({ id: all[at].id, i, v, t }));
      return b;
    })])) as National['boards'];
    // 選手の作り方を変えた版では、同じ選手でも能力が違う。それぞれの1位を計算し直して、合うかを確かめる
    const season = seasonOf(w.date);
    for (const role of ROLES) for (const [k, b] of boards[role].entries()) {
      const { id, i, v } = b.top[0];
      const men = rosterIn(w, findSchool(id)!, season);
      if ((men[i].position === 'P') !== (role === 'P') || markOf(RANK_KEYS[role][k].of(men[i]), k) !== v) return null;
    }
    const powers = new Map<string, SchoolPowers>();
    all.forEach((s, i) => {
      const text = data.powers.slice(i * 4, i * 4 + 4);
      if (text.trim()) powers.set(s.id, Object.fromEntries(UNITS.map((u, k) => [u, parseInt(text[k], 36)])) as unknown as SchoolPowers);
    });
    return { key, boards, powers, at: all.length, done: true };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 計算の進め方
// ---------------------------------------------------------------------------
/** 今の月の分だけ覚える */
let national: National | null = null;
const known = new Map<string, SchoolMen>();
const rosters = new Map<string, Player[]>();
function open(w: World): National {
  const { schoolYear, months } = seasonOf(w.date);
  const key = `${markOfData()}/${w.worldSeed}/${w.school.id}/${schoolYear}/${months}${w.intakeSince || w.luckSince ? `/${w.intakeSince ?? 0}-${w.luckSince ?? 0}` : ''}`;
  if (national?.key === key) return national;
  known.clear();
  rosters.clear();
  return (national = load(w, key) ?? {
    key, powers: new Map(), at: 0, done: false,
    boards: { P: RANK_KEYS.P.map((_, k) => newBoard(k)), F: RANK_KEYS.F.map((_, k) => newBoard(k)) },
  });
}

const menOf = (w: World, x: SchoolEntry): SchoolMen => {
  const season = seasonOf(w.date);
  const men = rosterIn(w, x, season);
  seasonStrength(w.worldSeed, x, season, men);
  return measure(x, men);
};
/** ある県の、自校のほかの学校 */
const rivals = (w: World, pref: string): readonly SchoolEntry[] => schoolsOf(pref).filter((x) => x.id !== w.school.id);

/** まだ計算していない学校を、ms ミリ秒の間だけ計算する。終わった割合（0〜1）を返す。pref が null なら全国で、高校の強さも同じ部員から求めて覚えておく */
export function prepareRanking(w: World, pref: string | null, ms: number): number {
  const n = open(w);
  const end = performance.now() + ms;
  if (pref) {
    const all = rivals(w, pref);
    for (let i = 0; i < all.length; i++) {
      if (known.has(all[i].id)) continue;
      if (performance.now() >= end) return i / all.length;
      known.set(all[i].id, menOf(w, all[i]));
    }
    return 1;
  }
  const season = seasonOf(w.date);
  if (!n.done) {
    const all = allSchools();
    for (; n.at < all.length; n.at++) {
      const x = all[n.at];
      if (x.id === w.school.id) continue;
      if (performance.now() >= end) return n.at / all.length;
      count(n, menOf(w, x));
      n.powers.set(x.id, seasonStrength(w.worldSeed, x, season).powers);
    }
    for (const role of ROLES) n.boards[role].forEach(trim);
    n.done = true;
    save(n);
  }
  keepStrengths(w.worldSeed, season, n.powers);
  return 1;
}

export interface RankedMan {
  /** 値が同じ選手は、同じ順位 */
  place: number;
  school: SchoolEntry;
  player: Player;
  /** RANK_KEYS と同じ並びの値 */
  values: number[];
  mine: boolean;
}
export interface PlayerRanking {
  count: number;
  top: RankedMan[];
  /** 自校でいちばん上の選手。順位に入っていなければ、いない */
  best: RankedMan | null;
}

/** 順位の上から max 人（全国は TOP_KEPT 人まで）。先に prepareRanking を終わらせておく */
export function playerRanking(w: World, role: RankRole, keyId: string, pref: string | null, max: number): PlayerRanking {
  const n = open(w);
  const keys = RANK_KEYS[role];
  const at = Math.max(0, keys.findIndex((k) => k.id === keyId));
  let board = n.boards[role][at];
  if (pref) {
    board = newBoard(at);
    for (const x of rivals(w, pref)) add(board, known.get(x.id));
  }
  // 自校は、育てている部員の今の能力で比べる
  const mine = newBoard(at);
  if (!pref || pref === w.school.prefecture) add(mine, measure(w.school, w.roster));
  mine.top.sort(byMark);
  function add(b: Board, men: SchoolMen | undefined): void {
    men?.pitcher.forEach((pitcher, i) => {
      if (pitcher !== (role === 'P')) return;
      const v = markOf(men.values[i * WIDTH + at], at);
      b.spread[v]++;
      b.top.push({ id: men.school.id, i, v, t: men.values[i * WIDTH] });
    });
  }
  // 値 → それより上の人数
  const above = new Uint32Array(board.spread.length);
  let count = 0;
  for (let v = above.length - 1; v >= 0; v--) {
    above[v] = count;
    count += board.spread[v] + mine.spread[v];
  }

  const season = seasonOf(w.date);
  const rosterOf = (school: SchoolEntry): Player[] => {
    let r = rosters.get(school.id);
    if (!r) rosters.set(school.id, (r = rosterIn(w, school, season)));
    return r;
  };
  const man = (e: Board['top'][number]): RankedMan => {
    const own = e.id === w.school.id;
    const school = own ? w.school : findSchool(e.id)!;
    const player = (own ? w.roster : rosterOf(school))[e.i];
    return { place: above[e.v] + 1, school, mine: own, player, values: keys.map((k) => k.of(player)) };
  };
  const list = [...board.top, ...mine.top].sort(byMark).slice(0, max);
  return { count, top: list.map(man), best: mine.top.length ? man(mine.top[0]) : null };
}
