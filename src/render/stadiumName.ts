import { STADIUM_LABELS } from '../data/stadiumLabels';

/**
 * 画面に出す球場名。内部の名前（StadiumSpec.name）は、寸法・外観の表とセーブデータの目印なので変えず、出す直前にここで置きかえる。
 * そのため、前のセーブデータの記録も新しい名前で出る。
 * 遊ぶ人が付けた名前は端末に1つだけ持ち、どのセーブデータでも同じ名前を使う（学校の編集と同じ）。
 */
const KEY = 'kokosim5.stadiumNames.v1';
export const STADIUM_NAME_MAX = 18;

let edits: Record<string, string> = {};
/** 端末に残すか。確認用の表示（?debug=）では読み書きしない */
let storing = false;

const clean = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, STADIUM_NAME_MAX) : '');
const known = (name: string): boolean => Object.hasOwn(STADIUM_LABELS, name);

/** はじめから付いている名前。表にない球場（学校のグラウンド・練習用の球場）は、そのまま */
export const defaultStadiumName = (name: string): string => (known(name) ? STADIUM_LABELS[name] : name);
/** 画面に出す名前 */
export const stadiumName = (spec: string | { name: string }): string => {
  const name = typeof spec === 'string' ? spec : spec.name;
  return Object.hasOwn(edits, name) ? edits[name] : defaultStadiumName(name);
};
export const isStadiumRenamed = (name: string): boolean => Object.hasOwn(edits, name);

export function loadStadiumNames(): void {
  storing = true;
  edits = {};
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown> | null;
    for (const [name, v] of Object.entries(raw ?? {})) if (known(name) && clean(v)) edits[name] = clean(v);
  } catch {
    edits = {};
  }
}

/** 名前を変える。undefined・空・はじめの名前なら、元に戻す。端末に残せなかったら false */
export function renameStadium(name: string, label: string | undefined): boolean {
  const next = clean(label);
  if (!known(name)) return false;
  if (!next || next === STADIUM_LABELS[name]) delete edits[name];
  else edits[name] = next;
  if (!storing) return true;
  try {
    localStorage.setItem(KEY, JSON.stringify(edits));
    return true;
  } catch {
    return false;
  }
}
