/**
 * 選手ごとのフォーム。監督が変えていれば Player.forms、変えていなければ生まれつきの型を使う。
 * 見た目だけのもので、球の軌道・打球・判定・能力には使わない。
 */
import { BATTING_FORMS, battingFormOf, type BattingFormId } from '../core/battingForm';
import { naturalPitchingForm } from '../core/pitchingForm';
import type { FormChoice, PlayerForms } from '../core/types';
import { cleanBattingEdits, getBattingEdits, type BattingEdits, type BattingFormFrame } from './battingFormEdit';
import type { PitchingFormType } from './matchPlayers';
import { cleanFormEdits, getFormEdits, PITCHING_FORMS, type FormEdits, type FormFrame } from './pitchFormEdit';

export interface FormOwner { faceSeed: string; forms?: PlayerForms }

export const PITCHING_FORM_NAMES: Record<PitchingFormType, string> = {
  OVERHAND_HIGH: 'オーバースロー（足を高く上げる）', OVERHAND_LOW: 'オーバースロー（すり足）', THREE_QUARTERS: 'スリークォーター',
  SIDEARM: 'サイドスロー', SUBMARINE: 'アンダースロー',
};

/** 使うフォーム。frames が無いときは、型ごとの直し（全選手に共通）に従う */
export interface OwnForm<F, K> { form: F; frames?: K[] }

// 同じ選択からは同じものを返す（コマの計算を使い回せるように）
const pitching = new WeakMap<FormChoice, OwnForm<PitchingFormType, FormFrame>>();
const batting = new WeakMap<FormChoice, OwnForm<BattingFormId, BattingFormFrame>>();

/** 監督が変えた投球フォーム。変えていなければ undefined */
export function ownPitching(p: FormOwner | undefined): OwnForm<PitchingFormType, FormFrame> | undefined {
  const c = p?.forms?.pitching;
  if (!c) return undefined;
  let own = pitching.get(c);
  if (!own) {
    const form = PITCHING_FORMS.find((f) => f === c.form) ?? naturalPitchingForm(p.faceSeed);
    pitching.set(c, (own = { form, frames: cleanFormEdits(c.edits)[form] }));
  }
  return own;
}
/** 監督が変えた打撃フォーム。変えていなければ undefined */
export function ownBatting(p: FormOwner | undefined): OwnForm<BattingFormId, BattingFormFrame> | undefined {
  const c = p?.forms?.batting;
  if (!c) return undefined;
  let own = batting.get(c);
  if (!own) {
    const form = BATTING_FORMS.find((f) => f === c.form) ?? battingFormOf(p.faceSeed);
    batting.set(c, (own = { form, frames: cleanBattingEdits(c.edits)[form] }));
  }
  return own;
}
export const pitchingFormOf = (p: FormOwner): PitchingFormType => ownPitching(p)?.form ?? naturalPitchingForm(p.faceSeed);

// 生まれつきの型。同じ型からは同じものを返す
const natural = Object.fromEntries(PITCHING_FORMS.map((form) => [form, { form }])) as Record<PitchingFormType, OwnForm<PitchingFormType, FormFrame>>;
/** 試合で使う投球フォーム。監督が変えていなければ、生まれつきの型 */
export const shownPitching = (p: FormOwner | undefined): OwnForm<PitchingFormType, FormFrame> | undefined =>
  ownPitching(p) ?? (p?.faceSeed ? natural[naturalPitchingForm(p.faceSeed)] : undefined);
export const currentBattingForm = (p: FormOwner): BattingFormId => ownBatting(p)?.form ?? battingFormOf(p.faceSeed);

/** 監督が選べる打撃の型。特殊な型も、どの選手でも選べる */
export const battingChoices = (): BattingFormId[] => [...BATTING_FORMS];

/** 編集画面に渡す、型ごとの今の直し */
export const pitchingEditsOf = (p: FormOwner): FormEdits => ({ ...getFormEdits(), ...cleanFormEdits(p.forms?.pitching?.edits) });
export const battingEditsOf = (p: FormOwner): BattingEdits => ({ ...getBattingEdits(), ...cleanBattingEdits(p.forms?.batting?.edits) });

/** 生まれつきと違う所だけを残す。全部同じなら undefined */
function choice<F extends string>(form: F, natural: F, edits: FormChoice['edits'], shared: FormChoice['edits']): FormChoice | undefined {
  const own: FormChoice['edits'] = {};
  for (const f of new Set([...Object.keys(edits), ...Object.keys(shared)])) {
    if (JSON.stringify(edits[f]) === JSON.stringify(shared[f])) continue;
    // 共通の直しを取り消したことも残す（コマが 1 つも無いと、共通の直しに戻ってしまう）
    own[f] = edits[f] ?? [{ t: 0, joints: {} }];
  }
  return form === natural && !Object.keys(own).length ? undefined : { form, edits: own };
}
export const pitchingChoice = (p: FormOwner, form: PitchingFormType, edits: FormEdits): FormChoice | undefined =>
  choice(form, naturalPitchingForm(p.faceSeed), cleanFormEdits(edits), getFormEdits());
export const battingChoice = (p: FormOwner, form: BattingFormId, edits: BattingEdits): FormChoice | undefined =>
  choice(form, battingFormOf(p.faceSeed), cleanBattingEdits(edits), getBattingEdits());

/** 選手のフォームを差し替える。choice が undefined なら生まれつきへ戻す */
export function setPlayerForm(p: FormOwner, kind: keyof PlayerForms, next: FormChoice | undefined): void {
  const forms = { ...p.forms, [kind]: next };
  if (!next) delete forms[kind];
  if (Object.keys(forms).length) p.forms = forms;
  else delete p.forms;
}
