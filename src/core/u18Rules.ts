import type { MatchRules } from './matchRules';
import type { Outing } from './pitcherRest';

/**
 * アジア大会・世界大会の規則。もとはWBSCの規則（2025-2026年版）。
 * 実際のU-18は7回制だが、このゲームでは9回制で行い、タイブレークも10回からにする（doc/national_team_specification.md）。
 * コールド（5回以降10点差、決勝を除く）と球数制限は、実際の規則のまま。
 */
export const U18_RULES: MatchRules = { innings: 9, tiebreak: 10, mercy: [[5, 10]], starterOuts: 15, pitchMax: 105 };
/** アジア大会だけは、4回で15点差でもコールドになる（2026年の大会から） */
export const ASIA_RULES: MatchRules = { ...U18_RULES, mercy: [[5, 10], [4, 15]] };
export const u18RulesOf = (kind: 'ASIA' | 'WORLD'): MatchRules => (kind === 'ASIA' ? ASIA_RULES : U18_RULES);

/** 投げた球数と、次に投げるまでに要る休みの日数 */
export const REST_STEPS: readonly (readonly [over: number, days: number])[] = [[90, 4], [75, 3], [55, 2], [40, 1]];
export const restDaysOf = (pitches: number): number => REST_STEPS.find(([over]) => pitches > over)?.[1] ?? 0;
/** 2日続けて投げて、合計がこれを超えたら、次の日は休み */
const TWO_DAYS = 40;

/** その日に投げられる球数。0なら登板できない。outings は大会での登板 */
export function pitchesAllowed(outings: readonly Outing[] | undefined, day: number, max = U18_RULES.pitchMax!): number {
  if (!outings?.length) return max;
  const on = (d: number) => outings.reduce((n, o) => n + (o.day === d ? o.pitches : 0), 0);
  for (const o of outings) if (o.day < day && day - o.day <= restDaysOf(on(o.day))) return 0;
  const [y1, y2, y3] = [on(day - 1), on(day - 2), on(day - 3)];
  // 2日続けて41球以上なら1日休む。40球以下でも、3日目は前の2日の分を引いた球数まで。4日続けては投げられない
  if (y1 && y2) return y1 + y2 > TWO_DAYS || y3 ? 0 : max - y1 - y2;
  return max;
}
