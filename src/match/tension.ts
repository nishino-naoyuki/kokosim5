/** 緊迫の場面かどうかと、投球の前に何を映すか（TV中継だけ） */
import { stageOf } from '../core/matchRules';
import type { LiveMatchState } from './types';

export type TensionCut =
  /** 投手・打者・いちばん先の走者の顔 */
  | 'PITCHER' | 'BATTER' | 'RUNNER'
  /** マウンドに立つ投手の背中 */
  | 'PITCHER_BACK'
  /** 攻める側・守る側のスタンドで祈る生徒 */
  | 'PRAY_ATTACK' | 'PRAY_DEFENSE'
  /** 画面を左右に割って投手と打者・バックネット裏から見たグラウンド・待ち構える内野手の背中ごしの画 */
  | 'DUEL' | 'WIDE' | 'FIELDERS'
  /** ベンチで見守る監督と控え */
  | 'BENCH_ATTACK' | 'BENCH_DEFENSE'
  /** 声をからす応援団 */
  | 'CHANT_ATTACK' | 'CHANT_DEFENSE';

/** スタンドのある球場の、全国大会だけに出すカット */
const STAND_CUTS: ReadonlySet<TensionCut> = new Set(['PRAY_ATTACK', 'PRAY_DEFENSE', 'CHANT_ATTACK', 'CHANT_DEFENSE']);

export type TensionView = Pick<LiveMatchState, 'inning' | 'rules' | 'isBottom' | 'outs' | 'balls' | 'strikes' | 'scoreA' | 'scoreB' | 'bases'>;

/** 1本で試合が動く場面か。終盤に、還れば同点以上になる走者が得点圏にいるか、最後のアウトを取り合っているとき */
export function isTense(m: TensionView): boolean {
  const [attack, defense] = m.isBottom ? [m.scoreB, m.scoreA] : [m.scoreA, m.scoreB];
  const { b1, b2, b3 } = m.bases;
  const runners = [b1, b2, b3].filter(Boolean).length;
  const behind = defense - attack;
  // 満塁・二死・フルカウントは、何回でも
  if (runners === 3 && m.outs === 2 && m.balls === 3 && m.strikes === 2 && Math.abs(behind) <= 4) return true;
  if (stageOf(m) < 7 || behind < -1 || behind > runners + 1) return false;
  return Boolean(b2 || b3) || (stageOf(m) >= 9 && m.outs === 2 && behind >= 0);
}

/** 1つの打席の中で、これまでに見せた段階を渡すと、次に見せるカットを返す。見せるものがなければ null。祈る生徒と応援団は、全国大会（stands）だけに出す。nth は、この試合で緊迫の場面になった打席の番号で、見せ方を順に変える */
export function tensionCuts(m: TensionView, shown: ReadonlySet<string>, stands = true, nth = 0): { stage: string; cuts: TensionCut[] } | null {
  const stage = m.strikes === 2 ? (m.balls === 3 ? 'FULL' : 'TWO') : 'START';
  if (shown.has(stage) || !isTense(m)) return null;
  // 途中で得点圏に進んだときも START。追い込んだ後にまた START へは戻らない
  if (stage === 'START' && shown.size > 0) return null;
  const last = stageOf(m) >= 9 && m.outs === 2;
  const runner: TensionCut[] = m.bases.b2 || m.bases.b3 ? ['RUNNER'] : [];
  const patterns: Record<string, TensionCut[][]> = {
    START: [
      last ? ['PRAY_ATTACK', 'PITCHER'] : [...runner, 'PITCHER'],
      ['WIDE', 'BENCH_ATTACK'],
      ['CHANT_ATTACK', ...runner, 'FIELDERS'],
      ['BENCH_DEFENSE', 'DUEL'],
    ],
    TWO: [
      ['PITCHER', 'BATTER', last ? 'PRAY_ATTACK' : 'PRAY_DEFENSE'],
      ['DUEL', 'CHANT_DEFENSE'],
      ['BATTER', 'FIELDERS', 'BENCH_ATTACK'],
      ['WIDE', 'PITCHER', last ? 'CHANT_ATTACK' : 'PRAY_DEFENSE'],
    ],
    FULL: [
      ['PRAY_DEFENSE', 'BATTER', 'PITCHER_BACK'],
      ['WIDE', 'DUEL'],
      ['CHANT_ATTACK', 'CHANT_DEFENSE', 'DUEL'],
      ['BENCH_DEFENSE', 'BENCH_ATTACK', 'PITCHER_BACK'],
    ],
  };
  const list = patterns[stage];
  return { stage, cuts: list[nth % list.length].filter((c) => stands || !STAND_CUTS.has(c)) };
}
