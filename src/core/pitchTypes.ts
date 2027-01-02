/** 投手の持ち球と、新しい球種の習得 */
import { formEffect, type FormHolder } from './pitchingForm';
import { clamp, Rng } from './rng';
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
  // 覚えたての球は、まだ思いどおりに曲がらず、狙った所にも行かない
  const { control, sharp } = p.polish?.[type] ?? { control: 0, sharp: 0 };
  p.polish = { ...p.polish, [type]: { control: control + NEW_PITCH.control, sharp: sharp + NEW_PITCH.sharp } };
  delete p.learning;
  return type;
}

// ---------------------------------------------------------------------------
// 球種ごとの制球とキレ
// ---------------------------------------------------------------------------
/** 1つの球種の力（0〜100）。直球のキレは、球のノビ */
export interface PitchSkill { control: number; sharp: number }
type Thrower = Pick<Player, 'id' | 'abilities' | 'polish'> & FormHolder;

/**
 * 捕手はいい球を多く要求するので、投げる球の平均は、持ち球の平均より高くなる。その分だけ、球種ごとの値を下げておく。
 * ふつうの捕手が受けたときに、投げる球の平均が、能力の「変化球」「コントロール」とちょうど同じ強さになる
 */
const CHOSEN: PitchSkill = { control: 0.4, sharp: 2.2 };
/** 選手ごとの、球種の得意・不得意の大きさ（標準偏差） */
const TASTE = { control: 4.5, sharp: 6.5 } as const;
/** 覚えたての球種の、ふつうとの差 */
const NEW_PITCH: PitchSkill = { control: -8, sharp: -10 };
/** 変化球練習で足せる上限。近づくほど伸びにくい */
export const POLISH_MAX = 24;

const tastes = new Map<string, Record<string, PitchSkill>>();
/** 生まれつきの、球種の得意・不得意。選手の番号から決まるので、保存しない。平均は0 */
function tasteOf(id: string): Record<string, PitchSkill> {
  let t = tastes.get(id);
  if (!t) {
    const rng = new Rng(`pitch-taste/${id}`);
    t = Object.fromEntries(['ストレート', ...BREAKING_PITCHES].map((type) => {
      const roll = (sd: number) => clamp(rng.normal(0, sd), -2 * sd, 2 * sd);
      return [type, { control: roll(TASTE.control), sharp: roll(TASTE.sharp) }];
    }));
    if (tastes.size > 4000) tastes.clear();
    tastes.set(id, t);
  }
  return t;
}

const NONE: PitchSkill = { control: 0, sharp: 0 };
/**
 * その球種の、制球とキレ。能力の「コントロール」と「変化球」が全部の球種の土台で、球種ごとの差と、投球フォームの型の差をここで足す。
 * 試合の計算は、能力の代わりに必ずこの値を使う（両方は使わないので、二重には効かない）。
 * 直球のキレも、指先で回転をかける力なので「変化球」の能力が土台になる。球の速さは、肩とフォームで別に決まる
 */
export function pitchSkill(p: Thrower, type: string): PitchSkill {
  const form = formEffect(p);
  const [own, more] = [tasteOf(p.id)[type] ?? NONE, p.polish?.[type] ?? NONE];
  return {
    control: clamp(p.abilities.control + own.control + form.control + more.control - CHOSEN.control, 1, 99),
    sharp: clamp(p.abilities.breaking + own.sharp + (form.sharp[type] ?? 0) + more.sharp - CHOSEN.sharp, 1, 99),
  };
}

/** 投げられる変化球の中で、いちばんキレるもの */
export function bestBreaking(p: Player): string | null {
  const list = pitchTypesOf(p).slice(1);
  return list.length ? list.reduce((a, b) => (pitchSkill(p, b).sharp > pitchSkill(p, a).sharp ? b : a)) : null;
}
/** 変化球練習でみがく球種。選んでいなければ、いちばんキレる変化球 */
export const polishTarget = (p: Player): string | null => (p.polishing && pitchTypesOf(p).includes(p.polishing) ? p.polishing : bestBreaking(p));

/** 変化球練習の1日。選んだ球種の制球とキレだけが上がる。rate は、能力の1日の伸びの基準に、成長の速さや性格を掛けたもの */
export function polishPitch(p: Player, rate: number): { type: string; control: number; sharp: number } | null {
  const type = polishTarget(p);
  if (!type) return null;
  const now = p.polish?.[type] ?? NONE;
  const up = (v: number, gain: number) => Math.max(v, Math.min(POLISH_MAX, v + gain * rate * clamp(1 - v / (POLISH_MAX * 1.1), 0.05, 1)));
  const next = { control: up(now.control, POLISH_GAIN.control), sharp: up(now.sharp, POLISH_GAIN.sharp) };
  p.polish = { ...p.polish, [type]: next };
  return { type, control: next.control - now.control, sharp: next.sharp - now.sharp };
}
/** 1日の伸びの倍率（広い練習のメインが 1）。全部の変化球が上がる「変化球」の練習（2.2）より、1つの球種だけは速い */
const POLISH_GAIN: PitchSkill = { control: 1.6, sharp: 2.6 };
