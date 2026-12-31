/**
 * 走塁フォームの手直し。
 * 元の姿勢（batterRig の computePosture）との差を、姿勢ごと・コマごと・関節ごとに持つ。差が無ければ元の姿勢のまま。
 * 見た目だけを変えるもので、走る速さや判定には使わない。
 */
import * as THREE from 'three';
import shipped from '../data/runnerFormEdits.json';
import type { BodyPose } from './batterRig';
import { makeTrack, sampleTrack, type MotionTrack } from './battingFormEdit';
import { keepGaze, neckTilt } from './neckTilt';
import type { RunnerPosture } from './playDirector';

/** LEAD は横歩きと共通 */
export const RUNNER_FORMS = ['RUN', 'SLIDE', 'LEAD', 'TAG_UP', 'STAND'] as const;
export type RunnerFormId = (typeof RUNNER_FORMS)[number];
export const RUNNER_FORM_NAMES: Record<RunnerFormId, string> = {
  RUN: '走る', SLIDE: '滑り込み', LEAD: 'リード・横歩き', TAG_UP: 'タッチアップの構え', STAND: '塁上で立つ',
};
export const runnerFormOf = (p: RunnerPosture): RunnerFormId | null => (p === 'BATTING' || p === 'CHEER' || p === 'HEAD_SLIDE' ? null : p === 'SHUFFLE' ? 'LEAD' : p);

/**
 * 関節ごとの値の数（位置は cm、向きは度）。
 * neckBase（首の角度）= [前へ, 左へ, 上へ cm]、neck（顔の向き）= [左を向く, 下を向く]、torso = [左へ回す, 右へ傾く, 前へ倒す]、waist = [左へ, 上へ, 前へ]、
 * 手 = [外へ, 上へ, 前へ]、肘・膝 = 外へ張り出す向き、足首 = [外へ, 上へ, 前へ, つま先を外へ, かかとを上げる]
 */
export const RUNNER_JOINT_SIZE = {
  neckBase: 3, neck: 2, torso: 3, waist: 3, rightHand: 3, rightElbow: 1, leftHand: 3, leftElbow: 1, rightKnee: 1, rightAnkle: 5, leftKnee: 1, leftAnkle: 5,
} as const;
export type RunnerJointId = keyof typeof RUNNER_JOINT_SIZE;
export const RUNNER_JOINT_IDS = Object.keys(RUNNER_JOINT_SIZE) as RunnerJointId[];
export type RunnerEditValues = Record<RunnerJointId, number[]>;
/** t は、RUN が足の1周期の中の位置、SLIDE が滑り込みの進み具合。ほかは 0 だけ */
export interface RunnerFormFrame { t: number; joints: Partial<RunnerEditValues> }
export type RunnerEdits = Partial<Record<RunnerFormId, RunnerFormFrame[]>>;

export const RUNNER_EDIT_KEY = 'kokosim5-runner-form-edits';
/** 編集画面に並べるコマ。RUN は左足の着地から右足の着地までの半分で、残りの半分は左右を入れ替えて使う */
export const RUNNER_EDIT_FRAMES: Record<RunnerFormId, number[]> = {
  RUN: [0, 0.1, 0.2, 0.3, 0.4], SLIDE: [0, 0.17, 0.34, 0.5, 0.75, 1], LEAD: [0], TAG_UP: [0], STAND: [0],
};
/** コマを置ける位置か */
export const canPlaceRunnerFrame = (form: RunnerFormId, t: number): boolean =>
  form === 'RUN' ? t >= 0 && t < 0.5 : form === 'SLIDE' ? t >= 0 && t <= 1 : t === 0;

/** 読み込んだものを確かめ、使える値だけにする */
export function cleanRunnerEdits(raw: unknown): RunnerEdits {
  const out: RunnerEdits = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const form of RUNNER_FORMS) {
    const list = (raw as Record<string, unknown>)[form];
    if (!Array.isArray(list)) continue;
    const frames: RunnerFormFrame[] = [];
    for (const k of list as Partial<RunnerFormFrame>[]) {
      if (!k || typeof k.t !== 'number' || !canPlaceRunnerFrame(form, k.t) || frames.some((g) => Math.abs(g.t - k.t!) < 1e-3)) continue;
      const joints: Partial<RunnerEditValues> = {};
      for (const id of RUNNER_JOINT_IDS) {
        const v = k.joints?.[id];
        if (!Array.isArray(v) || v.length !== RUNNER_JOINT_SIZE[id] || !v.every((n) => Number.isFinite(n))) continue;
        if (v.some((n) => n !== 0)) joints[id] = v.map((n) => Math.max(-180, Math.min(180, n)));
      }
      frames.push({ t: k.t, joints });
    }
    if (frames.length) out[form] = frames.sort((a, b) => a.t - b.t);
  }
  return out;
}

function load(): RunnerEdits {
  try {
    const saved = typeof window === 'undefined' ? null : localStorage.getItem(RUNNER_EDIT_KEY);
    if (saved) return cleanRunnerEdits(JSON.parse(saved));
  } catch {
    // 保存場所が使えない・壊れているときは、ゲームに入っている分を使う
  }
  return cleanRunnerEdits(shipped);
}

let edits = load();
export const getRunnerEdits = (): RunnerEdits => edits;
export function setRunnerEdits(next: RunnerEdits): void {
  edits = next;
  tracks.clear();
}
export function saveRunnerEdits(): void {
  localStorage.setItem(RUNNER_EDIT_KEY, JSON.stringify(cleanRunnerEdits(edits)));
}
// 編集画面で保存したら、開いたままの試合画面にもすぐ反映する
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (e) => {
    if (e.key === RUNNER_EDIT_KEY) setRunnerEdits(load());
  });
}

const toVector = (j: Partial<RunnerEditValues>): number[] => RUNNER_JOINT_IDS.flatMap((id) => j[id] ?? new Array<number>(RUNNER_JOINT_SIZE[id]).fill(0));
function toJoints(v: number[]): RunnerEditValues {
  let o = 0;
  return Object.fromEntries(RUNNER_JOINT_IDS.map((id) => [id, v.slice(o, (o += RUNNER_JOINT_SIZE[id]))])) as RunnerEditValues;
}
/** 左右を入れ替える。手足の値は「外へ」が正なので、そのまま入れ替えられる */
export function mirrorRunnerEdit(j: Partial<RunnerEditValues>): Partial<RunnerEditValues> {
  const out: Partial<RunnerEditValues> = {};
  for (const id of RUNNER_JOINT_IDS) {
    const v = j[id];
    if (!v) continue;
    if (id === 'neckBase') out.neckBase = [v[0], -v[1], v[2]];
    else if (id === 'neck') out.neck = [-v[0], v[1]];
    else if (id === 'torso') out.torso = [-v[0], -v[1], v[2]];
    else if (id === 'waist') out.waist = [-v[0], v[1], v[2]];
    else out[(id.startsWith('left') ? id.replace('left', 'right') : id.replace('right', 'left')) as RunnerJointId] = [...v];
  }
  return out;
}

const tracks = new Map<RunnerFormId, MotionTrack | null>();
/** 位置 t での差。手直しのない姿勢は null */
export function sampleRunnerEdit(form: RunnerFormId, t: number): RunnerEditValues | null {
  let track = tracks.get(form);
  if (track === undefined) {
    const list = edits[form];
    track = null;
    if (list?.some((k) => Object.keys(k.joints).length)) {
      // 直していないコマは元の姿のまま残す
      const xs = [...new Set([...RUNNER_EDIT_FRAMES[form], ...list.map((k) => k.t)])].sort((a, b) => a - b);
      const at = (x: number) => list.find((k) => Math.abs(k.t - x) < 1e-3)?.joints ?? {};
      if (form === 'RUN') {
        // 前後の周期もつなげて、足が1周しても途切れないようにする
        const halves = [-0.5, 0, 0.5, 1];
        track = makeTrack(halves.flatMap((h) => xs.map((x) => x + h)), halves.flatMap((h) => xs.map((x) => toVector(h === 0 || h === 1 ? at(x) : mirrorRunnerEdit(at(x))))));
      } else if (form === 'SLIDE') track = makeTrack(xs, xs.map((x) => toVector(at(x))));
      else track = makeTrack([0, 1], [toVector(at(0)), toVector(at(0))]);
    }
    tracks.set(form, track);
  }
  return track && toJoints(sampleTrack(track, form === 'RUN' ? ((t % 1) + 1) % 1 : t));
}

const RAD = Math.PI / 180;
/** 胴の中心から首の付け根までの高さ (m)。打者・走者のリグ（batterRig）と同じ */
export const NECK_ROOT_Y = 0.29;
type Limb = 'rightHand' | 'leftHand' | 'rightAnkle' | 'leftAnkle';
const LIMB_NAMES: Record<Limb, string> = { rightHand: '右の腕', leftHand: '左の腕', rightAnkle: '右の脚', leftAnkle: '左の脚' };

export interface RunnerEditOptions {
  /** 直しの効き具合 0〜1 */
  weight?: number;
  /** 足の直しの効き具合（右足, 左足）。地面に着いている足を 0 にして、滑らないようにする */
  feet?: [number, number];
  /** 伸びきって届かない手足の名前を入れる */
  stretched?: string[];
}

/** 姿勢に直しを加える。骨の長さは変わらない。座標は体の足元が原点で、+Z が正面、+X が左 */
export function applyRunnerEdit(base: BodyPose, edit: RunnerEditValues | null, opt: RunnerEditOptions = {}): BodyPose {
  const w = opt.weight ?? 1;
  if (!edit || w <= 0) return base;
  const v = Object.fromEntries(RUNNER_JOINT_IDS.map((id) => [id, edit[id].map((n) => n * w)])) as RunnerEditValues;
  const used = (id: RunnerJointId) => v[id].some((n) => Math.abs(n) > 1e-6);
  if (!RUNNER_JOINT_IDS.some(used)) return base;

  const from = (k: keyof BodyPose['pos']) => new THREE.Vector3(...base.pos[k]);
  const p = Object.fromEntries(Object.keys(base.pos).map((k) => [k, from(k as keyof BodyPose['pos'])])) as Record<keyof BodyPose['pos'], THREE.Vector3>;
  const rot = Object.fromEntries(Object.entries(base.rot).map(([k, q]) => [k, q.clone()])) as BodyPose['rot'];
  const turn = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x * RAD, y * RAD, z * RAD, 'YXZ'));

  const upper = ['torso', 'head', 'rSh', 'rEl', 'rWr', 'lSh', 'lEl', 'lWr'] as const;
  if (used('waist')) {
    const d = new THREE.Vector3(...v.waist).multiplyScalar(0.01);
    for (const k of ['pelvis', 'rHip', 'lHip', ...upper] as const) p[k].add(d);
  }
  if (used('torso')) {
    const q = turn(v.torso[2], v.torso[0], v.torso[1]);
    for (const k of upper) p[k].sub(p.pelvis).applyQuaternion(q).add(p.pelvis);
    rot.torso.premultiply(q);
    rot.head.premultiply(q);
  }
  const tilt = neckTilt(v.neckBase);
  if (tilt) {
    // 首の付け根（胴の座標で真ん中の少し上）から傾ける
    const root = new THREE.Vector3(0, NECK_ROOT_Y, 0).applyQuaternion(rot.torso).add(p.torso);
    const turnQ = rot.torso.clone().multiply(tilt.q).multiply(rot.torso.clone().invert());
    const neck = p.head.clone().sub(root).applyQuaternion(turnQ);
    p.head.copy(root).add(neck.setLength(neck.length() + tilt.up));
    rot.head.copy(keepGaze(rot.head, turnQ));
  }
  if (used('neck')) rot.head.multiply(turn(v.neck[1], v.neck[0], 0));

  const limb = (id: Limb, bendId: RunnerJointId, side: 1 | -1, keys: ['rSh' | 'lSh' | 'rHip' | 'lHip', 'rEl' | 'lEl' | 'rKnee' | 'lKnee', 'rWr' | 'lWr' | 'rAnkle' | 'lAnkle'], k: number) => {
    const [root, mid, end] = keys.map((n) => p[n]);
    const [root0, mid0, end0] = keys.map(from);
    const isArm = id.endsWith('Hand');
    if (!used(id) && !used(bendId) && !used('waist') && !(isArm && used('torso'))) return;
    const [l1, l2] = [root0.distanceTo(mid0), mid0.distanceTo(end0)];
    // 曲がる向きは、今の形のものを引きつぐ
    const pole = mid.clone().sub(root);
    if (!isArm) pole.copy(mid0).sub(root0);
    const line = isArm ? end.clone().sub(root).normalize() : end0.clone().sub(root0).normalize();
    pole.projectOnPlane(line);
    const [out, up, ahead] = v[id];
    const lowest = Math.min(end.y, 0.05);
    end.add(new THREE.Vector3(out * side, up, ahead).multiplyScalar(0.01 * k));
    if (!isArm) end.y = Math.max(lowest, end.y);
    const axis = end.clone().sub(root);
    const reach = l1 + l2 - 0.002;
    if (axis.length() > reach) {
      if (axis.length() > reach + 0.01) opt.stretched?.push(LIMB_NAMES[id]);
      axis.setLength(reach);
      end.copy(root).add(axis);
    }
    const least = Math.abs(l1 - l2) + 0.06;
    if (axis.length() < least) {
      if (axis.length() < 1e-4) axis.set(0, -1, 0);
      axis.setLength(least);
      end.copy(root).add(axis);
    }
    const d = axis.length();
    axis.divideScalar(d);
    pole.projectOnPlane(axis);
    if (pole.length() < 0.004) pole.set(0, 0, isArm ? -1 : 1).projectOnPlane(axis);
    if (pole.length() < 1e-4) pole.set(side, 0, 0).projectOnPlane(axis);
    // 腕も脚も、正の値で体の外へ張り出す（ひじは後ろ、ひざは前へ曲がっているので、回す向きが逆になる）
    pole.normalize().applyAxisAngle(axis, v[bendId][0] * RAD * side * (isArm ? 1 : -1));
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    mid.copy(root).addScaledVector(axis, a).addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - a * a)));
  };
  const [fr, fl] = opt.feet ?? [1, 1];
  limb('rightHand', 'rightElbow', -1, ['rSh', 'rEl', 'rWr'], 1);
  limb('leftHand', 'leftElbow', 1, ['lSh', 'lEl', 'lWr'], 1);
  limb('rightAnkle', 'rightKnee', -1, ['rHip', 'rKnee', 'rAnkle'], fr);
  limb('leftAnkle', 'leftKnee', 1, ['lHip', 'lKnee', 'lAnkle'], fl);

  for (const [id, ankle, cleat, side, k] of [['rightAnkle', 'rAnkle', 'rCleat', -1, fr], ['leftAnkle', 'lAnkle', 'lCleat', 1, fl]] as const) {
    const before = rot[cleat].clone();
    rot[cleat].premultiply(turn(0, v[id][3] * side * k, 0)).multiply(turn(v[id][4] * k, 0, 0));
    const shoe = from(cleat).sub(from(ankle)).applyQuaternion(rot[cleat].clone().multiply(before.invert()));
    const lowest = Math.min(base.pos[cleat][1], 0.042);
    p[cleat].copy(p[ankle]).add(shoe);
    p[cleat].y = Math.max(lowest, p[cleat].y);
  }
  return { pos: Object.fromEntries(Object.entries(p).map(([k, q]) => [k, q.toArray()])) as unknown as BodyPose['pos'], rot, curl: base.curl, neckQ: tilt?.q };
}

/** 走っている足の、直しの効き具合。着いている間は 0 で、浮いている間だけ滑らかに効く */
export function airborneWeight(air: number): number {
  const s = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
  return s(air * 5) * s((1 - air) * 5);
}
/** ゆっくり走るときは、全力疾走に合わせた直しを弱める */
export const runEditWeight = (speedMps: number): number => {
  const c = Math.max(0, Math.min(1, speedMps / 5));
  return c * c * (3 - 2 * c);
};
