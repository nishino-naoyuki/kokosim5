/**
 * 内野ゴロ（無死・一死）を捕った野手が、本塁・二塁（併殺）・一塁のどこへ投げるか。
 *
 * それぞれの塁で「球と走者のどちらが何秒早いか」の見込みから、アウトにできる見込みを出し、
 * そのあとに取られそうな点（得点期待値）と、目の前の1点の重さを比べて、いちばん損の小さい塁を選ぶ。
 * ここで決めるのは投げ先だけ。アウトになるかどうかは、投げたあとの実際の時刻で決まる。
 */
import { clamp } from '../core/rng';
import type { DefenseShift } from './types';

export type InfieldTarget = 1 | 2 | 4;

/** 塁ごとの、走者が着く時刻 − 球でアウトにできる時刻の見込み (s)。投げられない塁は null */
export interface ThrowMargins {
  first: number;
  second: number | null;
  /** 二塁へ投げたとき、そこから一塁へ転送して打者もアウトにできるか */
  relay: number | null;
  home: number | null;
  /** 満塁で本塁へ投げたとき、捕手が一塁へ転送して打者もアウトにできるか */
  homeRelay: number | null;
}

export interface ThrowScene {
  outs: 0 | 1;
  b1: boolean;
  b2: boolean;
  b3: boolean;
  /** 三塁走者が本塁へ走っている */
  b3Goes: boolean;
  inning: number;
  isBottom: boolean;
  /** 守る側のリード（負けていれば負） */
  lead: number;
  /** 監督の指示。前進守備なら本塁、併殺シフトなら併殺に寄せる */
  shift: DefenseShift;
}

/**
 * アウトカウントと走者から、その回にあと何点入りそうか。[空, 一, 二, 三, 一二, 一三, 二三, 満]
 * プロの公開値をならした目安。甲子園（2015〜17年）の無死一塁 0.90、一死一塁 0.54、無死一二塁 1.24、一死一二塁 0.92（明治大 小林）とも近い
 */
const RUN_EXPECT = [
  [0.5, 0.9, 1.12, 1.38, 1.4, 1.75, 1.98, 2.25],
  [0.27, 0.53, 0.68, 0.96, 0.91, 1.16, 1.4, 1.55],
  [0.1, 0.22, 0.32, 0.37, 0.44, 0.5, 0.58, 0.75],
] as const;
export function runExpectancy(outs: number, b1: boolean, b2: boolean, b3: boolean): number {
  if (outs >= 3) return 0;
  return RUN_EXPECT[outs][b1 ? (b2 ? (b3 ? 7 : 4) : b3 ? 5 : 1) : b2 ? (b3 ? 6 : 2) : b3 ? 3 : 0];
}

/** 目の前の1点の重さ。1 なら、あとで入る1点と同じ */
export function runWeight(s: Pick<ThrowScene, 'inning' | 'isBottom' | 'lead' | 'shift'>): number {
  // サヨナラの走者は、何としても還さない
  if (s.isBottom && s.inning >= 9 && s.lead <= 0) return 8;
  const close = s.lead >= 4 ? 0 : s.lead >= 3 ? 0.15 : s.lead === 2 ? 0.45 : s.lead >= -1 ? 1 : s.lead === -2 ? 0.55 : s.lead === -3 ? 0.25 : 0;
  const late = clamp((s.inning - 4) / 4, 0, 1);
  const order = s.shift === 'FORWARD' ? 1.6 : s.shift === 'DOUBLE_PLAY' ? 0.65 : 1;
  return (s.lead >= 4 ? 0.4 : 0.8 + close * (0.1 + 0.8 * late)) * order;
}

/** 見込みの余裕から、アウトにできる見込み（0〜1）。送球の乱れの分、余裕があっても 1 にはならない */
export const outOdds = (marginSec: number, sure = 0.96): number => sure / (1 + Math.exp(-(marginSec - 0.06) / 0.11));

/** 投げ先ごとの、取られそうな点の重み付きの合計。小さいほどよい */
export function throwCosts(m: ThrowMargins, s: ThrowScene): Record<InfieldTarget, number> {
  const w = runWeight(s);
  const forced = s.b1 && s.b2;
  const { outs } = s;
  /** 三塁走者が還る見込み。止まっていても、二塁へ投げれば、送球の間に走ってくる */
  const scores = (base: InfieldTarget) => (!s.b3 ? 0 : s.b3Goes || forced ? 1 : base === 2 ? 0.6 : 0.1);
  const after = (o: number, b1: boolean, b2: boolean, b3: boolean, run: number) => (o >= 3 ? 0 : run * w + runExpectancy(o, b1, b2, b3));
  const holds = (base: InfieldTarget) => s.b3 && scores(base) < 0.5;
  // 打者も含めて、だれもアウトにできない
  const allSafe = (base: InfieldTarget) => after(outs, true, s.b1 || (s.b2 && !s.b1 && !s.b3Goes), (s.b2 && (s.b1 || s.b3Goes)) || holds(base), scores(base));

  const p1 = outOdds(m.first);
  const first = p1 * after(outs + 1, false, s.b1 || (s.b2 && !s.b1), forced || holds(1), scores(1)) + (1 - p1) * allSafe(1);

  let second = Infinity;
  if (m.second !== null) {
    const p2 = outOdds(m.second);
    const pr = m.relay === null ? 0 : outOdds(m.relay, 0.93);
    second = p2 * (pr * after(outs + 2, false, false, s.b2 || holds(2), scores(2)) + (1 - pr) * after(outs + 1, true, false, s.b2 || holds(2), scores(2)))
      + (1 - p2) * allSafe(2);
  }

  let home = Infinity;
  if (m.home !== null && s.b3) {
    const p4 = outOdds(m.home, forced ? 0.95 : 0.92);
    const pr = m.homeRelay === null ? 0 : outOdds(m.homeRelay, 0.9);
    home = p4 * (pr * after(outs + 2, false, s.b1, s.b2, 0) + (1 - pr) * after(outs + 1, true, s.b1, s.b2, 0)) + (1 - p4) * after(outs, true, s.b1, s.b2, 1);
  }
  return { 1: first, 2: second, 4: home };
}

/** いちばん損の小さい塁。迷うほどの差しかなければ、確実な一塁 */
export function chooseInfieldThrow(m: ThrowMargins, s: ThrowScene): InfieldTarget {
  const cost = throwCosts(m, s);
  const best = cost[4] < cost[2] ? 4 : 2;
  return cost[best] < cost[1] - 0.02 ? best : 1;
}
