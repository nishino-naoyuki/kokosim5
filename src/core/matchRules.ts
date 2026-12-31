/**
 * 試合の規則。高校野球（9回制）がふつうで、U-18の国際大会だけが違う規則を渡す。
 * 規則を渡さない試合は、ここの STANDARD_RULES（これまでと同じ）になる。
 */
export interface MatchRules {
  /** 何回まで行うか */
  innings: number;
  /** この回からタイブレーク（無死一・二塁） */
  tiebreak: number;
  /** コールドになる [この回から, 点差]。回の遅い順。コールドのある試合だけで使う */
  mercy: readonly (readonly [from: number, lead: number])[];
  /** 先発が勝ち投手になるのに要るアウトの数（最後まで行った試合） */
  starterOuts: number;
  /** 1人の投手が1日に投げられる球数。打者の途中で届いたら、その打者までは投げられる。省くと制限なし */
  pitchMax?: number;
}

export const STANDARD_RULES: MatchRules = { innings: 9, tiebreak: 10, mercy: [[7, 7], [5, 10]], starterOuts: 15 };

export const mercyLeadOf = (r: MatchRules, inning: number): number => r.mercy.find(([from]) => inning >= from)?.[1] ?? Infinity;

/** 9回制なら何回にあたるか。「7回から終盤」のような、9回制を前提にした監督の考え方に使う */
export const gameStage = (inning: number, r: MatchRules = STANDARD_RULES): number => inning + STANDARD_RULES.innings - r.innings;

/** その試合の規則。渡していない試合（ふつうの高校野球と、この機能より前の中断データ）は9回制 */
export const rulesOf = (m: { rules?: MatchRules }): MatchRules => m.rules ?? STANDARD_RULES;
/** 試合の今の回が、9回制なら何回にあたるか */
export const stageOf = (m: { inning: number; rules?: MatchRules }): number => gameStage(m.inning, rulesOf(m));

/** コールドの決まりの説明。「5回で10点差、7回で7点差」 */
export const mercyText = (r: MatchRules): string => [...r.mercy].reverse().map(([from, lead]) => `${from}回で${lead}点差`).join('、');
