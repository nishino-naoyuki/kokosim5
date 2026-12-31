/** 緊迫の場面かどうかと、投球の前に何を映すか（TV中継だけ） */
import { stageOf } from '../core/matchRules';
import type { LiveMatchState } from './types';

export type TensionCut =
  /** 投手・打者・いちばん先の走者の顔 */
  | 'PITCHER' | 'BATTER' | 'RUNNER'
  /** マウンドに立つ投手の背中 */
  | 'PITCHER_BACK'
  /** 攻める側・守る側のスタンドで祈る生徒 */
  | 'PRAY_ATTACK' | 'PRAY_DEFENSE';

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

/** 1つの打席の中で、これまでに見せた段階を渡すと、次に見せるカットを返す。見せるものがなければ null。祈る生徒は、全国大会（pray）だけに出す */
export function tensionCuts(m: TensionView, shown: ReadonlySet<string>, pray = true): { stage: string; cuts: TensionCut[] } | null {
  const stage = m.strikes === 2 ? (m.balls === 3 ? 'FULL' : 'TWO') : 'START';
  if (shown.has(stage) || !isTense(m)) return null;
  // 途中で得点圏に進んだときも START。追い込んだ後にまた START へは戻らない
  if (stage === 'START' && shown.size > 0) return null;
  const cutsOf = (cuts: TensionCut[]) => ({ stage, cuts: pray ? cuts : cuts.filter((c) => c !== 'PRAY_ATTACK' && c !== 'PRAY_DEFENSE') });
  const last = stageOf(m) >= 9 && m.outs === 2;
  const runner: TensionCut[] = m.bases.b2 || m.bases.b3 ? ['RUNNER'] : [];
  if (stage === 'START') return cutsOf(last ? ['PRAY_ATTACK', 'PITCHER'] : [...runner, 'PITCHER']);
  if (stage === 'TWO') return cutsOf(['PITCHER', 'BATTER', last ? 'PRAY_ATTACK' : 'PRAY_DEFENSE']);
  return cutsOf(['PRAY_DEFENSE', 'BATTER', 'PITCHER_BACK']);
}
