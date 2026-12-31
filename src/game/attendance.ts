import { clamp } from '../core/rng';
import { rankAtLeast, type PowerRank } from '../core/schoolPower';
import type { Qualifier } from './qualifier';

/** 1回戦（初戦）の入りと、決勝の入り。全席のうち埋まる割合。どの段階でも 春＜秋＜夏 */
const FILL: Record<Qualifier['kind'], readonly [first: number, final: number]> = {
  SPRING: [0.01, 0.3],
  AUTUMN: [0.02, 0.5],
  SUMMER: [0.03, 0.8],
  SPRING_AREA: [0.06, 0.4],
  AUTUMN_AREA: [0.12, 0.6],
  SENBATSU: [0.3, 0.75],
  JINGU: [0.4, 0.85],
  KOSHIEN: [0.5, 1],
  // 代表の試合は、game/national.ts が段階ごとに決める
  ASIA: [0.45, 0.85],
  WORLD: [0.45, 0.5],
};
/** 練習試合を球場で行うとき。学校のグラウンドは、いつもの保護者と部員だけ */
export const PRACTICE_FILL = 0.01;

/**
 * 公式戦の客の入り（0〜1）。回が進むほど増える。県の大会は終わりの数試合で大きく伸び、全国大会は初めから入っている。
 * 夏の甲子園でS以上どうしが当たると、3割増しになる
 */
export function crowdFill(cup: { kind: Qualifier['kind']; rounds: number; stageId?: string; league?: boolean }, round: number, ranks: readonly PowerRank[] = []): number {
  const [first, final] = FILL[cup.kind];
  const national = cup.kind === 'KOSHIEN' || cup.kind === 'SENBATSU' || cup.kind === 'JINGU';
  // 予選・敗者復活戦は1回戦なみ、3位決定戦と出場校決定戦は準決勝なみ
  const early = cup.stageId === 'PRE' || cup.stageId === 'REV' || cup.league;
  const extra = cup.stageId === 'THIRD' || cup.stageId === 'DECIDER';
  const progress = early ? 0 : extra ? 0.75 : cup.rounds > 1 ? clamp(round / (cup.rounds - 1), 0, 1) : 1;
  const base = first + (final - first) * progress ** (national ? 1.2 : 1.7);
  const big = cup.kind === 'KOSHIEN' && ranks.length === 2 && ranks.every((r) => rankAtLeast(r, 'S'));
  return Math.min(1, base * (big ? 1.3 : 1));
}
