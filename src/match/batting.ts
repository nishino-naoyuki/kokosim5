/**
 * 打者の、球の見極めとバント。
 *
 * 球数の目安は、夏の甲子園で1人が投げ切った試合の平均（約135球）と、1打席あたり約3.9球。
 * 送りバントは、夏の甲子園の無死一塁で走者を進めた割合（約82%）を、ふつうの選手の目安にする。
 */
import { breakVector, strikeZoneMissDistance, type PitchType } from '../core/pitch';
import { stageOf } from '../core/matchRules';
import { clamp, type Rng } from '../core/rng';
import type { Abilities } from '../core/types';
import type { LiveMatchState, OffenseTactic } from './types';

export const BATTER_READ = {
  /** 追い込まれる前に、打てる球も見送る分 */
  waitEarly: 0.15,
  waitOne: 0.03,
  contactZone: 0.93,
  contactBall: 0.76,
  /** 当たった球がファウルになる割合 */
  foul: 0.46,
  /** 追い込まれてから、ファウルで粘る力（ミートと選球眼の平均が50を1上回るごと） */
  grit: 0.008,
  /** ストライクからボールになる変化球に、手が出る分（追い込まれた後・その前） */
  chaseTwoStrikes: 0.24,
  chaseEarly: 0.03,
  /** 追い込まれる前に、ボール球へ手を出す割合に掛ける。追い込まれてから振る分だけ、ここで待つ */
  earlyBall: 0.92,
  /** 直前の球との差で、空振りが増える分と、打球が弱くなる分（投手の球の良さに足す） */
  gapMiss: 0.16,
  gapWeak: 16,
  /** 甘い球ほど、バットに当たりやすい分 */
  heartHit: 0.07,
  /** 低さ（0〜1）。ストライクゾーンの下のほうから数え始め、ひざ下で1になる */
  lowness: (plateZ: number): number => clamp((0.64 - plateZ) / 0.2, 0, 1),
} as const;

/**
 * コースの甘さ（0〜1）。真ん中で1、ゾーンのふちで0に近い。甘い球ほど芯でとらえやすく、際どい球ほど当てるだけになる。
 * USUAL_HEART は、打者が当てた球の平均。ここを境にするので、全体の打球の強さは変わらない
 */
export const heartOf = (plateX: number, plateZ: number): number => Math.exp(-((plateX / 0.15) ** 2) - ((plateZ - 0.75) / 0.18) ** 2);
export const USUAL_HEART = 0.3;

const BREAKING: Record<string, PitchType> = { スライダー: 'SLIDER', カーブ: 'CURVE', フォーク: 'FORK', チェンジアップ: 'CHANGEUP', シンカー: 'SINKER' };

/**
 * 途中までストライクに見える度合い（0〜1）。曲がる前の道すじがゾーンを通るほど大きい。
 * 追い込まれた打者は、ここから外れていく変化球に手が出る（大リーグでは、2ストライクのボール球の変化球に約41%）。
 */
export function looksStrike(p: { pitchType: string; plateX: number; plateZ: number; breaking: number; throws: 'R' | 'L' }): number {
  const type = BREAKING[p.pitchType];
  if (!type) return 0;
  const { dx, dz } = breakVector({ type, breaking: p.breaking, throws: p.throws });
  return Math.exp(-strikeZoneMissDistance(p.plateX - dx, p.plateZ - dz) / 0.12);
}

/** 1打席の中での、直前の球 */
export interface PrevPitch { speedKmh: number; plateX: number; plateZ: number; type?: string }
/** ふつうの配球での、直前の球との差。これを境に、打ちにくくも打ちやすくもなる */
export const USUAL_GAP = 0.4;
/** 直前の球との差（0〜1）。球速の差と、内外・高低の差を合わせる */
export function pitchGap(prev: PrevPitch | null | undefined, now: PrevPitch): number {
  if (!prev) return USUAL_GAP;
  const speed = clamp((Math.abs(now.speedKmh - prev.speedKmh) - 4) / 24, 0, 1);
  const course = clamp((Math.hypot(now.plateX - prev.plateX, now.plateZ - prev.plateZ) - 0.12) / 0.55, 0, 1);
  return clamp(speed * 0.55 + course * 0.55, 0, 1);
}

/** バントの構えをする作戦か */
export const bunts = (t: OffenseTactic): t is 'BUNT' | 'SAFETY_BUNT' | 'SQUEEZE' | 'SAFETY_SQUEEZE' =>
  t === 'BUNT' || t === 'SAFETY_BUNT' || t === 'SQUEEZE' || t === 'SAFETY_SQUEEZE';

/** 緊迫した場面か（0〜1）。1点差以内の終盤ほど大きい */
export function tightness(m: Pick<LiveMatchState, 'inning' | 'rules' | 'scoreA' | 'scoreB'>): number {
  const gap = Math.abs(m.scoreA - m.scoreB);
  const inning = stageOf(m);
  if (inning < 7 || gap > 2) return 0;
  return (inning >= 9 ? 1 : 0.7) * (gap === 2 ? 0.5 : 1);
}

/** この場面での、バントのうまさ。up は特性で足す値。緊迫した場面では、度胸のない選手ほど手が縮む */
export const buntSkill = (m: Pick<LiveMatchState, 'inning' | 'rules' | 'scoreA' | 'scoreB'>, a: Pick<Abilities, 'bunt' | 'guts'>, up = 0): number =>
  clamp((a.bunt ?? 45) + up + tightness(m) * ((a.guts ?? 50) - 62) * 0.5, 0, 100);

interface BuntTry {
  tactic: OffenseTactic;
  skill: number;
  eye: number;
  stuff: number;
  inZone: boolean;
  proximity: number;
  rng: Rng;
}

/** 1球のバント。見送る・空振り・ファウル・前へ転がる */
export function tryBunt({ tactic, skill, eye, stuff, inZone, proximity, rng }: BuntTry): 'TAKE' | 'MISS' | 'FOUL' | 'FAIR' {
  // スクイズは走者が走ってくるので、どんな球でも当てにいく。ほかはボール球ならバットを引く
  const offer = tactic === 'SQUEEZE' ? 0.97 : inZone ? 0.95 : clamp(proximity * (0.75 - eye * 0.005), 0.03, 0.6);
  if (!rng.chance(offer)) return 'TAKE';
  const hard = (stuff - 50) * 0.002 + (inZone ? 0 : 0.14 * (1.4 - proximity));
  if (rng.chance(clamp(0.11 - skill * 0.001 + hard * 0.6, 0.01, 0.4))) return 'MISS';
  return rng.chance(clamp(0.46 - skill * 0.0039 + hard, 0.07, 0.62)) ? 'FOUL' : 'FAIR';
}

/** 前へ転がったバントの質。POP＝小フライ、BAD＝投手の正面へ強く、GOOD＝線ぎわへ弱く */
export function buntQuality(skill: number, rng: Rng): 'GOOD' | 'BAD' | 'POP' {
  if (rng.chance(clamp(0.1 - skill * 0.0011, 0.01, 0.1))) return 'POP';
  return rng.chance(clamp(0.42 + skill * 0.0057, 0.3, 0.96)) ? 'GOOD' : 'BAD';
}
