/** 投球フォームの種類と、投手への割り当て。球の軌道や能力には使わない */
import { hash32 } from './hash';

export type PitchingFormId = 'OVERHAND_HIGH' | 'OVERHAND_LOW' | 'THREE_QUARTERS' | 'SIDEARM' | 'SUBMARINE';

/** 生まれつきの型の割合（%）。オーバースローは、足を高く上げる型とすり足の型に分かれる */
export const PITCHING_FORM_SHARE: readonly (readonly [form: PitchingFormId, percent: number])[] = [
  ['OVERHAND_HIGH', 40], ['OVERHAND_LOW', 20], ['THREE_QUARTERS', 20], ['SIDEARM', 19], ['SUBMARINE', 1],
];

/** 選手の番号から決める。同じ選手はいつも同じフォームになる（保存はしない） */
export function naturalPitchingForm(seed: string): PitchingFormId {
  let n = hash32(`pitching-form:${seed}`) % 100;
  for (const [form, percent] of PITCHING_FORM_SHARE) if ((n -= percent) < 0) return form;
  return 'OVERHAND_HIGH';
}
