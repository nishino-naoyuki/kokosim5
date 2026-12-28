/**
 * 打撃フォームの手直し。
 * 元のフォーム（battingMotion のキーポーズ）との差を、コマごと・関節ごとに持つ。差が 0 なら元のフォームのまま。
 * 見た目だけを変えるもので、打球や当たり外れの計算には使わない。
 */
import shipped from '../data/battingFormEdits.json';
import { BATTING_FORMS, type BattingFormId } from '../core/battingForm';

/**
 * 関節ごとの値の数（位置は cm、向きは度）。
 * waist = [投手側へ, 上へ, ベース側へ, 投手へ向く]、torso = [投手へ向く, 投手側へ傾く, ベース側へ傾く]、neck（顔の向き）= [投手へ向く, 下を向く]、neckBase（首の角度）= [ベース側へ, 投手側へ, 上へ cm]、
 * hands = 胸から見た両手 [投手側へ, 上へ, 前へ]、bat = [方位, 仰角]、
 * 肘・膝 = 張り出す向き、足首 = [投手側へ, 上へ, ベース側へ, つま先を投手へ, かかとを上げる]
 */
export const BATTING_JOINT_SIZE = {
  neckBase: 3, neck: 2, torso: 3, waist: 4, hands: 3, bat: 2,
  frontElbow: 1, rearElbow: 1, frontKnee: 1, rearKnee: 1, frontAnkle: 5, rearAnkle: 5,
} as const;
export type BattingJointId = keyof typeof BATTING_JOINT_SIZE;
export const BATTING_JOINT_IDS = Object.keys(BATTING_JOINT_SIZE) as BattingJointId[];

export type BattingEditValues = Record<BattingJointId, number[]>;
/** t はコマの番号（0〜95） */
export interface BattingFormFrame { t: number; joints: Partial<BattingEditValues> }
export type BattingEdits = Partial<Record<BattingFormId, BattingFormFrame[]>>;

export const BATTING_EDIT_KEY = 'kokosim5-batting-form-edits';
/** 編集画面に並べるコマ */
export const BATTING_EDIT_FRAMES = [0, 7, 14, 21, 28, 35, 41, 46, 52, 60, 68, 74, 80, 83, 87, 91, 95];

/** 読み込んだものを確かめ、使える値だけにする */
export function cleanBattingEdits(raw: unknown): BattingEdits {
  const out: BattingEdits = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const form of BATTING_FORMS) {
    const list = (raw as Record<string, unknown>)[form];
    if (!Array.isArray(list)) continue;
    const frames: BattingFormFrame[] = [];
    for (const k of list as Partial<BattingFormFrame>[]) {
      if (!k || typeof k.t !== 'number' || !Number.isInteger(k.t) || k.t < 0 || k.t > 95 || frames.some((g) => g.t === k.t)) continue;
      const joints: Partial<BattingEditValues> = {};
      for (const id of BATTING_JOINT_IDS) {
        const v = k.joints?.[id];
        if (!Array.isArray(v) || v.length !== BATTING_JOINT_SIZE[id] || !v.every((n) => Number.isFinite(n))) continue;
        if (v.some((n) => n !== 0)) joints[id] = v.map((n) => Math.max(-180, Math.min(180, n)));
      }
      frames.push({ t: k.t, joints });
    }
    if (frames.length) out[form] = frames.sort((a, b) => a.t - b.t);
  }
  return out;
}

function load(): BattingEdits {
  try {
    const saved = typeof window === 'undefined' ? null : localStorage.getItem(BATTING_EDIT_KEY);
    if (saved) return cleanBattingEdits(JSON.parse(saved));
  } catch {
    // 保存場所が使えない・壊れているときは、ゲームに入っている分を使う
  }
  return cleanBattingEdits(shipped);
}

let edits = load();
const listeners: (() => void)[] = [];
export const onBattingEditsChange = (fn: () => void): void => { listeners.push(fn); };
export const getBattingEdits = (): BattingEdits => edits;
export function setBattingEdits(next: BattingEdits): void {
  edits = next;
  tracks.clear();
  for (const fn of listeners) fn();
}
export function saveBattingEdits(): void {
  localStorage.setItem(BATTING_EDIT_KEY, JSON.stringify(cleanBattingEdits(edits)));
}
// 編集画面で保存したら、開いたままの試合画面にもすぐ反映する
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (e) => {
    if (e.key === BATTING_EDIT_KEY) setBattingEdits(load());
  });
}

export const battingJointsToVector = (j: Partial<BattingEditValues>): number[] =>
  BATTING_JOINT_IDS.flatMap((id) => j[id] ?? new Array<number>(BATTING_JOINT_SIZE[id]).fill(0));
export function battingVectorToJoints(v: number[]): BattingEditValues {
  let o = 0;
  return Object.fromEntries(BATTING_JOINT_IDS.map((id) => [id, v.slice(o, (o += BATTING_JOINT_SIZE[id]))])) as BattingEditValues;
}

/** 単調 3 次補間（PCHIP）の傾き。キー間で行き過ぎず、速度も途切れない */
export function monotoneSlopes(xs: number[], ys: number[]): number[] {
  return ys.map((y, i) => {
    if (i === 0 || i === ys.length - 1) return 0;
    const h0 = xs[i] - xs[i - 1];
    const h1 = xs[i + 1] - xs[i];
    const s0 = (y - ys[i - 1]) / h0;
    const s1 = (ys[i + 1] - y) / h1;
    if (s0 * s1 <= 0) return 0;
    const w0 = 2 * h1 + h0;
    const w1 = h1 + 2 * h0;
    return (w0 + w1) / (w0 / s0 + w1 / s1);
  });
}
/** 値の列を、位置 x で滑らかに補間する */
export interface MotionTrack { xs: number[]; ys: number[][]; ms: number[][] }
export function makeTrack(xs: number[], rows: number[][]): MotionTrack {
  const ys = rows[0].map((_, c) => rows.map((r) => r[c]));
  return { xs, ys, ms: ys.map((y) => monotoneSlopes(xs, y)) };
}
export function sampleTrack({ xs, ys, ms }: MotionTrack, x: number): number[] {
  let i = 0;
  while (i < xs.length - 2 && x > xs[i + 1]) i++;
  const h = xs[i + 1] - xs[i];
  const s = Math.max(0, Math.min(1, (x - xs[i]) / h));
  const s2 = s * s;
  const s3 = s2 * s;
  return ys.map((y, c) =>
    (2 * s3 - 3 * s2 + 1) * y[i] + (s3 - 2 * s2 + s) * h * ms[c][i] + (3 * s2 - 2 * s3) * y[i + 1] + (s3 - s2) * h * ms[c][i + 1]);
}

const tracks = new Map<BattingFormId, MotionTrack | null>();
/** 選手ごとの直しの補間 */
const ownTracks = new WeakMap<BattingFormFrame[], MotionTrack | null>();
/** コマ f での差。手直しのないフォームは null。own を渡すと、型ごとの直しの代わりに使う */
export function sampleBattingEdit(form: BattingFormId, f: number, own?: BattingFormFrame[]): BattingEditValues | null {
  let t = own ? ownTracks.get(own) : tracks.get(form);
  if (t === undefined) {
    const list = own ?? edits[form];
    if (list?.some((k) => Object.keys(k.joints).length)) {
      // 直していないコマは元の姿のまま残す
      const xs = [...new Set([...BATTING_EDIT_FRAMES, ...list.map((k) => k.t)])].sort((a, b) => a - b);
      t = makeTrack(xs, xs.map((x) => battingJointsToVector(list.find((k) => k.t === x)?.joints ?? {})));
    } else t = null;
    if (own) ownTracks.set(own, t);
    else tracks.set(form, t);
  }
  return t && battingVectorToJoints(sampleTrack(t, f));
}
