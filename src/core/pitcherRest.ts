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

/**
 * 疲れによる球の力の落ち方。left は残りの体力（0〜1）。4分の1を切るまでは落ちず、そこから使い切るまでに 12 落ちる。
 * 自校の試合（match/engine.ts）も、他校どうしの試合（matchSim.ts）も、これを使う
 */
export const tiredDrop = (left: number): number => Math.max(0, 0.25 - left) * 48;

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

/** 残りの体力がこの割合を切ったら、代えることを考える */
const SPENT = 0.22;
const TOO_MANY_PITCHES = 125;
/** 同じ回にこれだけ取られたら代える */
const BIG_INNING = 4;
/** 1人の投手がこれだけ取られたら代える */
const TOO_MANY_RUNS = 6;
/** 接戦の終盤に、今の投手よりこれだけ力の残っている控えがいれば出す（休ませていたエースを、勝負どころで使う） */
const CLOSER = { inning: 7, behind: -2, ahead: 3, gain: 6 } as const;

export interface MoundNow {
  player: Player;
  /** この試合で投げた球数 */
  pitches: number;
  /** 残りの体力（0〜1） */
  left: number;
  runs: number;
  runsThisInning: number;
  /** 先発のまま投げているか */
  starter: boolean;
  /** 球数制限に届いた。必ず代える */
  capped?: boolean;
}

/**
 * 相手校の監督が、投手を代えるか。代えるなら、次に投げる投手を返す。
 * 自校の試合の相手も、他校どうしの試合も、同じ考え方で決める。
 */
export function chooseReliever(now: MoundNow, free: () => readonly Player[], tired: TiredMap, game: { inning: number; lead: number; restAhead?: boolean }): Player | null {
  const spent = now.left < SPENT || now.pitches >= TOO_MANY_PITCHES;
  const hit = now.runs >= TOO_MANY_RUNS || (now.runs >= BIG_INNING && now.runsThisInning >= BIG_INNING);
  // 大会の途中で大差がついたら、次の試合のために先発を下げる
  const rest = Boolean(game.restAhead) && now.starter && canRestStarter(game.inning, game.lead, now.pitches);
  const close = game.inning >= CLOSER.inning && game.lead >= CLOSER.behind && game.lead <= CLOSER.ahead;
  if (!spent && !hit && !rest && !close && !now.capped) return null;
  const next = free().reduce<Player | null>((a, b) => (a && freshness(a, tired) >= freshness(b, tired) ? a : b), null);
  if (!next || now.capped) return next;
  const gain = freshness(next, tired) - overall(now.player);
  if (rest || (close && gain + tiredDrop(now.left) >= CLOSER.gain)) return next;
  // 疲れた投手より、はっきり落ちる控えしかいなければ続投させる
  return (spent && gain >= -25) || (hit && gain >= -18) ? next : null;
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
