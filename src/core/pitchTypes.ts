/** 投手の持ち球と、新しい球種の習得 */
import { Rng } from './rng';
import type { Player } from './types';

/** 練習で覚えられる球種 */
export const BREAKING_PITCHES = ['スライダー', 'カーブ', 'チェンジアップ', 'フォーク', 'シンカー'] as const;
export type BreakingPitch = (typeof BREAKING_PITCHES)[number];

export const PITCH_NOTES: Record<BreakingPitch, string> = {
  スライダー: '速くて横に曲がる',
  カーブ: '遅くて大きく曲がる',
  チェンジアップ: '遅い球でタイミングを外す',
  フォーク: '打者の手元で落ちる',
  シンカー: '利き手の側へ沈む',
};

/**
 * 投げられる球種。変化球の能力が上がると増える。練習で覚えた球種は、そのあとに続く。
 * 投手なら、入ったばかりでもスライダーかカーブのどちらか1つは投げられる（どちらかは選手ごとに決まっている）。曲がりの鋭さは、能力しだい。
 */
export function pitchTypesOf(pitcher: Player): string[] {
  const { breaking } = pitcher.abilities;
  const first = pitcher.position === 'P' ? (new Rng(`pitch/${pitcher.id}`).chance(0.6) ? 'スライダー' : 'カーブ') : null;
  const types = ['ストレート'];
  if (breaking >= 40 || first === 'スライダー') types.push('スライダー');
  if (breaking >= 55 || first === 'カーブ') types.push('カーブ');
  if (breaking >= 65) types.push('フォーク');
  if (pitcher.abilities.control >= 60) types.push('チェンジアップ');
  for (const t of pitcher.learned ?? []) if (!types.includes(t)) types.push(t);
  return types;
}

/** まだ投げられない球種 */
export const learnablePitches = (p: Player): BreakingPitch[] => {
  const known = pitchTypesOf(p);
  return BREAKING_PITCHES.filter((t) => !known.includes(t));
};

/** 今、覚えようとしている球種。監督が選んでいなければ、まだ投げられない球種の1つ目。全部投げられるなら null */
export function learningPitch(p: Player): BreakingPitch | null {
  const rest = learnablePitches(p);
  return rest.find((t) => t === p.learning?.type) ?? rest[0] ?? null;
}

/** 覚えるまでに必要な進み具合 */
export const LEARN_GOAL = 100;
/** ふつうの投手が、1日の練習で進む量 */
const LEARN_PER_DAY = 2.5;

/** 新球種の練習を1日行う。rate は成長の速さや性格による倍率。覚えたら、その球種を返す */
export function practicePitch(p: Player, rate: number): BreakingPitch | null {
  const type = learningPitch(p);
  if (!type) return null;
  // 能力が上がって自然に投げられるようになった球種の分は、次の球種へ引きつぐ
  const progress = (p.learning?.progress ?? 0) + LEARN_PER_DAY * rate * (0.8 + p.abilities.breaking / 250);
  if (progress < LEARN_GOAL) {
    p.learning = { type, progress };
    return null;
  }
  p.learned = [...(p.learned ?? []), type];
  delete p.learning;
  return type;
}
