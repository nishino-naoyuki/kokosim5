import { allSchools, findSchool, originalOf, type SchoolEntry } from './schools';
import type { UniformDesign } from './types';

/**
 * 学校の校名とユニフォームの直し。端末に1つだけ持ち、どのセーブデータでも同じ直しを使う。
 * 学校データ（schoolData.ts）は変えず、読み込んだ一覧の上に重ねる。学校の番号（id）は変わらないので、強さや組み合わせには影響しない。
 */
export interface SchoolEdit { name?: string; uniform?: UniformDesign }
const KEY = 'kokosim5.schoolEdits.v1';
export const SCHOOL_NAME_MAX = 12;

let edits: Record<string, SchoolEdit> = {};
/** 端末に残すか。確認用の表示（?debug=）では読み書きしない */
let storing = false;
const listeners: (() => void)[] = [];
/** 直しが変わったときに呼ぶ。校名を写して持っている計算の控えを捨てるのに使う */
export const onSchoolEdit = (fn: () => void): void => { listeners.push(fn); };

const HEX = /^#[0-9a-f]{6}$/i;
const COLOR_KEYS = ['capColor', 'shirtColor', 'underShirtColor', 'pantsColor', 'socksBaseColor', 'numberColor'] as const;
const isUniform = (u: unknown): u is UniformDesign =>
  !!u && typeof (u as UniformDesign).style === 'string' && COLOR_KEYS.every((k) => HEX.test((u as UniformDesign)[k] ?? ''));

/** 一覧の学校に、直しを当てる（直しがなければ元に戻す） */
function apply(s: SchoolEntry): void {
  const [base, e] = [originalOf(s), edits[s.id]];
  s.name = e?.name ?? base.name;
  s.uniform = e?.uniform ?? base.uniform;
}

export function loadSchoolEdits(): void {
  storing = true;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, SchoolEdit>;
    edits = {};
    for (const [id, e] of Object.entries(raw)) {
      const name = typeof e?.name === 'string' ? e.name.trim().slice(0, SCHOOL_NAME_MAX) : '';
      if (name || isUniform(e?.uniform)) edits[id] = { ...(name ? { name } : {}), ...(isUniform(e.uniform) ? { uniform: e.uniform } : {}) };
    }
  } catch {
    edits = {};
  }
  for (const id of Object.keys(edits)) {
    const s = findSchool(id);
    if (s) apply(s);
  }
}

export const schoolEditOf = (id: string): SchoolEdit | undefined => edits[id];
export const isNameEdited = (id: string): boolean => edits[id]?.name !== undefined;

/** 直しを決める。undefined を渡した項目は、元の学校データに戻す。端末に残せなかったら false */
export function setSchoolEdit(id: string, change: SchoolEdit): boolean {
  const s = findSchool(id);
  if (!s) return false;
  const next: SchoolEdit = { ...edits[id], ...change };
  if (next.name === undefined || next.name === originalOf(s).name) delete next.name;
  if (next.uniform === undefined) delete next.uniform;
  if (Object.keys(next).length) edits[id] = next;
  else delete edits[id];
  apply(s);
  for (const fn of listeners) fn();
  if (!storing) return true;
  try {
    localStorage.setItem(KEY, JSON.stringify(edits));
    return true;
  } catch {
    return false;
  }
}

/** 名前を直していない学校の校名。「反転」で入れ替えてよいのは、この名前だけ */
export const masterNames = (): Set<string> => new Set(allSchools().filter((s) => !isNameEdited(s.id)).map((s) => s.name));
