/** 打撃フォームの編集で、関節をつかんで動かした先から値を求める。座標は右打者のローカル系（battingMotion と同じ） */
import * as THREE from 'three';
import type { BattingFormId } from '../core/battingForm';
import type { BattingEditValues, BattingJointId } from '../render/battingFormEdit';
import { solveBattingFrame, type V3 } from '../render/battingMotion';
import { NECK_TILT_MAX } from '../render/neckTilt';
import { solveDrag } from './solveDrag';

const v = (a: V3) => new THREE.Vector3(...a);
const DEG = 180 / Math.PI;
const round = (n: number[]) => n.map((x) => Math.round(x * 100) / 100 || 0);
const wrap = (deg: number) => ((deg + 540) % 360) - 180;

/** つかむ点の位置 */
export function battingHandles(form: BattingFormId, t: number, edit: BattingEditValues | null): Record<BattingJointId, THREE.Vector3> {
  const { joints: j, rot } = solveBattingFrame(form, t, edit);
  const yaw = rot.head_yaw / DEG;
  const pitch = rot.head_pitch / DEG;
  const face = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  return {
    neckBase: v(j.head),
    neck: v(j.head).addScaledVector(face, 0.16),
    torso: v(j.shoulder_L).add(v(j.shoulder_R)).multiplyScalar(0.5),
    waist: v(j.pelvis),
    hands: v(j.grip),
    bat: v(j.bat_tip),
    frontElbow: v(j.elbow_L), rearElbow: v(j.elbow_R),
    frontKnee: v(j.knee_L), rearKnee: v(j.knee_R),
    frontAnkle: v(j.ankle_L), rearAnkle: v(j.ankle_R),
  };
}

export function dragBatting(form: BattingFormId, t: number, base: BattingEditValues, id: BattingJointId, target: THREE.Vector3): Partial<BattingEditValues> {
  const { joints: j, chest } = solveBattingFrame(form, t, base);
  const from = battingHandles(form, t, base)[id];
  const d = target.clone().sub(from);
  const now = base[id];
  const cm = d.toArray().map((n) => n * 100);
  if (id === 'waist') return { waist: round([now[0] + cm[0], now[1] + cm[1], now[2] + cm[2], now[3]]) };
  if (id === 'neckBase') {
    const at = (n: number[]) => battingHandles(form, t, { ...base, neckBase: n }).neckBase;
    return { neckBase: solveDrag(at, now, [0, 1], target, NECK_TILT_MAX) };
  }
  if (id === 'hands') {
    const local = [chest.x, chest.y, chest.z].map((axis) => d.dot(v(axis)) * 100);
    return { hands: round(now.map((n, i) => n + local[i])) };
  }
  if (id === 'frontAnkle' || id === 'rearAnkle') return { [id]: round(now.map((n, i) => n + (cm[i] ?? 0))) };
  if (id === 'torso') {
    // 背骨を、腰から肩へ向かう向きに合わせる
    const slope = (p: THREE.Vector3) => { const s = p.clone().sub(v(j.pelvis)); s.y = Math.max(0.08, s.y); return [s.x / s.y, s.z / s.y]; };
    const [a, b] = [slope(from), slope(target)];
    return { torso: round([now[0], ...[0, 1].map((i) => Math.atan(Math.tan(now[i + 1] / DEG) + b[i] - a[i]) * DEG)]) };
  }
  if (id === 'neck' || id === 'bat') {
    const root = v(id === 'neck' ? j.head : j.grip);
    const angles = (p: THREE.Vector3) => { const s = p.clone().sub(root).normalize(); return [Math.atan2(s.x, s.z) * DEG, Math.asin(s.y) * DEG]; };
    const [a, b] = [angles(from), angles(target)];
    return { [id]: round([now[0] + wrap(b[0] - a[0]), now[1] + (b[1] - a[1]) * (id === 'neck' ? -1 : 1)]) };
  }
  // ひじ・ひざは、付け根と先を結ぶ線のまわりに回す
  const [root, end] = {
    frontElbow: [j.shoulder_L, j.wrist_L], rearElbow: [j.shoulder_R, j.wrist_R],
    frontKnee: [j.hip_L, j.ankle_L], rearKnee: [j.hip_R, j.ankle_R],
  }[id].map(v);
  const axis = end.sub(root).normalize();
  const flat = (p: THREE.Vector3) => p.clone().sub(root).projectOnPlane(axis);
  const [a, b] = [flat(from), flat(target)];
  if (b.length() < 0.02) return {};
  return { [id]: round([wrap(now[0] + Math.atan2(a.clone().cross(b).dot(axis), a.dot(b)) * DEG)]) };
}
