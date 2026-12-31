/**
 * 先攻・後攻を決める、試合前の主将どうしのじゃんけん。
 *
 * 勝ったほうが先攻・後攻を選ぶ。相手の手は、試合の運の種と何回目の勝負かで決まっていて、こちらの手を見てからは変わらない。
 * 出した手はその場で保存するので、試合前に戻ったり開き直したりしても、出し直せない。
 */
import { dateKey } from '../core/calendar';
import { Rng } from '../core/rng';
import type { GameState } from './state';

export const HANDS = ['ROCK', 'SCISSORS', 'PAPER'] as const;
export type Hand = (typeof HANDS)[number];

export interface Toss {
  /** じゃんけんをした日。日が変わったら捨てる */
  day: string;
  /** 出した手（自校、相手）。あいこなら続く */
  hands: [mine: Hand, foe: Hand][];
  /** 自校が先攻か。決まるまでは無い */
  first?: boolean;
}

/** じゃんけんに勝った相手校が、後攻を選ぶ割合（仮の値。勝ったほうは後攻を選ぶことが多い） */
const FOE_TAKES_LAST = 0.7;

type World = Pick<GameState, 'toss' | 'date'>;

/** 1＝勝ち、0＝あいこ、-1＝負け */
export function judge(mine: Hand, foe: Hand): 1 | 0 | -1 {
  const d = (HANDS.indexOf(foe) - HANDS.indexOf(mine) + 3) % 3;
  return d === 1 ? 1 : d === 0 ? 0 : -1;
}

/** 相手の n 回目（0から）の手 */
export const foeHand = (luck: string, n: number): Hand => HANDS[new Rng(`toss/${luck}/${n}`).int(0, 2)];

export const tossOf = (s: World, luck: string): Toss | undefined => (s.toss?.[luck]?.day === dateKey(s.date) ? s.toss[luck] : undefined);

/** 最後の勝負の結果。まだなら null */
export function tossResult(t: Toss | undefined): 1 | 0 | -1 | null {
  const last = t?.hands.at(-1);
  return last ? judge(...last) : null;
}

/** 手を出す。もう勝負がついていれば何もしない。負ければ、相手が先攻・後攻を選ぶ */
export function throwHand(s: World, luck: string, mine: Hand): Toss {
  const was = tossOf(s, luck);
  if (was && tossResult(was) !== 0) return was;
  const hands = was?.hands ?? [];
  const next: Toss = { day: dateKey(s.date), hands: [...hands, [mine, foeHand(luck, hands.length)]] };
  if (tossResult(next) === -1) next.first = new Rng(`toss-turn/${luck}`).chance(FOE_TAKES_LAST);
  keep(s, luck, next);
  return next;
}

/** 勝った自校が、先攻・後攻を選ぶ。選べるのは1度だけ */
export function chooseTurn(s: World, luck: string, first: boolean): void {
  const t = tossOf(s, luck);
  if (t && tossResult(t) === 1 && t.first === undefined) keep(s, luck, { ...t, first });
}

/** 前の日までのじゃんけんは捨てる */
function keep(s: World, luck: string, t: Toss): void {
  s.toss = { ...Object.fromEntries(Object.entries(s.toss ?? {}).filter(([, x]) => x.day === t.day)), [luck]: t };
}
