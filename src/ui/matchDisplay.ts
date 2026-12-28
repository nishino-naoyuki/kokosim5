/** 試合画面に出す文字の設定。「システム」の「表示」で選び、この端末に残す */
export type CallSize = 'S' | 'M' | 'L';
export type CallPlace = 'TOP' | 'LEFT' | 'RIGHT' | 'BOTTOM';

export interface MatchDisplay {
  /** ストライク・ボール・ファウル・三振・四死球 */
  pitchCalls: boolean;
  /** アウト・セーフ */
  playCalls: boolean;
  /** ホームランの大きな文字 */
  homerun: boolean;
  /** 点が入ったときの得点 */
  score: boolean;
  /** 打ったときの、球種・打球の速さ・角度 */
  tracking: boolean;
  size: CallSize;
  place: CallPlace;
}

export const DEFAULT_DISPLAY: Readonly<MatchDisplay> = {
  pitchCalls: true, playCalls: true, homerun: true, score: true, tracking: false, size: 'S', place: 'TOP',
};
export const SIZES: readonly [CallSize, string][] = [['S', '小'], ['M', '中'], ['L', '大']];
export const PLACES: readonly [CallPlace, string][] = [['TOP', '上'], ['LEFT', '左'], ['RIGHT', '右'], ['BOTTOM', '下']];
export type DisplaySwitch = 'pitchCalls' | 'playCalls' | 'homerun' | 'score' | 'tracking';
export const SWITCHES: readonly [DisplaySwitch, string, string][] = [
  ['pitchCalls', '投球の判定', 'ストライク・ボール・ファウル・三振・四死球'],
  ['playCalls', 'アウト・セーフ', '打球や盗塁の判定'],
  ['homerun', 'ホームランの文字', 'スタンドに入った瞬間に、中央へ大きく出す'],
  ['score', '得点の表示', '点が入ったときに、画面の下へ出す'],
  ['tracking', '打球データ', '球種・球速・打球の速さと角度。ホームランは、いつも左下に小さく出る'],
];

const KEY = 'kokosim5.display.v1';

/** 保存してある設定を読む。知らない値は既定に戻す */
export function parseDisplay(text: string | null): MatchDisplay {
  let v: Partial<Record<keyof MatchDisplay, unknown>> = {};
  try {
    v = (JSON.parse(text ?? '{}') as typeof v | null) ?? {};
  } catch {
    // 壊れた設定は使わない
  }
  const out: MatchDisplay = { ...DEFAULT_DISPLAY };
  for (const [k] of SWITCHES) if (typeof v[k] === 'boolean') out[k] = v[k];
  out.size = SIZES.find(([k]) => k === v.size)?.[0] ?? out.size;
  out.place = PLACES.find(([k]) => k === v.place)?.[0] ?? out.place;
  return out;
}

const read = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
let current = parseDisplay(typeof localStorage === 'undefined' ? null : read());
export const matchDisplay = (): Readonly<MatchDisplay> => current;

export function setMatchDisplay(next: Partial<MatchDisplay>): void {
  current = { ...current, ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // 保存できない環境では、その場の設定だけ使う
  }
}
