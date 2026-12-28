/**
 * 投球フォームの手直し。
 * 元のフォーム（pitcherMotion のキーポーズ）との差を、コマごと・関節ごとに持つ。差が 0 なら元のフォームのまま。
 * 見た目だけを変えるもので、投球の弾道計算（リリース位置）には使わない。
 *
 * 角度は、骨ごとの座標で X → Z → Y の順に掛ける（Y = 骨を軸にしたひねり）。
 */
import * as THREE from 'three';
import shipped from '../data/pitchFormEdits.json';
import type { PitchingFormType } from './matchPlayers';

/**
 * 関節ごとの値の数。
 * neckBase（首の角度）= [前へ, 投球腕側へ, 上へ cm]、neck = 顔の向き、
 * waist = [傾き X, 向き Y, 傾き Z, 投球腕側へ cm, 上へ cm, 本塁側へ cm]、膝 = [もも X, Y, Z, 膝の曲げ]、ほかの 3 つ組は [X, Y, Z]（度）
 */
export const JOINT_SIZE = {
  neckBase: 3, neck: 3, torso: 3, waist: 6,
  ballShoulder: 3, ballElbow: 1, ballWrist: 3,
  gloveShoulder: 3, gloveElbow: 1, gloveWrist: 3,
  pivotKnee: 4, pivotAnkle: 3,
  strideKnee: 4, strideAnkle: 3,
} as const;
export type JointId = keyof typeof JOINT_SIZE;
export const JOINT_IDS = Object.keys(JOINT_SIZE) as JointId[];

export type JointValues = Partial<Record<JointId, number[]>>;
export interface FormFrame { t: number; joints: JointValues }
export type FormEdits = Partial<Record<PitchingFormType, FormFrame[]>>;

export const PITCHING_FORMS: PitchingFormType[] = ['OVERHAND_HIGH', 'OVERHAND_LOW', 'THREE_QUARTERS', 'SIDEARM', 'SUBMARINE'];
export const FORM_EDIT_KEY = 'kokosim5-pitch-form-edits';
const SAME_T = 5e-4;

/** 読み込んだものを確かめ、使える値だけにする */
export function cleanFormEdits(raw: unknown): FormEdits {
  const out: FormEdits = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const form of PITCHING_FORMS) {
    const list = (raw as Record<string, unknown>)[form];
    if (!Array.isArray(list)) continue;
    const frames: FormFrame[] = [];
    for (const f of list as Partial<FormFrame>[]) {
      if (!f || typeof f.t !== 'number' || !(f.t >= 0 && f.t <= 1)) continue;
      if (frames.some((g) => Math.abs(g.t - f.t!) < SAME_T)) continue;
      const joints: JointValues = {};
      for (const id of JOINT_IDS) {
        const v = f.joints?.[id];
        if (!Array.isArray(v) || v.length !== JOINT_SIZE[id] || !v.every((n) => Number.isFinite(n))) continue;
        if (v.some((n) => n !== 0)) joints[id] = v.map((n) => Math.max(-180, Math.min(180, n)));
      }
      frames.push({ t: f.t, joints });
    }
    if (frames.length) out[form] = frames.sort((a, b) => a.t - b.t);
  }
  return out;
}

/** 取り消した以前の基準（投げ終わりに顔が横を向く）。ブラウザに残っていたら、同じ値の「顔の向き」だけを外す */
const RETIRED_NECK: readonly [t: number, neck: string][] = [
  [0.63, '-36,-44,0'], [0.68, '-43,-62,-36'], [0.74, '-47,90,0'], [0.8, '-44,90,-10'], [0.88, '-33,90,0'], [0.945, '-38,90,0'], [1, '-33,90,0'],
];
export function dropRetiredNeck(e: FormEdits): FormEdits {
  const { OVERHAND_HIGH: high, ...rest } = e;
  const frames = high?.flatMap((f) => {
    if (!RETIRED_NECK.some(([t, neck]) => Math.abs(t - f.t) < SAME_T && f.joints.neck?.join() === neck)) return [f];
    const joints = { ...f.joints };
    delete joints.neck;
    return Object.keys(joints).length ? [{ t: f.t, joints }] : [];
  });
  return frames?.length ? { ...rest, OVERHAND_HIGH: frames } : rest;
}

function load(): FormEdits {
  try {
    const saved = typeof window === 'undefined' ? null : localStorage.getItem(FORM_EDIT_KEY);
    if (saved) return dropRetiredNeck(cleanFormEdits(JSON.parse(saved)));
  } catch {
    // 保存場所が使えない・壊れているときは、ゲームに入っている分を使う
  }
  return cleanFormEdits(shipped);
}

interface EditTrack { ms: number[]; values: number[][]; slopes: number[][] }
let edits = load();
const tracks = new Map<PitchingFormType, EditTrack | null>();

export const getFormEdits = (): FormEdits => edits;
export function setFormEdits(next: FormEdits): void {
  edits = next;
  tracks.clear();
}
export function saveFormEdits(): void {
  localStorage.setItem(FORM_EDIT_KEY, JSON.stringify(cleanFormEdits(edits)));
}
// 編集画面で保存したら、開いたままの試合画面にもすぐ反映する
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (e) => {
    if (e.key === FORM_EDIT_KEY) setFormEdits(load());
  });
}

export const jointsToVector = (j: JointValues): number[] => JOINT_IDS.flatMap((id) => j[id] ?? new Array<number>(JOINT_SIZE[id]).fill(0));
export function vectorToJoints(v: number[]): Record<JointId, number[]> {
  let o = 0;
  return Object.fromEntries(JOINT_IDS.map((id) => [id, v.slice(o, (o += JOINT_SIZE[id]))])) as Record<JointId, number[]>;
}

/** 選手ごとの直しの補間 */
const ownTracks = new WeakMap<FormFrame[], EditTrack | null>();

function buildTrack(frames: FormFrame[] | undefined, phaseMs: [number, number][], toMs: (t: number) => number): EditTrack | null {
  if (!frames?.some((f) => Object.keys(f.joints).length)) return null;
  const ts = phaseMs.map(([t]) => t);
  for (const f of frames) if (!ts.some((t) => Math.abs(t - f.t) < SAME_T)) ts.push(f.t);
  ts.sort((a, b) => a - b);
  const ms = ts.map(toMs);
  const values = ts.map((t) => jointsToVector(frames.find((f) => Math.abs(f.t - t) < SAME_T)?.joints ?? {}));
  // 直していないコマへ行き過ぎないよう、単調な 3 次補間にする
  const slopes = values.map((v) => v.map(() => 0));
  for (let i = 1; i < ts.length - 1; i++) {
    const h0 = ms[i] - ms[i - 1];
    const h1 = ms[i + 1] - ms[i];
    for (let c = 0; c < values[0].length; c++) {
      const d0 = (values[i][c] - values[i - 1][c]) / h0;
      const d1 = (values[i + 1][c] - values[i][c]) / h1;
      if (d0 * d1 <= 0) continue;
      const w0 = 2 * h1 + h0;
      const w1 = h1 + 2 * h0;
      slopes[i][c] = (w0 + w1) / (w0 / d0 + w1 / d1);
    }
  }
  return { ms, values, slopes };
}

/** 位相 t での差。手直しのないフォームは null。own を渡すと、型ごとの直しの代わりに使う */
export function sampleFormEdit(
  form: PitchingFormType,
  t: number,
  phaseMs: [number, number][],
  toMs: (t: number) => number,
  own?: FormFrame[],
): Record<JointId, number[]> | null {
  let track = own ? ownTracks.get(own) : tracks.get(form);
  if (track === undefined) {
    track = buildTrack(own ?? edits[form], phaseMs, toMs);
    if (own) ownTracks.set(own, track);
    else tracks.set(form, track);
  }
  if (!track) return null;
  const { ms, values, slopes } = track;
  const x = toMs(t);
  let i = 0;
  while (i < ms.length - 2 && x > ms[i + 1]) i++;
  const h = ms[i + 1] - ms[i];
  const s = Math.max(0, Math.min(1, (x - ms[i]) / h));
  const s2 = s * s;
  const s3 = s2 * s;
  return vectorToJoints(values[i].map((v0, c) =>
    (2 * s3 - 3 * s2 + 1) * v0 + (s3 - 2 * s2 + s) * h * slopes[i][c]
    + (3 * s2 - 2 * s3) * values[i + 1][c] + (s3 - s2) * h * slopes[i + 1][c]));
}

const _e = new THREE.Euler();
/** 度の [X, Y, Z] → 骨に掛ける回転 */
export function editQuat(v: number[]): THREE.Quaternion {
  const k = Math.PI / 180;
  return new THREE.Quaternion().setFromEuler(_e.set(v[0] * k, v[1] * k, v[2] * k, 'XZY'));
}
export function editAngles(q: THREE.Quaternion): number[] {
  _e.setFromQuaternion(q, 'XZY');
  return [_e.x, _e.y, _e.z].map((r) => (r * 180) / Math.PI);
}
