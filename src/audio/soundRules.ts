import type { PitchOutcome } from '../match/types';

/** 球速ごとの捕球音 */
export type MittKey = 'mitt_lt100' | 'mitt_100_139' | 'mitt_140_149' | 'mitt_150_179';
export type BatContactQuality = 'JUST' | 'NORMAL' | 'WEAK';

/** 球速（km/h）に合う捕球音。端数は丸めない。180km/h以上は、いちばん速い音を使う */
export function mittKeyOf(speedKmh: number): MittKey | null {
  if (!Number.isFinite(speedKmh) || speedKmh < 0) return null;
  if (speedKmh < 100) return 'mitt_lt100';
  if (speedKmh < 140) return 'mitt_100_139';
  if (speedKmh < 150) return 'mitt_140_149';
  return 'mitt_150_179';
}

export const isBatted = (o: Pick<PitchOutcome, 'ballResult'>): boolean => o.ballResult === 'IN_PLAY' || o.ballResult === 'FOUL';

/** 打球音。バント・当たり損ね → いい当たり → その他 の順に決める。アウトかどうかは関係ない */
export function batQualityOf(o: Pick<PitchOutcome, 'ballResult' | 'inPlayOutcome'> & { tracking?: Partial<PitchOutcome['tracking']> }): BatContactQuality | null {
  if (!isBatted(o)) return null;
  const { isBunt, trajectoryType, exitVelocityKmh } = o.tracking ?? {};
  const ev = exitVelocityKmh ?? (o.ballResult === 'FOUL' ? 124 : 138);
  if (isBunt || o.inPlayOutcome === 'SAC_BUNT' || trajectoryType === 'POPOUT') return 'WEAK';
  if (o.inPlayOutcome === 'HR' || ev >= 146) return 'JUST';
  return ev <= 116 ? 'WEAK' : 'NORMAL';
}

/** バットの風切り音を鳴らすか。ハーフスイングは、振った・止めたのどちらでも同じ音にして、塁審の判定の前に結果を知らせない */
export const swingHeard = (o: Pick<PitchOutcome, 'ballResult'> & { tracking?: Partial<PitchOutcome['tracking']> }): boolean =>
  o.ballResult === 'SWINGING_STRIKE' || Boolean(o.tracking?.checkSwing);

/** 捕手が投球を捕ったか。打った球・死球・申告敬遠・暴投と捕逸では、捕球音を鳴らさない */
export const catcherCaught = (o: Pick<PitchOutcome, 'ballResult'> & { tracking?: Partial<PitchOutcome['tracking']> }): boolean =>
  // ハーフスイングの四球（INTENTIONAL_WALK）だけ捕球音がないと、塁審の判定の前に結果が分かってしまう
  Boolean(o.tracking?.checkSwing) || !isBatted(o) && o.ballResult !== 'DEADBALL' && o.ballResult !== 'INTENTIONAL_WALK' && !o.tracking?.loose?.length;
