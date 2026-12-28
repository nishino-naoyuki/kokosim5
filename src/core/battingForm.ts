/** 打撃フォームの種類と、選手への割り当て */
import { hash32 } from './hash';

export const NORMAL_BATTING_FORMS = ['STANDARD', 'HIGH_LEG', 'TOE_TAP', 'SLIDE_STEP', 'OPEN', 'SKY_POINT', 'WHIRL'] as const;
export const SPECIAL_BATTING_FORMS = [
  'FLAMINGO', 'PRIEST', 'FACING', 'WIDE_KNEES', 'AXE', 'NOODLE', 'CROUCH', 'KNEELING',
] as const;
export type BattingFormId = (typeof NORMAL_BATTING_FORMS)[number] | (typeof SPECIAL_BATTING_FORMS)[number];
export const BATTING_FORMS: readonly BattingFormId[] = [...NORMAL_BATTING_FORMS, ...SPECIAL_BATTING_FORMS];

export const BATTING_FORM_NAMES: Record<BattingFormId, string> = {
  STANDARD: '標準', HIGH_LEG: '足を高く上げる', TOE_TAP: 'ノーステップ', SLIDE_STEP: 'すり足', OPEN: 'オープンスタンス',
  FLAMINGO: '一本足', PRIEST: '神主', FACING: '正面向き', WIDE_KNEES: 'ガニ股', SKY_POINT: '天つき',
  AXE: 'まさかり', NOODLE: 'こんにゃく', CROUCH: '前かがみ', KNEELING: '片ひざ', WHIRL: '大回し',
};

/** 特殊フォームのどれかになる割合（およそ 100 人に 1 人） */
export const SPECIAL_BATTING_FORM_ODDS = 100;
/** あとから普通の型に加えた数。加える前からいる選手の型がなるべく変わらないよう、先にこの型になるかを決める */
const ADDED_NORMAL = 2;
export const isSpecialBattingForm = (form: BattingFormId): boolean => (SPECIAL_BATTING_FORMS as readonly string[]).includes(form);

/** 選手の番号から決める。同じ選手はいつも同じフォームになる（保存はしない） */
export function battingFormOf(seed: string): BattingFormId {
  const n = hash32(`batting-special:${seed}`);
  if (n % SPECIAL_BATTING_FORM_ODDS === 0) {
    return SPECIAL_BATTING_FORMS[Math.floor(n / SPECIAL_BATTING_FORM_ODDS) % SPECIAL_BATTING_FORMS.length];
  }
  const first = NORMAL_BATTING_FORMS.length - ADDED_NORMAL;
  const added = hash32(`batting-added:${seed}`) % NORMAL_BATTING_FORMS.length;
  return NORMAL_BATTING_FORMS[added < ADDED_NORMAL ? first + added : hash32(`batting-form:${seed}`) % first];
}
