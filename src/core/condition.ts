import { Rng } from './rng';
import { moodSwing } from './traits';
import type { Player } from './types';

// 調子（-5〜+5）の移り変わり。放っておくと「普通」のまわりを行き来し、絶好調も絶不調も長くは続かない

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export interface ConditionDay {
  /** その日は休養だった */
  rest: boolean;
  /** 部にいる、特性「ムードメーカー」の人数（本人を除く） */
  cheer: number;
}

/** 1日たったあとの調子。休養で上がりやすく、疲れやけがで下がりやすい */
export function nextCondition(p: Pick<Player, 'condition' | 'fatigue' | 'injury' | 'personality'> & Partial<Pick<Player, 'traits'>>, day: ConditionDay, rng: Rng): number {
  const pull = p.condition * 0.06; // 普通へ戻る力
  const swing = moodSwing(p);
  const weary = p.injury ? 0.14 : p.fatigue >= 60 ? 0.12 : p.fatigue >= 40 ? 0.05 : 0;
  const up = clamp(0.24 - pull + (day.rest ? 0.06 : 0) + Math.min(0.03, day.cheer * 0.015) - weary * 0.5, 0.02, 0.6) * swing.up;
  // 努力家は、調子が崩れにくい
  const down = clamp(0.24 + pull - (day.rest ? 0.04 : 0) + weary, 0.02, 0.6) * (p.personality === 'DILIGENT' && p.condition <= 0 ? 0.6 : 1) * swing.down;
  const roll = rng.next();
  return clamp(p.condition + (roll < up ? 1 : roll > 1 - down ? -1 : 0), -5, 5);
}

/** 相手校の選手の、その日の調子。同じ選手・同じ日なら、いつ見ても同じ */
export function conditionOn(seed: string, id: string, day: number): number {
  const SPAN = 5;
  const knot = (k: number): number => {
    const r = new Rng(`${seed}/cond/${id}/${k}`);
    return (r.next() + r.next() + r.next() - 1.5) * 3.5;
  };
  const at = day / SPAN;
  const k = Math.floor(at);
  const w = at - k;
  return clamp(Math.round(knot(k) * (1 - w) + knot(k + 1) * w), -5, 5) || 0;
}
