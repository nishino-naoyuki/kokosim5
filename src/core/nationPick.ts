import { buildDhLineup, overall } from './lineup';
import type { Player, Position } from './types';
import { NATION_SQUAD } from './nationTeam';

/** 日本代表の候補。選んだあとは能力ごと写して残すので、もとの学校の名簿が変わっても影響しない */
export interface Candidate {
  player: Player;
  schoolId: string;
  school: string;
  prefecture: string;
}

/** 候補として呼ぶ、守備位置ごとの人数 */
const CALLED: Partial<Record<Position, number>> = { P: 22, C: 6, '1B': 4, '2B': 5, '3B': 5, SS: 6, LF: 5, CF: 6, RF: 5 };
/** 自校から必ず候補に入る人数（力の順） */
const OWN_CALLED = 8;

/** 全国の選手から、守備位置ごとに力の順で候補を選ぶ。けがをしている選手は呼ばない */
export function callCandidates(all: readonly Candidate[], ownSchool: string): Candidate[] {
  const men = all.filter((c) => !c.player.injury).sort((a, b) => overall(b.player) - overall(a.player) || a.player.id.localeCompare(b.player.id));
  const picked = new Set<Candidate>();
  for (const [pos, n] of Object.entries(CALLED)) men.filter((c) => c.player.position === pos).slice(0, n).forEach((c) => picked.add(c));
  men.filter((c) => c.schoolId === ownSchool).slice(0, OWN_CALLED).forEach((c) => picked.add(c));
  return men.filter((c) => picked.has(c));
}

/** 投手の最低人数。球数制限と連投の決まりの中で、大会を戦い切れる人数。ほかの守備位置に、人数の決まりはない */
export const MIN_PITCHERS = 7;
/** 守備位置の組。人数を数えるのと、絞りこみに使う。auto は「おまかせ」で確保する人数 */
export const PICK_GROUPS: readonly (readonly [label: string, auto: number, fits: (p: Player) => boolean])[] = [
  ['投手', 8, (p) => p.position === 'P'],
  ['捕手', 2, (p) => p.position === 'C'],
  ['内野手', 4, (p) => ['1B', '2B', '3B', 'SS'].includes(p.position)],
  ['外野手', 3, (p) => ['LF', 'CF', 'RF'].includes(p.position)],
];
/** 選び方が決まり（20人ちょうど・投手の最低人数）に合わなければ、そのわけ */
export function pickProblem(men: readonly Player[]): string | null {
  if (men.length !== NATION_SQUAD) return men.length < NATION_SQUAD ? `あと${NATION_SQUAD - men.length}人選んでください` : `${men.length - NATION_SQUAD}人多すぎます`;
  return men.filter((p) => p.position === 'P').length < MIN_PITCHERS ? `投手は${MIN_PITCHERS}人以上選んでください` : null;
}

/** 監督まかせの20人。いちばん強いオーダーに、投手8人と捕手2人、残りは力の順 */
export function autoPick(called: readonly Candidate[]): string[] {
  const men = called.map((c) => c.player);
  const ids = new Set(buildDhLineup(men).map((l) => l.playerId));
  const fill = (n: number, fits: (p: Player) => boolean) => {
    for (const p of men) if (men.filter((x) => ids.has(x.id) && fits(x)).length < n && ids.size < NATION_SQUAD && !ids.has(p.id) && fits(p)) ids.add(p.id);
  };
  for (const [, n, fits] of PICK_GROUPS) fill(n, fits);
  fill(6, PICK_GROUPS[2][2]);
  fill(NATION_SQUAD, (p) => p.position !== 'P');
  return men.filter((p) => ids.has(p.id)).map((p) => p.id);
}
