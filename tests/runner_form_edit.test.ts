import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { dragRunner, runnerHandle } from '../src/dev/runnerFormEditor';
import type { BodyPose } from '../src/render/batterRig';
import {
  airborneWeight, applyRunnerEdit, cleanRunnerEdits, mirrorRunnerEdit, RUNNER_JOINT_IDS, RUNNER_JOINT_SIZE, sampleRunnerEdit, setRunnerEdits, type RunnerEditValues,
} from '../src/render/runnerFormEdit';

const q = () => new THREE.Quaternion();
const POSE: BodyPose = {
  pos: {
    pelvis: [0, 0.85, 0], torso: [0, 1.05, 0.05], head: [0, 1.5, 0.1],
    rHip: [-0.115, 0.83, 0], rKnee: [-0.12, 0.45, 0.2], rAnkle: [-0.12, 0.06, 0], lHip: [0.115, 0.83, 0], lKnee: [0.12, 0.45, 0.2], lAnkle: [0.12, 0.06, 0],
    rSh: [-0.195, 1.35, 0.05], rEl: [-0.25, 1.1, -0.08], rWr: [-0.22, 1.05, 0.17], lSh: [0.195, 1.35, 0.05], lEl: [0.25, 1.1, -0.08], lWr: [0.22, 1.05, 0.17],
    rCleat: [-0.12, 0.042, 0.05], lCleat: [0.12, 0.042, 0.05],
  },
  rot: { pelvis: q(), torso: q(), head: q(), rCleat: q(), lCleat: q() }, curl: 0,
};
const zero = (over: Partial<RunnerEditValues> = {}) => ({ ...Object.fromEntries(RUNNER_JOINT_IDS.map((id) => [id, new Array(RUNNER_JOINT_SIZE[id]).fill(0)])), ...over }) as RunnerEditValues;
const dist = (p: BodyPose, a: keyof BodyPose['pos'], b: keyof BodyPose['pos']) => Math.hypot(...p.pos[a].map((n, i) => n - p.pos[b][i]));

// 保存した基準のフォームがあっても、ここでは直しの無い状態から始める
beforeEach(() => setRunnerEdits({}));

describe('走塁フォームの直し', () => {
  it('直しが無ければ、元の姿勢をそのまま返す', () => {
    expect(sampleRunnerEdit('RUN', 0.3)).toBeNull();
    expect(applyRunnerEdit(POSE, null)).toBe(POSE);
    expect(applyRunnerEdit(POSE, zero())).toBe(POSE);
  });
  it('大きく直しても、骨の長さは変わらない', () => {
    for (const s of [1, -1]) {
      const p = applyRunnerEdit(POSE, zero({ waist: [5 * s, -12, 8 * s], torso: [20, 15 * s, 25 * s], rightHand: [50 * s, 40, 30], leftHand: [3, -20 * s, 9], rightAnkle: [8, 30, 40 * s, 10, 20], leftKnee: [40 * s], rightElbow: [70 * s] }));
      for (const [a, b] of [['rSh', 'rEl'], ['rEl', 'rWr'], ['lSh', 'lEl'], ['lEl', 'lWr'], ['rHip', 'rKnee'], ['rKnee', 'rAnkle'], ['lHip', 'lKnee'], ['lKnee', 'lAnkle'], ['rSh', 'lSh'], ['pelvis', 'head']] as const) {
        expect(dist(p, a, b), `${a}-${b}`).toBeCloseTo(dist(POSE, a, b), 4);
      }
      expect(p.pos.lAnkle).toEqual(POSE.pos.lAnkle);
    }
  });
  it('地面に着いている足は動かさない', () => {
    expect(airborneWeight(0)).toBe(0);
    expect(airborneWeight(1)).toBe(0);
    expect(airborneWeight(0.5)).toBe(1);
    const p = applyRunnerEdit(POSE, zero({ rightAnkle: [10, 20, 30, 15, 20], leftAnkle: [10, 20, 30, 15, 20] }), { feet: [0, 1] });
    p.pos.rAnkle.forEach((n, i) => expect(n).toBeCloseTo(POSE.pos.rAnkle[i], 6));
    expect(p.pos.lAnkle[1]).toBeGreaterThan(0.2);
  });
  it('走る形は、反対の足の番に左右を入れ替えて使い、1周しても途切れない', () => {
    setRunnerEdits({ RUN: [{ t: 0, joints: { rightHand: [1, 2, 3], torso: [4, 5, 6] } }, { t: 0.2, joints: { leftKnee: [9] } }] });
    expect(sampleRunnerEdit('RUN', 0)!.rightHand).toEqual([1, 2, 3]);
    for (const t of [0, 0.07, 0.2, 0.33, 0.49]) {
      const a = mirrorRunnerEdit(sampleRunnerEdit('RUN', t)!);
      const b = sampleRunnerEdit('RUN', t + 0.5)!;
      for (const id of RUNNER_JOINT_IDS) a[id]!.forEach((n, i) => expect(n).toBeCloseTo(b[id][i], 6));
    }
    sampleRunnerEdit('RUN', 0.9999)!.rightHand.forEach((n, i) => expect(n).toBeCloseTo([1, 2, 3][i], 2));
  });
  it('読み込むとき、使えない値は捨てる', () => {
    expect(cleanRunnerEdits({ RUN: [{ t: 0.7, joints: {} }, { t: 0.1, joints: { neck: [1], waist: [0, 5, 0], torso: ['x', 0, 0] } }], LEAD: [{ t: 0.5, joints: {} }], X: [] }))
      .toEqual({ RUN: [{ t: 0.1, joints: { waist: [0, 5, 0] } }] });
  });
  it('どの関節も、つかんで動かした先へ来る', () => {
    const poseOf = (v: RunnerEditValues) => applyRunnerEdit(POSE, v);
    const goal = zero({ neckBase: [20, -15, 0], neck: [15, 10], torso: [0, 8, 12], waist: [3, -6, 4], rightHand: [6, 8, -5], leftHand: [-4, 9, 6], rightElbow: [30], leftElbow: [-25], rightKnee: [20], leftKnee: [-15], rightAnkle: [4, 12, 9, 0, 0], leftAnkle: [-3, 8, -9, 0, 0] });
    for (const id of RUNNER_JOINT_IDS) {
      const target = runnerHandle(poseOf(zero({ [id]: goal[id] })), id);
      const got = runnerHandle(poseOf(zero(dragRunner(poseOf, zero(), id, target))), id);
      expect(got.distanceTo(target), id).toBeLessThan(0.004);
    }
  });
});
