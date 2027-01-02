import { overall } from '../core/lineup';
import { generateUniqueName } from '../core/names';
import { createOpponentRoster } from '../core/opponents';
import { Rng } from '../core/rng';
import { allSchools, PREFECTURES } from '../core/schools';
import type { Player, PlayerName, Position } from '../core/types';
import { COMPANIES, PRO_CLUBS, UNIVERSITIES } from '../data/proClubs';
import { totalsOf } from './history';
import type { GameState } from './state';

/**
 * プロ野球ドラフト会議（10月24日）。
 * 全国の3年生（ゲームの中にいる他校の選手と、志望届を出した自校の選手）と、大学・社会人の候補を並べ、
 * 12球団が1人ずつ指名していく。1位は入札で、重なればくじ引き、外れた球団は指名し直す。
 * 結果はここで決まり、映像は、それをそのまま見せる。
 */
export interface Prospect {
  name: PlayerName;
  position: Position;
  /** 学校・大学・会社の名前（高校は「高校」を付けない） */
  from: string;
  kind: 'HIGH' | 'UNIV' | 'CORP';
  /** 自校の選手なら、部員の番号 */
  own?: string;
}
export interface DraftPick {
  club: number;
  /** 何巡目か。育成は、育成の中での順 */
  round: number;
  /** 育成選手としての指名 */
  farm?: boolean;
  who: Prospect;
}
/** 1位の入札。clubs が2つ以上なら、くじ引き。turn は何回目の入札か（1から） */
export interface DraftBid { turn: number; who: Prospect; clubs: number[]; winner: number }
export interface DraftResult {
  year: number;
  /** プロ志望届を出した自校の3年生（部員の番号） */
  entered: string[];
  bids: DraftBid[];
  /** 自校の選手の指名（早い順） */
  own: DraftPick[];
  /** 指名された人数 */
  main: number;
  farm: number;
  /** 育成を除く指名のうち、高校生の人数 */
  high: number;
}

type World = Pick<GameState, 'worldSeed' | 'date' | 'school' | 'lastGraduates' | 'history'>;

/** 志望届を出す、総合力の目安。自校の3年生だけに使う（他校の選手は、力のある順に候補になる） */
export const ENTRY_LEVEL = 78;
/** 他校の候補を探す、戦力の上からの学校の数。上位50人の選手は、ほぼこの中にいる */
const SCOUTED_SCHOOLS = 300;
/** 球団ごとの好みの違い */
const TASTE = 2.4;
const OTHERS = 90;
/** 1位の入札で、ここまでの順位の選手を基準に、それより上の差を BID_SHY の割合だけ縮める */
const BID_LINE = 5;
const BID_SHY = 0.6;

/** スカウトから見た価値。投手と捕手は、同じ力なら高く買われる */
export const scoutValue = (p: Pick<Player, 'position' | 'abilities' | 'monster'>): number =>
  overall(p as Player) + (p.position === 'P' ? 2.5 : p.position === 'C' ? 1 : 0) + (p.monster ? 6 : 0);

/** 志望届を出す3年生。力のある順 */
export const draftEntrants = (s: Pick<World, 'lastGraduates'>): Player[] =>
  s.lastGraduates.filter((p) => overall(p) >= ENTRY_LEVEL || p.monster).sort((a, b) => scoutValue(b) - scoutValue(a));

interface Listed { who: Prospect; value: number; taste: number[] }

function prospectsOf(s: World, entrants: readonly Player[]): Listed[] {
  const { year } = s.date;
  const list: { who: Prospect; value: number }[] = [];
  const schools = allSchools().filter((x) => x.id !== s.school.id).sort((a, b) => b.total - a.total || a.id.localeCompare(b.id)).slice(0, SCOUTED_SCHOOLS);
  for (const school of schools) for (const p of createOpponentRoster(s.worldSeed, school, year)) {
    if (p.grade === 3 && (overall(p) >= ENTRY_LEVEL || p.monster)) list.push({ value: scoutValue(p), who: { name: p.name, position: p.position, from: school.name, kind: 'HIGH' } });
  }
  for (const p of entrants) {
    // 甲子園に出た選手は、スカウトの目に留まりやすい
    const seen = totalsOf(s.history ?? [], p.id, ['KOSHIEN', 'SENBATSU']).games > 0;
    list.push({ value: scoutValue(p) + (seen ? 1.5 : 0), who: { name: p.name, position: p.position, from: s.school.name, kind: 'HIGH', own: p.id } });
  }
  const rng = new Rng(`${s.worldSeed}/draft/${year}/others`);
  const taken = new Set(list.map((x) => `${x.who.name.family}${x.who.name.given}`));
  for (let i = 0; i < OTHERS; i++) {
    const kind = rng.chance(0.66) ? 'UNIV' as const : 'CORP' as const;
    const name = generateUniqueName(rng.pick(PREFECTURES).name, taken, rng);
    taken.add(`${name.family}${name.given}`);
    const position = rng.chance(0.5) ? 'P' as const : rng.pick(['C', '1B', '2B', '3B', 'SS', 'SS', 'LF', 'CF', 'RF'] as const);
    list.push({ value: 78 + Math.min(15, Math.abs(rng.normal(0, 6.6))), who: { name, position, from: rng.pick(kind === 'UNIV' ? UNIVERSITIES : COMPANIES), kind } });
  }
  const taste = new Rng(`${s.worldSeed}/draft/${year}/taste`);
  return list.map((x) => ({ ...x, taste: PRO_CLUBS.map(() => x.value + taste.normal(0, TASTE)) }));
}

/** 会議を最後まで行う。同じゲームの同じ年なら、必ず同じ結果になる */
export function runDraft(s: World): DraftResult {
  const { year } = s.date;
  const entrants = draftEntrants(s);
  const rng = new Rng(`${s.worldSeed}/draft/${year}/room`);
  const left = new Set(prospectsOf(s, entrants));
  const bestFor = (club: number): Listed => [...left].reduce((a, b) => (b.taste[club] > a.taste[club] ? b : a));
  // 1位の入札では、飛び抜けた選手ほど、くじに外れるのを避ける球団が出る。力の差を、そのぶん縮めて比べる
  const line = [...left].map((x) => x.value).sort((a, b) => b - a)[BID_LINE];
  const bidFor = (club: number): Listed => {
    const want = (x: Listed) => x.taste[club] - Math.max(0, x.value - line) * BID_SHY;
    return [...left].reduce((a, b) => (want(b) > want(a) ? b : a));
  };
  const picks: DraftPick[] = [];
  const bids: DraftBid[] = [];

  // 1巡目：いっせいに入札し、重なったらくじ。外れた球団だけで、くり返す
  let waiting = PRO_CLUBS.map((_, i) => i);
  for (let turn = 1; waiting.length; turn++) {
    const wants = new Map<Listed, number[]>();
    for (const club of waiting) {
      const x = bidFor(club);
      wants.set(x, [...(wants.get(x) ?? []), club]);
    }
    for (const [x, clubs] of wants) {
      const winner = rng.pick(clubs);
      bids.push({ turn, who: x.who, clubs, winner });
      picks.push({ club: winner, round: 1, who: x.who });
      left.delete(x);
      waiting = waiting.filter((c) => c !== winner);
    }
  }
  // 2巡目からは順番に。偶数の巡は下位の球団から、奇数の巡は上位の球団から
  const order = rng.shuffle(PRO_CLUBS.map((_, i) => i));
  const stop = order.map(() => rng.int(5, 7));
  const farms = order.map(() => rng.int(0, 5));
  const go = (round: number, clubs: readonly number[], farm: boolean) => {
    for (const club of clubs) {
      if (!left.size) return;
      const x = bestFor(club);
      left.delete(x);
      picks.push({ club, round, who: x.who, ...(farm ? { farm } : {}) });
    }
  };
  const turnOf = (round: number) => (round % 2 ? [...order].reverse() : order);
  for (let round = 2; round <= 7; round++) go(round, turnOf(round).filter((c) => stop[c] >= round), false);
  for (let round = 1; round <= 5; round++) go(round, turnOf(round + 1).filter((c) => farms[c] >= round), true);
  const farm = picks.filter((p) => p.farm).length;
  return { year, entered: entrants.map((p) => p.id), bids, own: picks.filter((p) => p.who.own), main: picks.length - farm, farm, high: picks.filter((p) => !p.farm && p.who.kind === 'HIGH').length };
}

/** 「1位」「3位」「育成2位」 */
export const roundText = (p: Pick<DraftPick, 'round' | 'farm'>): string => `${p.farm ? '育成' : ''}${p.round}位`;

/** いまの3年生（3月からは、卒業した学年）のドラフト会議の結果。まだ行っていなければ null */
export function draftOf(s: Pick<GameState, 'date' | 'proDraft'>): DraftResult | null {
  const { year, month } = s.date;
  const held = month >= 9 ? year : year - 1;
  return s.proDraft?.year === held ? s.proDraft : null;
}
export const draftedPick = (s: Pick<GameState, 'date' | 'proDraft'>, id: string): DraftPick | null => draftOf(s)?.own.find((p) => p.who.own === id) ?? null;
