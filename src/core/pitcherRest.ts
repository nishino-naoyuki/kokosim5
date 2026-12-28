import { overall, type LineupSlot } from './lineup';
import type { Player } from './types';

/**
 * 投手の肩の疲れ。試合で投げた球数の分だけ残り、休んだ日数で少しずつ戻る。
 * 自校も相手校も、試合の記録（日付と球数）から同じ式で求めるので、疲れの値そのものは保存しない。
 */

/** 登板した日（1970年からの日数）と球数 */
export interface Outing {
  day: number;
  pitches: number;
}

export const DAY_MS = 86_400_000;

/** 万全のときに投げられる球数の目安。これを超えると、球の力が急に落ちる */
export const pitchLimit = (p: Pick<Player, 'abilities'>): number => 70 + p.abilities.stamina * 0.8;

/** 目安いっぱいまで投げた試合の直後に残る疲れ */
const FULL_GAME = 0.85;
const MAX_TIRED = 0.9;
/** 1日の休みで戻る割合。スタミナがあるほど早い */
export const dailyRecovery = (p: Pick<Player, 'abilities'>): number => 0.14 + p.abilities.stamina * 0.0008;

/** その日の試合前の疲れ（0＝万全、0.9＝ほとんど投げられない）。care は、設備による回復の倍率 */
export function tiredness(p: Pick<Player, 'abilities'>, outings: readonly Outing[], day: number, care = 1): number {
  let tired = 0;
  let last = -Infinity;
  for (const o of [...outings].sort((a, b) => a.day - b.day)) {
    if (o.day > day) break;
    tired = Math.max(0, tired - (o.day - last) * dailyRecovery(p) * care);
    tired = Math.min(MAX_TIRED, tired + (FULL_GAME * o.pitches) / pitchLimit(p));
    last = o.day;
  }
  return tired ? Math.max(0, tired - (day - last) * dailyRecovery(p) * care) : 0;
}

/** 選手ID → 疲れ。疲れていない投手は入らない */
export type TiredMap = Readonly<Record<string, number>>;

export function tiredOf(pitchers: readonly Player[], outingsOf: (id: string) => readonly Outing[] | undefined, day: number, care = 1): TiredMap {
  const out: Record<string, number> = {};
  for (const p of pitchers) {
    const list = outingsOf(p.id);
    const t = list?.length ? tiredness(p, list, day, care) : 0;
    if (t > 0) out[p.id] = t;
  }
  return out;
}

/** 疲れを差し引いた、今日の投手の力 */
export const freshness = (p: Player, tired: TiredMap, weight = 45): number => overall(p) - (tired[p.id] ?? 0) * weight;

export interface StarterPlan {
  /** チーム力の差（プラスなら自分が上） */
  edge: number;
  /** 決勝など、あとの試合に備えなくてよい */
  last: boolean;
}

/** これだけ力の差があれば、エースを休ませることを考える */
const EASY_EDGE = 6;

/** 相手校の監督が、今日の先発を選ぶ。疲れた投手は避け、力の差がある相手にはエースを温存する */
export function chooseStarter(pitchers: readonly Player[], tired: TiredMap, { edge, last }: StarterPlan): Player | undefined {
  const ace = pitchers.reduce<Player | undefined>((a, b) => (a && overall(a) >= overall(b) ? a : b), undefined);
  const save = last || edge < EASY_EDGE ? 0 : Math.min(12, edge);
  const score = (p: Player) => freshness(p, tired, last ? 28 : 45) - (p === ace ? save : 0);
  return pitchers.reduce<Player | undefined>((a, b) => (a && score(a) >= score(b) ? a : b), undefined);
}

/** スタメンの投手だけを入れ替える */
export const withStarter = (starters: readonly LineupSlot[], pitcherId: string): LineupSlot[] =>
  starters.map((l) => (l.pos === 'P' ? { ...l, playerId: pitcherId } : { ...l }));

/** 先発に回せる投手（ほかの守備位置で出る選手は除く。指名打者は、投手を兼ねられる） */
export const starterPool = (roster: readonly Player[], starters: readonly LineupSlot[]): Player[] =>
  roster.filter((p) => p.position === 'P' && !p.injury && !starters.some((l) => l.playerId === p.id && l.pos !== 'P' && l.pos !== 'DH'));

/** スタメンの力の平均。先発を選ぶときの、力の差に使う */
export const lineupLevel = (roster: readonly Player[], starters: readonly LineupSlot[]): number =>
  starters.reduce((n, l) => n + overall(roster.find((p) => p.id === l.playerId)!), 0) / starters.length;

/** これだけリードしたら、次の試合に備えて先発を下げる（回・点差・球数） */
export const canRestStarter = (inning: number, lead: number, pitches: number): boolean => inning >= 6 && lead >= 6 && pitches >= 45;
