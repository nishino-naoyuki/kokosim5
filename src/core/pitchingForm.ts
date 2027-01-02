/**
 * 投球フォームの種類、投手への割り当て、フォームごとの能力の補正。
 *
 * 補正は、オーバースローを基準（補正なし）にした差。高校野球の実測値ではなく、釣り合いを試合の計算で確かめて決めた仮の数字。
 * 能力・制球・キレ・時間に足すだけで、打席や盗塁の結果は決めない。
 */
import { clamp } from './rng';
import { hash32 } from './hash';
import type { BatSide, Handedness, Player } from './types';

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

/** フォームを決めるのに要るもの。顔の番号が無い選手（戦力の計算だけに使う部員）は、補正なしになる */
export type FormHolder = Partial<Pick<Player, 'faceSeed' | 'forms'>>;

/** 今のフォーム。監督が変えていればその型、変えていなければ生まれつきの型 */
export function pitchingFormOf(p: FormHolder): PitchingFormId {
  const own = p.forms?.pitching?.form;
  return PITCHING_FORM_SHARE.find(([f]) => f === own)?.[0] ?? (p.faceSeed ? naturalPitchingForm(p.faceSeed) : 'OVERHAND_HIGH');
}

// ---------------------------------------------------------------------------
// 能力の補正
// ---------------------------------------------------------------------------
/** オーバースローとの差 */
export interface FormEffect {
  /** 球速 (km/h)。どのフォームも、オーバーを超えない */
  kmh: number;
  /** 全部の球種の制球 */
  control: number;
  /** 球種ごとのキレ。無い球種は 0 */
  sharp: Partial<Record<string, number>>;
  /** 投げる手と同じ側・反対側の打席の打者への、制球とキレ */
  sameSide: number;
  otherSide: number;
  /** その試合で、その打者と1度目・2度目に対戦するときの、制球とキレ */
  firstMeet: number;
  secondMeet: number;
  /** 始動から投げ終わるまでの時間 (s) */
  quickSec: number;
  /** 1球で使う体力と、けがのしやすさの倍率 */
  stamina: number;
  injury: number;
}

const OVERHAND: FormEffect = { kmh: 0, control: 0, sharp: {}, sameSide: 0, otherSide: 0, firstMeet: 0, secondMeet: 0, quickSec: 0, stamina: 1, injury: 1 };
export const FORM_EFFECTS: Record<PitchingFormId, FormEffect> = {
  OVERHAND_HIGH: OVERHAND,
  OVERHAND_LOW: OVERHAND,
  THREE_QUARTERS: {
    ...OVERHAND, kmh: -1, control: 3, stamina: 0.95, injury: 0.9,
    sharp: { ストレート: -4, フォーク: -3, カーブ: -3, スライダー: 1, シンカー: 1 },
  },
  SIDEARM: {
    ...OVERHAND, kmh: -5, control: 2, sameSide: 4, otherSide: -4, injury: 0.95,
    sharp: { フォーク: -8, カーブ: -8, スライダー: 6, シンカー: 6 },
  },
  SUBMARINE: {
    ...OVERHAND, kmh: -11, control: 2, sameSide: 2, firstMeet: 6, secondMeet: 3, quickSec: 0.04, injury: 0.9,
    sharp: { ストレート: 4, フォーク: -8, カーブ: -8, スライダー: 4, シンカー: 8 },
  },
};
export const formEffect = (p: FormHolder): FormEffect => FORM_EFFECTS[pitchingFormOf(p)];

/** この打者との対戦での、制球とキレに足す値。両打ちは、いつも投げる手と反対側の打席に立つ。meet は、この試合で何度目の対戦か */
export function formMatchup(p: FormHolder & { throws?: Handedness }, bats: BatSide | undefined, meet: number | undefined): number {
  const e = formEffect(p);
  const side = !p.throws || !bats ? 0 : bats === p.throws ? e.sameSide : e.otherSide;
  return side + (meet === 1 ? e.firstMeet : meet === 2 ? e.secondMeet : 0);
}

const signed = (v: number): string => (v > 0 ? `+${v}` : String(v));
/** 画面に出す、補正の説明。オーバースローは空 */
export function formEffectLines(form: PitchingFormId): string[] {
  const e = FORM_EFFECTS[form];
  if (e === OVERHAND) return [];
  const sharp = new Map<number, string[]>();
  for (const [type, v] of Object.entries(e.sharp)) if (v) sharp.set(v, [...(sharp.get(v) ?? []), type === 'ストレート' ? '直球' : type]);
  return [
    `球速${signed(e.kmh)}km/h・制球${signed(e.control)}`,
    `キレ：${[...sharp].sort(([a], [b]) => b - a).map(([v, types]) => `${types.join('・')}${signed(v)}`).join('、')}`,
    ...(e.sameSide || e.otherSide ? [`制球とキレ：${[e.sameSide && `同じ側の打者に${signed(e.sameSide)}`, e.otherSide && `反対側に${signed(e.otherSide)}`].filter(Boolean).join('、')}`] : []),
    ...(e.firstMeet ? [`初めての対戦は制球とキレ${signed(e.firstMeet)}、2度目は${signed(e.secondMeet)}`] : []),
    [e.quickSec && '盗塁されやすい', e.stamina < 1 && '疲れにくい', e.injury < 1 && 'けがをしにくい'].filter(Boolean).join('・'),
  ];
}

// ---------------------------------------------------------------------------
// フォームの変更
// ---------------------------------------------------------------------------
/** 投げ方を変えたときに下がる、能力の「投球フォーム」。練習で取り戻せる（伸びの限界は下げない） */
export const FORM_CHANGE_COST = 5;
/** 投げ方が変わるか。オーバースローの2つの型どうしは、足の上げ方だけの違いなので変わらない */
export const changesThrow = (from: PitchingFormId, to: PitchingFormId): boolean => FORM_EFFECTS[from] !== FORM_EFFECTS[to];
/** 投げ方を変えたあとの、能力の「投球フォーム」を反映する */
export function payFormChange(p: Pick<Player, 'abilities'>): void {
  p.abilities.form = clamp(p.abilities.form - FORM_CHANGE_COST, Math.min(1, p.abilities.form), 100);
}
